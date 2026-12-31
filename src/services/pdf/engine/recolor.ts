/**
 * Sayfa renklerini okuma temasına eşler. Mürekkep–kâğıt aralığı, temanın metin–zemin aralığına taşınır:
 * gri tonlar tema renklerine döner, renkli öğeler renk tonunu korur, koyu temada yalnızca parlaklık çevrilir.
 * Ekran kartında çalışır; WebGL yoksa aynı hesap işlemcide yapılır.
 */
import { analyzePage, SAMPLE_WIDTH, type PageAnalysis, type Quad } from '../pageAnalysis.ts';
import { isDarkTheme, luma, toRgb, type ReadingColors, type Rgb } from '../readingTheme.ts';

const FRAGMENT = `
precision highp float;
uniform sampler2D page;
uniform vec3 low, high, ink, sheet; // ink/sheet: temanın koyu ve açık ucu
uniform float flip, dark;
varying vec2 at;
const vec3 W = vec3(0.299, 0.587, 0.114);
void main() {
  vec3 v = clamp((texture2D(page, at).rgb - low) / max(high - low, 0.05), 0.0, 1.0);
  if (flip > 0.5) {
    float l = dot(v, W), t = 1.0 - l;
    v += t - l;
    float n = min(v.r, min(v.g, v.b)), x = max(v.r, max(v.g, v.b));
    if (n < 0.0) v = t + (v - t) * t / (t - n);
    if (x > 1.0) v = t + (v - t) * (1.0 - t) / (x - t);
  }
  float c = max(v.r, max(v.g, v.b)) - min(v.r, min(v.g, v.b));
  vec3 vivid = dark > 0.5 ? ink + v * (1.0 - ink) : v * sheet;
  gl_FragColor = vec4(mix(ink + v * (sheet - ink), vivid, smoothstep(0.12, 0.45, c)), 1.0);
}`;
const VERTEX = `
attribute vec2 corner;
varying vec2 at;
void main() { at = vec2(corner.x + 1.0, 1.0 - corner.y) / 2.0; gl_Position = vec4(corner, 0.0, 1.0); }`;

interface Mapping {
  low: Rgb;
  high: Rgb;
  ink: Rgb;
  sheet: Rgb;
  flip: boolean;
  dark: boolean;
}

function mappingOf(analysis: PageAnalysis, theme: ReadingColors): Mapping {
  const dark = isDarkTheme(theme);
  const [ink, sheet] = dark ? [theme.background, theme.text] : [theme.text, theme.background];
  return { low: analysis.low, high: analysis.high, ink: toRgb(ink), sheet: toRgb(sheet), flip: analysis.dark !== dark, dark };
}

/** Gölgelendiriciyle aynı hesap. */
export function mapColor(color: Rgb, { low, high, ink, sheet, flip, dark }: Mapping): Rgb {
  let v = color.map((c, k) => Math.min(1, Math.max(0, (c - low[k]) / Math.max(high[k] - low[k], 0.05)))) as Rgb;
  if (flip) {
    const l = luma(v), t = 1 - l;
    v = v.map((c) => c + t - l) as Rgb;
    const n = Math.min(...v), x = Math.max(...v);
    if (n < 0) v = v.map((c) => t + ((c - t) * t) / (t - n)) as Rgb;
    if (x > 1) v = v.map((c) => t + ((c - t) * (1 - t)) / (x - t)) as Rgb;
  }
  const s = Math.min(1, Math.max(0, (Math.max(...v) - Math.min(...v) - 0.12) / 0.33));
  const w = s * s * (3 - 2 * s);
  return v.map((c, k) => {
    const vivid = dark ? ink[k] + c * (1 - ink[k]) : c * sheet[k];
    const tinted = ink[k] + c * (sheet[k] - ink[k]);
    return tinted + (vivid - tinted) * w;
  }) as Rgb;
}

class Painter {
  readonly canvas = document.createElement('canvas');
  private readonly gl: WebGLRenderingContext;
  private readonly uniform: (name: string) => WebGLUniformLocation | null;
  readonly limit: number;

  constructor() {
    const gl = this.canvas.getContext('webgl', { alpha: false, antialias: false, depth: false });
    if (!gl) throw new Error('WebGL yok');
    this.gl = gl;
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Gölgelendirici derlenemedi');
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, 'corner');
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [key, value] of [
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
    ]) gl.texParameteri(gl.TEXTURE_2D, key, value);
    this.uniform = (name) => gl.getUniformLocation(program, name);
    this.limit = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
  }

  get lost() {
    return this.gl.isContextLost();
  }

  paint(source: HTMLCanvasElement, target: CanvasRenderingContext2D, mapping: Mapping): boolean {
    const { gl, canvas } = this;
    canvas.width = source.width;
    canvas.height = source.height;
    // Sistem büyük tuvali küçültmüş olabilir; bozuk görüntü yerine işlemciye dönülür.
    if (gl.drawingBufferWidth !== source.width || gl.drawingBufferHeight !== source.height) return false;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
    for (const name of ['low', 'high', 'ink', 'sheet'] as const) gl.uniform3f(this.uniform(name), ...mapping[name]);
    gl.uniform1f(this.uniform('flip'), mapping.flip ? 1 : 0);
    gl.uniform1f(this.uniform('dark'), mapping.dark ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (gl.getError() !== gl.NO_ERROR) return false;
    target.drawImage(canvas, 0, 0);
    return true;
  }

  /** Dokunun ve tuvalin belleği iş bitince bırakılır. */
  shrink() {
    const { gl, canvas } = this;
    canvas.width = canvas.height = 1;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
  }
}

let painter: Painter | null | undefined;
let idle: ReturnType<typeof setTimeout>;

function paintOnGpu(source: HTMLCanvasElement, target: CanvasRenderingContext2D, mapping: Mapping): boolean {
  if (painter?.lost) painter = undefined;
  if (painter === undefined) {
    try {
      painter = new Painter();
    } catch {
      painter = null;
    }
  }
  if (!painter || Math.max(source.width, source.height) > painter.limit) return false;
  clearTimeout(idle);
  idle = setTimeout(() => painter?.shrink(), 1500);
  return painter.paint(source, target, mapping);
}

function paintOnCpu(source: HTMLCanvasElement, target: CanvasRenderingContext2D, mapping: Mapping) {
  const image = source.getContext('2d')!.getImageData(0, 0, source.width, source.height);
  const pixels = image.data;
  // Sayfalar az sayıda renkten oluşur; her renk bir kez hesaplanır.
  const known = new Map<number, Rgb>();
  for (let i = 0; i < pixels.length; i += 4) {
    const key = (pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2];
    let mapped = known.get(key);
    if (!mapped) {
      mapped = mapColor([pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255], mapping).map((c) => c * 255) as Rgb;
      if (known.size < 100_000) known.set(key, mapped);
    }
    pixels[i] = mapped[0];
    pixels[i + 1] = mapped[1];
    pixels[i + 2] = mapped[2];
  }
  target.putImageData(image, 0, 0);
}

/** Temaya çevrilmiş yeni bir tuval; `source` değişmez. */
export function recolor(source: HTMLCanvasElement, analysis: PageAnalysis, theme: ReadingColors, gpu = true): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const context = canvas.getContext('2d')!;
  const mapping = mappingOf(analysis, theme);
  if (!gpu || !paintOnGpu(source, context, mapping)) paintOnCpu(source, context, mapping);
  if (analysis.keep.length) {
    const point = (x: number, y: number) => [x * canvas.width, y * canvas.height] as const;
    context.beginPath();
    for (const [ax, ay, bx, by, cx, cy] of analysis.keep) {
      context.moveTo(...point(ax, ay));
      context.lineTo(...point(bx, by));
      context.lineTo(...point(bx + cx - ax, by + cy - ay));
      context.lineTo(...point(cx, cy));
      context.closePath();
    }
    context.clip();
    context.drawImage(source, 0, 0);
  }
  return canvas;
}

/** `images`: PDF.js'in çizim sırasında kaydettiği görsel köşeleri. */
export function analyze(source: HTMLCanvasElement, images: ArrayLike<number> | null): PageAnalysis {
  const sample = document.createElement('canvas');
  sample.width = SAMPLE_WIDTH;
  sample.height = Math.max(1, Math.min(SAMPLE_WIDTH * 4, Math.round((SAMPLE_WIDTH * source.height) / source.width)));
  const context = sample.getContext('2d', { willReadFrequently: true })!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, sample.width, sample.height);
  const quads: Quad[] = [];
  for (let i = 0; i + 5 < (images?.length ?? 0); i += 6) quads.push(Array.from({ length: 6 }, (_, k) => images![i + k]) as Quad);
  const { data } = context.getImageData(0, 0, sample.width, sample.height);
  const result = analyzePage(data, sample.width, sample.height, quads);
  sample.width = sample.height = 0;
  return result;
}

/** Sayfanın üst veya alt kenarındaki kâğıdın soldan sağa tonları; kenarda resim veya desen varsa null. */
export function edgeColors(source: HTMLCanvasElement, top: boolean): string[] | null {
  const BLOCKS = 9;
  const SIDE = 8;
  const strip = document.createElement('canvas');
  strip.width = BLOCKS * SIDE;
  strip.height = SIDE;
  const context = strip.getContext('2d', { willReadFrequently: true })!;
  const depth = Math.max(1, Math.round(source.height * 0.012));
  context.drawImage(source, 0, top ? 0 : source.height - depth, source.width, depth, 0, 0, strip.width, SIDE);
  let near = 0;
  const colors = Array.from({ length: BLOCKS }, (_, block) => {
    const { data } = context.getImageData(block * SIDE, 0, SIDE, SIDE);
    // Ortanca, kenardaki leke ve yazılardan etkilenmez.
    const color = [0, 1, 2].map((k) => data.filter((_, i) => i % 4 === k).sort()[(SIDE * SIDE) / 2]);
    for (let i = 0; i < data.length; i += 4) if (color.every((c, k) => Math.abs(data[i + k] - c) < 24)) near++;
    return color;
  });
  strip.width = strip.height = 0;
  const range = Math.max(...[0, 1, 2].map((k) => Math.max(...colors.map((c) => c[k])) - Math.min(...colors.map((c) => c[k]))));
  return near >= BLOCKS * SIDE * SIDE * 0.7 && range < 70 ? colors.map((c) => `rgb(${c.join(', ')})`) : null;
}
