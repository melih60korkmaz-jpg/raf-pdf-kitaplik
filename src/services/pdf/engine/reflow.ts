/**
 * Metin görünümü: PDF'in metni ekran genişliğine göre yeniden dizilir. Sayfalar gerektikçe art arda eklenir;
 * her bölüm hangi PDF sayfasından geldiğini bilir, böylece konum, işaretler ve sesli okuma ortak kalır.
 */
import { fixEncoding, removeFurniture, toParagraphs } from '../../../features/audio/textCleaning.ts';
import type { EngineHighlight, EngineTheme, ReaderOptions } from '../protocol.ts';
import type { TextLine } from '../textLines.ts';
import { findAll } from '../textMatch.ts';
import { pdfjs } from './document.ts';
import { free, type Marks } from './pageView.ts';
import { analyze, recolor } from './recolor.ts';

/** Sayfadaki bir görsel; `box` sayfaya göre sol, üst, sağ, alt (0–1). */
interface Figure {
  box: [number, number, number, number];
  /** Genişlik / yükseklik */
  aspect: number;
}
type Block = { kind: 'text' | 'heading'; text: string } | { kind: 'figure'; figure: Figure };

interface Section {
  page: number;
  element: HTMLElement;
  /** Paragraflar ve bölüm metnindeki başlangıçları. */
  parts: { element: HTMLElement; text: string; start: number }[];
  text: string;
  drawn: string;
}

const FIGURE_MIN = 0.03;
const PIXELS = 2_500_000;
const PROBE_WIDTH = 300;

interface Host {
  pdf: any;
  lines(page: number): Promise<TextLine[]>;
  options(): ReaderOptions;
  marks: Marks;
  onPage(page: number): void;
  onTurn(): void;
  onRendered(page: number, hasText: boolean): void;
  onError(error: unknown): void;
}

export class Reflow {
  readonly element = document.createElement('div');
  private readonly body = document.createElement('div');
  private readonly tail = document.createElement('span');
  private sections: Section[] = [];
  private screen = 0;
  /** Yeni bir konuma gidilince sürmekte olan yüklemeler geçersiz olur. */
  private run = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private moving = false;
  private figures = new Map<Element, { page: number; figure: Figure; near: boolean }>();
  private observer: IntersectionObserver;
  private drag: { x: number; y: number; time: number; swiping: boolean } | null = null;

  constructor(private readonly host: Host) {
    this.body.className = 'text';
    this.element.appendChild(this.body);
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const item = this.figures.get(entry.target);
          if (!item || item.near === entry.isIntersecting) continue;
          item.near = entry.isIntersecting;
          if (item.near) this.drawFigure(entry.target as HTMLElement);
          else this.clearFigure(entry.target);
        }
      },
      { root: this.element, rootMargin: '100% 100%' },
    );
    this.element.addEventListener('scroll', () => requestAnimationFrame(() => this.onScroll()), { passive: true });
    this.bindSwipe();
  }

  private get paged() {
    return this.host.options().mode === 'paged';
  }
  private get sign() {
    return this.host.options().direction === 'rtl' ? -1 : 1;
  }
  private get first() {
    return this.sections[0]?.page ?? 1;
  }
  private get last() {
    return this.sections[this.sections.length - 1]?.page ?? 0;
  }

  // ---- Konum ----

  async open(page: number) {
    const run = ++this.run;
    this.clear();
    this.applyLayout();
    this.host.onPage(page);
    await this.extend(page, run);
    if (run !== this.run) return;
    await this.fill();
    if (run !== this.run) return;
    // Yukarı kaydırılabilsin diye önceki sayfalar da hazırlanır; görünen satır yerinden oynamaz.
    if (!this.paged) await this.prepend(2);
    if (run !== this.run) return;
    this.reveal('.mark.found', page);
    this.reveal('.mark.speaking', page);
  }

  has = (page: number) => this.sections.some((s) => s.page === page);

  goTo(page: number) {
    const section = this.sections.find((s) => s.page === page);
    if (!section) return void this.open(page);
    if (this.paged) this.show(this.screenOf(section.element));
    else this.element.scrollTop += section.element.getBoundingClientRect().top - 24;
    this.host.onPage(page);
    this.reveal('.mark.found', page);
    void this.fill();
  }

  async turn(delta: 1 | -1) {
    if (this.moving) return;
    if (!this.paged) {
      this.element.scrollBy({ top: delta * this.element.clientHeight * 0.88, behavior: 'smooth' });
      return;
    }
    const run = this.run;
    this.moving = true;
    try {
      if (delta === 1) {
        await this.fill();
        if (run !== this.run || this.screen >= this.screens() - 1) return this.settle();
      } else if (this.screen === 0) {
        if (this.first === 1) return this.settle();
        await this.prepend(3);
        if (run !== this.run || this.screen === 0) return this.settle();
      }
      this.host.onTurn();
      await this.show(this.screen + delta, this.host.options().transition !== 'none');
      if (run !== this.run) return;
      this.report();
      void this.fill();
    } finally {
      this.moving = false;
    }
  }

  private report() {
    const edge = this.paged ? this.screen : 0;
    let page = this.first;
    for (const section of this.sections) {
      const before = this.paged
        ? this.screenOf(section.element) <= edge
        : section.element.getBoundingClientRect().top < this.element.clientHeight * 0.4;
      if (!before) break;
      page = section.page;
    }
    this.host.onPage(page);
  }

  private onScroll() {
    if (this.paged || !this.element.isConnected || !this.sections.length) return;
    this.report();
    const { scrollTop, scrollHeight, clientHeight } = this.element;
    if (scrollHeight - scrollTop - clientHeight < clientHeight * 2) void this.fill();
    if (scrollTop < clientHeight && this.first > 1) void this.prepend(2);
  }

  // ---- Ekranlar (yatay okuma) ----

  /** Öğenin başladığı ekran. */
  private screenOf(target: Element | Range): number {
    const rect = target.getClientRects()[0] ?? target.getBoundingClientRect();
    const origin = this.body.getBoundingClientRect();
    const distance = this.sign === 1 ? rect.left - origin.left : origin.right - rect.right;
    return Math.max(0, Math.floor((distance + 1) / window.innerWidth));
  }

  private screens() {
    return this.screenOf(this.tail) + 1;
  }

  private show(screen: number, animate = false): Promise<void> {
    this.screen = Math.max(0, screen);
    this.body.style.transition = animate ? 'transform .26s ease-out' : 'none';
    this.body.style.transform = `translateX(${-this.screen * this.sign * window.innerWidth}px)`;
    return animate ? new Promise((resolve) => setTimeout(resolve, 270)) : Promise.resolve();
  }

  private settle() {
    void this.show(this.screen, true);
  }

  // ---- Yükleme ----

  private enough() {
    if (this.last >= this.host.pdf.numPages) return true;
    return this.paged
      ? this.screens() - this.screen > 3
      : this.element.scrollHeight - this.element.scrollTop > this.element.clientHeight * 3;
  }

  private fill(): Promise<void> {
    const run = this.run;
    return this.enqueue(async () => {
      while (run === this.run && !this.enough()) await this.extend(this.last + 1, run);
    });
  }

  private enqueue(work: () => Promise<void>): Promise<void> {
    const next = this.queue.then(work).catch((error) => this.host.onError(error));
    this.queue = next;
    return next;
  }

  private async extend(page: number, run: number) {
    const section = await this.build(page);
    if (run !== this.run) return this.forget(section);
    this.sections.push(section);
    this.tail.before(section.element);
    this.drawSection(section);
  }

  private prepend(count: number): Promise<void> {
    const run = this.run;
    return this.enqueue(async () => {
      const anchor = this.sections[0]?.element;
      for (let i = 0; i < count && this.first > 1 && run === this.run; i++) {
        const section = await this.build(this.first - 1);
        if (run !== this.run) return this.forget(section);
        const height = this.element.scrollHeight;
        this.sections.unshift(section);
        this.body.prepend(section.element);
        this.drawSection(section);
        if (!this.paged) this.element.scrollTop += this.element.scrollHeight - height;
      }
      if (!this.paged || run !== this.run || !anchor) return;
      // Eski baş artık ekranın ortasındaysa o ekranın üstü de okunmamıştır; geri çevirme oraya gelir.
      const start = this.screenOf(anchor);
      const rect = anchor.getClientRects()[0];
      const top = !rect || rect.top - this.body.getBoundingClientRect().top < 40;
      await this.show(top ? start : start + 1);
    });
  }

  private clear() {
    for (const section of this.sections) this.forget(section);
    this.sections = [];
    this.body.replaceChildren(this.tail);
    this.element.scrollTop = 0;
    void this.show(0);
  }

  private forget(section: Section) {
    section.element.querySelectorAll('figure').forEach((figure) => {
      this.observer.unobserve(figure);
      this.clearFigure(figure);
      this.figures.delete(figure);
    });
  }

  // ---- İçerik ----

  private async build(page: number): Promise<Section> {
    const { pdf } = this.host;
    const pages: { page: number; lines: TextLine[] }[] = [];
    for (let p = Math.max(1, page - 2); p <= Math.min(pdf.numPages, page + 2); p++) {
      pages.push({ page: p, lines: (await this.host.lines(p)).map((l) => ({ ...l, text: fixEncoding(l.text) })) });
    }
    const own = pages.find((p) => p.page === page)!;
    const lines = removeFurniture(own, pages.filter((p) => p !== own));
    const sheet = await pdf.getPage(page);
    const viewport = sheet.getViewport({ scale: 1 });
    const aspect = viewport.width / viewport.height;
    const hasText = own.lines.length > 0;
    const figures = hasText ? await this.findFigures(sheet) : [{ box: [0, 0, 1, 1] as Figure['box'], aspect }];
    this.host.onRendered(page, hasText);

    const element = document.createElement('section');
    element.dataset.page = String(page);
    const section: Section = { page, element, parts: [], text: '', drawn: '' };
    for (const block of blocksOf(joinRows(lines), figures, viewport.height)) {
      if (block.kind === 'figure') {
        const figure = document.createElement('figure');
        const { box } = block.figure;
        const share = Math.min(1, (box[2] - box[0]) * 1.25);
        // Yüksek görsel tek ekrana sığar.
        figure.style.cssText = `aspect-ratio:${block.figure.aspect};width:min(${share * 100}%, calc((100vh - 64px) * ${block.figure.aspect}))`;
        this.figures.set(figure, { page, figure: block.figure, near: false });
        this.observer.observe(figure);
        element.appendChild(figure);
        continue;
      }
      const node = document.createElement(block.kind === 'heading' ? 'h2' : 'p');
      node.dir = 'auto';
      node.textContent = block.text;
      section.parts.push({ element: node, text: block.text, start: section.text.length });
      section.text += `${block.text}\n`;
      element.appendChild(node);
    }
    // Sonraki sayfada süren paragrafın altına boşluk konmaz.
    const end = section.parts[section.parts.length - 1];
    if (end?.element === element.lastElementChild && !/[.!?…:]["”’»)\]]*$/.test(end.text)) end.element.classList.add('open');
    return section;
  }

  /** Yalnızca görsel içeren sayfalar küçük boyda çizilip görsellerin yeri alınır. */
  private async findFigures(sheet: any): Promise<Figure[]> {
    const { OPS } = pdfjs as any;
    const { fnArray } = await sheet.getOperatorList();
    if (!fnArray.some((op: number) => op === OPS.paintImageXObject || op === OPS.paintInlineImageXObject || op === OPS.paintImageXObjectRepeat)) return [];
    const canvas = await draw(sheet, PROBE_WIDTH / sheet.getViewport({ scale: 1 }).width);
    const { kind, keep } = analyze(canvas, sheet.imageCoordinates);
    const images: ArrayLike<number> = sheet.imageCoordinates ?? [];
    // Taramada sayfanın kendisi görseldir; yalnızca içindeki fotoğraflar alınır.
    const quads: number[][] =
      kind === 'text' ? Array.from({ length: Math.floor(images.length / 6) }, (_, i) => Array.from({ length: 6 }, (__, k) => images[i * 6 + k])) : kind === 'scan' ? keep : [];
    const ratio = canvas.width / canvas.height;
    free(canvas);
    sheet.cleanup();
    return quads
      .map(([ax, ay, bx, by, cx, cy]) => {
        const xs = [ax, bx, cx, bx + cx - ax], ys = [ay, by, cy, by + cy - ay];
        const limit = (v: number) => Math.min(1, Math.max(0, v));
        return [limit(Math.min(...xs)), limit(Math.min(...ys)), limit(Math.max(...xs)), limit(Math.max(...ys))] as Figure['box'];
      })
      .filter(([l, t, r, b]) => (r - l) * (b - t) > FIGURE_MIN)
      .map((box) => ({ box, aspect: ((box[2] - box[0]) * ratio) / (box[3] - box[1]) }));
  }

  private async drawFigure(target: HTMLElement) {
    const item = this.figures.get(target);
    if (!item) return;
    try {
      const sheet = await this.host.pdf.getPage(item.page);
      const size = sheet.getViewport({ scale: 1 });
      const [left, top, right, bottom] = item.figure.box;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const wanted = (target.clientWidth * ratio) / ((right - left) * size.width);
      const source = await draw(sheet, Math.min(wanted, Math.sqrt(PIXELS / (size.width * size.height))));
      const theme = this.host.options().theme;
      const colored = theme.original ? source : recolor(source, analyze(source, sheet.imageCoordinates), theme);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round((right - left) * source.width));
      canvas.height = Math.max(1, Math.round((bottom - top) * source.height));
      canvas.getContext('2d')!.drawImage(colored, -left * source.width, -top * source.height);
      if (colored !== source) free(colored);
      free(source);
      sheet.cleanup();
      if (!this.figures.get(target)?.near) return free(canvas);
      this.clearFigure(target);
      target.appendChild(canvas);
    } catch (error) {
      this.host.onError(error);
    }
  }

  private clearFigure(target: Element) {
    target.querySelectorAll('canvas').forEach((canvas) => {
      free(canvas);
      canvas.remove();
    });
  }

  // ---- Görünüm ----

  /** Dizgi değişince ekrandaki ilk satır ekranda kalır. */
  relayout() {
    const anchor = this.capture();
    this.applyLayout();
    if (!anchor) return;
    if (this.paged) void this.show(this.screenOf(anchor));
    else this.element.scrollTop += (anchor.getClientRects()[0] ?? anchor.getBoundingClientRect()).top - 24;
    void this.fill();
  }

  private capture(): Range | null {
    if (!this.element.isConnected) return null;
    const middle = window.innerWidth / 2;
    for (let y = 30; y < window.innerHeight; y += 14) {
      for (const x of [(window.innerWidth - this.textWidth()) / 2 + 4, middle]) {
        const range = document.caretRangeFromPoint(x, y);
        if (range && range.startContainer instanceof Text && this.body.contains(range.startContainer)) {
          // Boş aralığın dikdörtgeni olmayabilir; bir karakter genişletilir.
          const at = Math.min(range.startOffset, range.startContainer.length - 1);
          range.setStart(range.startContainer, at);
          range.setEnd(range.startContainer, at + 1);
          return range;
        }
      }
    }
    const section = this.sections.find((s) => (this.paged ? this.screenOf(s.element) >= this.screen : s.element.getBoundingClientRect().bottom > 0));
    if (!section) return null;
    const range = document.createRange();
    range.selectNode(section.element);
    return range;
  }

  private textWidth() {
    const { margin, width } = this.host.options().text;
    return Math.round(Math.max(120, (window.innerWidth - margin * 2) * (width / 100)));
  }

  private applyLayout() {
    const { text } = this.host.options();
    this.element.className = `reflow ${this.paged ? 'paged' : 'scroll'}`;
    this.element.dir = this.sign === -1 ? 'rtl' : 'ltr';
    const set = (name: string, value: string) => this.element.style.setProperty(name, value);
    set('--text-size', `${text.size}px`);
    set('--text-line', String(text.lineHeight));
    set('--text-gap', `${text.paragraphGap}em`);
    set('--text-width', `${this.textWidth()}px`);
    if (!this.paged) this.body.style.transform = this.body.style.transition = 'none';
  }

  retheme(_theme: EngineTheme) {
    // Yazı ve zemin CSS ile değişir; yalnızca ekrandaki görseller yenilenir.
    for (const [element, item] of this.figures) if (item.near) void this.drawFigure(element as HTMLElement);
  }

  // ---- İşaretler ----

  draw() {
    this.sections.forEach((section) => this.drawSection(section));
    this.reveal('.mark.speaking');
  }

  /** İşaretli yer ekranda değilse oraya gider. */
  private reveal(selector: string, page?: number) {
    const scope = page === undefined ? this.body : this.sections.find((s) => s.page === page)?.element;
    const mark = scope?.querySelector(selector);
    if (!mark) return;
    if (this.paged) {
      const screen = this.screenOf(mark);
      if (screen !== this.screen) void this.show(screen, true).then(() => this.fill());
      return;
    }
    const { top, bottom } = mark.getBoundingClientRect();
    if (top < 40 || bottom > this.element.clientHeight - 40) this.element.scrollBy({ top: top - this.element.clientHeight * 0.3, behavior: 'smooth' });
  }

  private drawSection(section: Section) {
    const { marks } = this.host;
    const spans: { from: number; to: number; name: string; id?: string }[] = [];
    const add = (query: string, limit: number, name: string, id?: string) => {
      for (const [from, to] of findAll(section.text, fixEncoding(query), limit)) spans.push({ from, to, name, id });
    };
    marks.highlights.filter((h: EngineHighlight) => h.page === section.page).forEach((h) => add(h.text, 1, h.color, h.id));
    if (marks.search) add(marks.search, 200, 'found');
    if (marks.speaking?.page === section.page) add(marks.speaking.text, 1, 'speaking');
    const key = JSON.stringify(spans);
    if (key === section.drawn || (!spans.length && !section.drawn)) return;
    section.drawn = spans.length ? key : '';
    for (const { element, text, start } of section.parts) {
      const own = spans.filter((s) => s.from < start + text.length && s.to > start);
      const cuts = [...new Set([0, text.length, ...own.flatMap((s) => [s.from - start, s.to - start])])]
        .filter((c) => c >= 0 && c <= text.length)
        .sort((a, b) => a - b);
      element.replaceChildren(
        ...cuts.slice(0, -1).map((from, i) => {
          const piece = text.slice(from, cuts[i + 1]);
          // Üst üste gelirse son eklenen (arama, sesli okuma) görünür; vurguya dokunma yine çalışır.
          const over = own.filter((s) => s.from - start <= from && s.to - start >= cuts[i + 1]);
          if (!over.length) return document.createTextNode(piece);
          const mark = document.createElement('span');
          mark.className = `mark ${over[over.length - 1].name}`;
          const id = over.find((s) => s.id)?.id;
          if (id) mark.dataset.id = id;
          mark.textContent = piece;
          return mark;
        }),
      );
    }
  }

  // ---- Dokunma ----

  private bindSwipe() {
    this.element.addEventListener(
      'touchstart',
      (event) => {
        const { clientX: x, clientY: y } = event.touches[0];
        this.drag = event.touches.length === 1 && !this.moving ? { x, y, time: Date.now(), swiping: false } : null;
      },
      { passive: true },
    );
    this.element.addEventListener(
      'touchmove',
      (event) => {
        if (!this.drag || !this.paged || getSelection()?.toString()) return;
        const dx = event.touches[0].clientX - this.drag.x;
        const dy = event.touches[0].clientY - this.drag.y;
        if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.3) this.drag.swiping = true;
        if (!this.drag.swiping) return;
        event.preventDefault();
        if (this.host.options().transition === 'none') return;
        this.body.style.transition = 'none';
        this.body.style.transform = `translateX(${-this.screen * this.sign * window.innerWidth + dx}px)`;
      },
      { passive: false },
    );
    const end = (event: TouchEvent) => {
      const { drag } = this;
      this.drag = null;
      if (!drag?.swiping) return;
      const dx = event.changedTouches[0].clientX - drag.x;
      const fast = Math.abs(dx) > 30 && Math.abs(dx) / (Date.now() - drag.time) > 0.4;
      if (fast || Math.abs(dx) > window.innerWidth * 0.22) void this.turn(dx * this.sign < 0 ? 1 : -1);
      else this.settle();
    };
    this.element.addEventListener('touchend', end);
    this.element.addEventListener('touchcancel', end);
  }

  /** Kitap kapatılmadan özgün görünüme dönülünce bellek bırakılır. */
  close() {
    this.run++;
    this.clear();
    this.element.remove();
  }
}

async function draw(sheet: any, scale: number): Promise<HTMLCanvasElement> {
  const viewport = sheet.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  await sheet.render({ canvas, canvasContext: canvas.getContext('2d'), viewport, background: '#ffffff', recordImages: true }).promise;
  return canvas;
}

/** Aynı hizadaki ayrı parçalar (tablo satırı) tek satırda kalır. */
function joinRows(lines: TextLine[]): TextLine[] {
  const rows: TextLine[] = [];
  for (const line of lines) {
    const last = rows[rows.length - 1];
    if (last && Math.abs((last.y ?? 0) - (line.y ?? 0)) < (line.size ?? 0) * 0.4) {
      rows[rows.length - 1] = { ...last, text: `${last.text} · ${line.text}`, paragraph: true };
    } else rows.push(line);
  }
  return rows;
}

/** Satırları başlık, paragraf ve aralarındaki görsellere ayırır. */
function blocksOf(lines: TextLine[], figures: Figure[], pageHeight: number): Block[] {
  const sizes = lines.map((l) => l.size ?? 0).sort((a, b) => a - b);
  const body = sizes[Math.floor(sizes.length / 2)] ?? 0;
  const waiting = [...figures].sort((a, b) => a.box[1] - b.box[1]);
  const blocks: Block[] = [];
  let run: TextLine[] = [];
  let heading = false;
  const flush = () => {
    // Tek harflik "bölüm başı" süsü başlık sayılmaz.
    for (const text of toParagraphs(run)) blocks.push({ kind: heading && text.length > 1 ? 'heading' : 'text', text });
    run = [];
  };
  let previous = -Infinity;
  for (const line of lines) {
    const y = (line.y ?? 0) / pageHeight;
    // İkinci sütuna geçince yukarı dönülür; görsel, satır akışında ilk aşıldığı yere girer.
    while (waiting.length && waiting[0].box[1] < y && y > previous) {
      flush();
      blocks.push({ kind: 'figure', figure: waiting.shift()! });
    }
    const large = (line.size ?? 0) > body * 1.18 && line.text.length < 120;
    if (large !== heading) {
      flush();
      heading = large;
    }
    run.push(line);
    previous = y;
  }
  flush();
  return [...blocks, ...waiting.map((figure): Block => ({ kind: 'figure', figure }))];
}
