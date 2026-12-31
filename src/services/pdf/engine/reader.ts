// Okuyucu: dikey kaydırma veya sayfa sayfa görünüm, yalnızca yakındaki sayfalar bellekte tutulur.
import type { EngineChapter, EngineHighlight, OutlineItem, ReaderOptions, SearchMatch } from '../protocol.ts';
import { frameColor, isDarkTheme, mix, toRgb } from '../readingTheme.ts';
import { neighborSpread, spreadPages, spreadStart } from '../spreads.ts';
import { layoutLines, type TextLine, type TextPiece } from '../textLines.ts';
import { findAll } from '../textMatch.ts';
import { Curl } from './curl.ts';
import { fail, openDocument, post } from './document.ts';
import { FONT_FACES } from './fonts.ts';
import { measureColumn, textRange, type Column } from './margins.ts';
import { PageView, type Marks } from './pageView.ts';
import { Reflow, type Place } from './reflow.ts';
import { STYLES } from './styles.ts';

const MAX_ZOOM = 4;
const KEEP = 7;
const SEARCH_LIMIT = 200;
/** Tema değişiminde yeniden çizmemek için saklanan özgün tuvallerin toplam pikseli (yaklaşık 48 MB). */
const SPARE_PIXELS = 12_000_000;

let pdf: any = null;
let submitPassword: ((value: string) => void) | null = null;
let options: ReaderOptions;
let current = 1;
let aspect = 1.414;
const aspects = new Map<number, number>();
const views = new Map<number, PageView>();
const marks: Marks = { highlights: [], search: '', speaking: null };
const stage = document.createElement('div');
let column: HTMLDivElement | null = null;
let holders: HTMLDivElement[] = [];
let observer: IntersectionObserver | null = null;
const near = new Set<number>();
let reflow: Reflow | null = null;
let chapters: EngineChapter[] = [];
/** Yazı sütunu, kitap açıldıktan sonra ölçülür. */
let textColumn: Column | null = null;
const centres = new Map<number, number>();
/** Kırpılmış görünüme girerken bırakılan yakınlaştırma; çıkınca geri gelir. */
let outerZoom = 1;
/** Geniş telefonda bile satır bundan uzun olmaz (piksel). */
const WIDEST_COLUMN = 700;
let queue = Promise.resolve();
let searchRun = 0;
let positionTimer: ReturnType<typeof setTimeout>;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Sayfa bütünüyle mi görünür; yatay açık kitapta her zaman. */
const fitsWhole = (paged: boolean) =>
  options.fit === 'page' || (paged && options.spread && window.innerWidth > window.innerHeight);

const cropping = () => options.crop && options.mode === 'scroll' && options.layout === 'original';

function pageWidth(page: number, paged: boolean): number {
  if (!paged && cropping() && textColumn) {
    const shown = Math.min(window.innerWidth - 24, WIDEST_COLUMN) * (options.text.width / 100);
    return Math.floor((shown / textColumn.span) * options.zoom);
  }
  const spread = paged && options.spread ? 2 : 1;
  // Çift sayfada iki yaprak aynı genişlikte durur; uzun olan belirler.
  const pair = spread === 2 ? spreadPages(spreadStart(page, true), true, pdf.numPages) : [page];
  const ratio = Math.max(...pair.map((p) => aspects.get(p) ?? aspect));
  // Kâğıt görünümünde sayfa kenarları görünsün diye yanlarda pay bırakılır.
  const margin = paged ? (options.paper ? 18 : 0) : 12;
  const available = (window.innerWidth - margin) / spread;
  const fit = fitsWhole(paged) ? Math.min(available, (window.innerHeight - 16) / ratio) : available;
  return Math.floor(fit * options.zoom);
}

function view(page: number): PageView {
  let existing = views.get(page);
  if (existing) views.delete(page);
  else existing = new PageView(page);
  views.set(page, existing); // Map sırası en son kullanılanı sona taşır.
  return existing;
}

function trim(protect: Set<number>) {
  for (const [page, item] of views) {
    if (views.size <= KEEP) break;
    if (protect.has(page)) continue;
    item.release();
    views.delete(page);
  }
}

/** Özgün tuvaller yakındaki sayfalardan başlayarak sınırlı bellekte tutulur. */
function trimSpares() {
  let total = 0;
  const byDistance = [...views.entries()].sort(([a], [b]) => Math.abs(a - current) - Math.abs(b - current));
  for (const [, item] of byDistance) {
    if (!item.spare) continue;
    if (total + item.spare > SPARE_PIXELS) item.dropSpare();
    else total += item.spare;
  }
}

/** Sayfaları sırayla işler; aynı anda birden çok büyük tuval oluşmaz. */
function enqueue(page: number, paged: boolean, wanted: () => boolean) {
  const item = view(page);
  queue = queue.then(async () => {
    if (!wanted()) return;
    try {
      const sheet = await pdf.getPage(page);
      for (const p of paged && options.spread ? spreadPages(spreadStart(page, true), true, pdf.numPages) : [page]) {
        if (aspects.has(p)) continue;
        const size = (p === page ? sheet : await pdf.getPage(p)).getViewport({ scale: 1 });
        aspects.set(p, size.height / size.width);
      }
      if (textColumn && cropping() && !centres.has(page)) {
        // Taramada sayfalar kayık olabilir; her sayfa kendi yazısına göre ortalanır.
        const range = await textRange(sheet);
        if (range && range[1] - range[0] > textColumn.span * 0.85) centres.set(page, (range[0] + range[1]) / 2);
      }
      const width = pageWidth(page, paged);
      sizeHolder(item.element.parentElement, page, width);
      // Bellekteki sayfa yeniden takıldıysa işaretler güncel konumla yeniden çizilir.
      if (!(await item.render(pdf, width, marks, () => options.theme))) item.drawMarks(marks);
      trimSpares();
      if (item.hasText !== null) post({ type: 'rendered', page, hasText: item.hasText });
    } catch (error) {
      fail(error);
    }
  });
}

function sizeHolder(holder: HTMLElement | null, page: number, width: number) {
  if (!holder) return;
  const crop = cropping();
  const outer = crop ? Math.floor(window.innerWidth * options.zoom) : width;
  holder.style.width = `${outer}px`;
  if (crop) {
    const centre = centres.get(page) ?? (page % 2 ? textColumn?.odd : textColumn?.even) ?? 0.5;
    holder.style.setProperty('--sheet-width', `${width}px`);
    holder.style.setProperty('--shift', `${Math.round(outer / 2 - centre * width)}px`);
  }
  const height = `${Math.round(width * (aspects.get(page) ?? aspect))}px`;
  holder.style.height = height;
  holder.style.setProperty('--sheet', height);
}

function reportPosition() {
  clearTimeout(positionTimer);
  positionTimer = setTimeout(() => post({ type: 'position', page: current, zoom: options.crop ? outerZoom : options.zoom }), 300);
}

// ---- Dikey kaydırma ----

function buildScroll() {
  column = document.createElement('div');
  column.className = cropping() ? 'column crop' : 'column';
  holders = [];
  near.clear();
  for (let page = 1; page <= pdf.numPages; page++) {
    const holder = document.createElement('div');
    holder.className = 'holder';
    holder.dataset.page = String(page);
    sizeHolder(holder, page, pageWidth(page, false));
    holders.push(holder);
    column.appendChild(holder);
  }
  stage.replaceChildren(column);
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const page = Number((entry.target as HTMLElement).dataset.page);
        if (entry.isIntersecting) {
          near.add(page);
          mount(page);
        } else near.delete(page);
      }
      trim(near);
    },
    { root: stage, rootMargin: '80% 0px' },
  );
  scrollToPage(current);
  holders.forEach((holder) => observer!.observe(holder));
}

function mount(page: number) {
  const item = view(page);
  holders[page - 1].replaceChildren(item.element);
  enqueue(page, false, () => near.has(page));
}

function scrollToPage(page: number) {
  const holder = holders[page - 1];
  if (holder) stage.scrollTop = holder.offsetTop - 8;
}

function onScroll() {
  if (!column) return;
  const middle = stage.scrollTop + stage.clientHeight / 2;
  let low = 0;
  let high = holders.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (holders[mid].offsetTop <= middle) low = mid;
    else high = mid - 1;
  }
  // Belge sonunda kısa son sayfa ortaya ulaşamaz.
  const atEnd = stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 2;
  const page = atEnd ? holders.length : low + 1;
  current = page;
  // Aynı sayfada kaydırma da okuma etkinliğidir.
  reportPosition();
}

// ---- Sayfa sayfa ----

const track = document.createElement('div');
track.className = 'track';

const startOf = (page: number) => spreadStart(page, options.spread);
const neighbor = (delta: 1 | -1) => neighborSpread(current, delta, options.spread, pdf.numPages);
const offsetSign = () => (options.direction === 'rtl' ? -1 : 1);

function buildSlide(start: number, offset: number) {
  const slide = document.createElement('div');
  slide.className = 'slide';
  slide.dataset.offset = String(offset);
  slide.style.transform = `translateX(${offset * offsetSign() * 100}%)`;
  const spread = document.createElement('div');
  spread.className = 'spread';
  const rtl = options.direction === 'rtl';
  if (rtl) spread.style.flexDirection = 'row-reverse';
  const pages = spreadPages(start, options.spread, pdf.numPages);
  // Okuma sırasına göre iki yarım: kapak ikinci, son tek sayfa birinci yarımda durur.
  const halves: (number | null)[] = !options.spread
    ? pages
    : start === 1
      ? [null, 1]
      : [pages[0], pages[1] ?? null];
  halves.forEach((page, half) => {
    const holder = document.createElement('div');
    holder.dataset.half = String(half);
    if (page === null) {
      holder.className = 'blank';
      const width = pageWidth(start, true);
      holder.style.width = `${width}px`;
      holder.style.height = `${Math.round(width * (aspects.get(start) ?? aspect))}px`;
    } else {
      // Cilt tarafı: soldaki sayfada sağda, sağdaki sayfada solda.
      const onLeft = options.spread ? (half === 0) !== rtl : rtl;
      holder.className = `holder paged-page ${onLeft ? 'spine-right' : 'spine-left'}${options.spread ? '' : ' full'}`;
      const item = view(page);
      sizeHolder(holder, page, pageWidth(page, true));
      holder.appendChild(item.element);
      enqueue(page, true, () => Math.abs(page - current) <= (options.spread ? 5 : 2));
    }
    spread.appendChild(holder);
  });
  slide.appendChild(spread);
  return slide;
}

function buildPaged() {
  stopCurl();
  flush = null;
  setTurning(false);
  const start = startOf(current);
  const nextStart = neighbor(1);
  const previousStart = neighbor(-1);
  track.style.transition = 'none';
  track.style.transform = 'none';
  // Önce görünen sayfa işlenir, sonra komşular.
  const middle = buildSlide(start, 0);
  const next = nextStart ? buildSlide(nextStart, 1) : null;
  const previous = previousStart ? buildSlide(previousStart, -1) : null;
  track.replaceChildren(...[previous, middle, next].filter((s): s is HTMLDivElement => !!s));
  stage.replaceChildren(track);
  // Az yakınlaştırılmışsa yalnızca kenar boşlukları taşar: sayfa ortalanır. Çok yakınsa satır başından açılır.
  for (const slide of track.children) {
    const overflow = slide.scrollWidth - slide.clientWidth;
    if (overflow <= window.innerWidth * 0.25) slide.scrollLeft = overflow / 2;
    else if (options.direction === 'rtl') slide.scrollLeft = overflow;
  }
  trim(
    new Set(
      [start, nextStart, previousStart].flatMap((s) => (s ? spreadPages(s, options.spread, pdf.numPages) : [])),
    ),
  );
}

let turning = false;
/** Süren çevirmeyi hemen bitirir; art arda hızlı çevirmeler yutulmasın diye. */
let flush: (() => void) | null = null;

/**
 * Çevirme sürerken dokunuşlar silinmeyecek olan ana kaba düşer; aksi halde yeniden kurulan
 * katmanda başlayan hareket kaybolur.
 */
function setTurning(value: boolean) {
  turning = value;
  track.style.pointerEvents = value ? 'none' : '';
}
let curl: Curl | null = null;

/** Sürmekte olan kıvırma: `delta` sayfa yönü, `reverse` animasyon geriye doğru mu oynuyor. */
let curling: {
  delta: 1 | -1;
  target: number;
  reverse: boolean;
  amount: number;
  lift: number;
  frame: number;
  hidden: HTMLElement[];
} | null = null;

const slideAt = (offset: number) =>
  ([...track.children].find((s) => (s as HTMLElement).dataset.offset === String(offset)) as HTMLElement) ?? null;

const halfOf = (slide: HTMLElement, half: number) =>
  slide.querySelector<HTMLElement>(`[data-half="${half}"]`);

/**
 * Tek sayfada: ileri giderken görünen sayfa kıvrılıp sonrakini açar, geri giderken önceki sayfa açılarak gelir.
 * Açık kitapta: yaprak her iki yönde ciltten döner; arkasında gerçek sayfa vardır.
 */
function startCurl(delta: 1 | -1, lift: number): boolean {
  // Yakınlaştırılmış açık kitapta yaprak ekrana sığmadığı için kaydırma kullanılır.
  if (options.transition !== 'curl' || (options.spread && options.zoom > 1.01) || turning) return false;
  const target = neighbor(delta);
  if (target === null) return false;
  curl ??= new Curl();
  if (!curl.available) return false;

  const book = options.spread;
  const reverse = !book && delta === -1;
  const rtl = options.direction === 'rtl';
  const currentSlideElement = slideAt(0);
  const targetSlide = slideAt(delta);
  if (!currentSlideElement || !targetSlide) return false;

  // Yaprağın durduğu yarım: ileri giderken ikinci, geri giderken birinci.
  const half = book ? (delta === 1 ? 1 : 0) : 0;
  const sheetSlide = reverse ? targetSlide : currentSlideElement;
  const pageIn = (slide: HTMLElement, at: number) => {
    const number = Number(halfOf(slide, at)?.querySelector<HTMLElement>('.page')?.dataset.page);
    return views.get(number) ?? null;
  };
  const front = pageIn(sheetSlide, half);
  const behind = book ? pageIn(targetSlide, 1 - half) : null;
  if (!front || (book && !behind)) return false;

  // Ekran dışındaki açılım, ölçülebilmek için geçici olarak yerine getirilir.
  const transform = sheetSlide.style.transform;
  sheetSlide.style.transform = 'translateX(0%)';
  const shot = front.snapshot();
  sheetSlide.style.transform = transform;
  const backImage = behind?.snapshot()?.image ?? null;
  if (!shot || (book && !backImage)) return false;

  // Açık kitapta soldaki yaprak sağdakinin aynası gibi döner.
  const mirror = book ? (half === 0) !== rtl : rtl;
  curl.start(
    {
      image: shot.image,
      left: shot.area.x,
      top: shot.area.y,
      width: shot.area.width,
      height: shot.area.height,
      fromSpine: mirror ? shot.box.right - shot.area.right : shot.area.x - shot.box.left,
      pageWidth: shot.box.width,
    },
    mirror,
    toRgb(options.theme.background),
    options.paper,
    backImage,
  );
  curling = { delta, target, reverse, amount: reverse ? 1 : 0, lift, frame: 0, hidden: [] };
  curl.draw(curling.amount, lift);
  stage.appendChild(curl.canvas);

  if (!reverse) {
    // Altta yeni açılım durur; eskisinden yalnızca yerinde kalan yarım üstte görünür.
    targetSlide.style.transform = 'translateX(0%)';
    currentSlideElement.style.zIndex = '2';
    const moving = halfOf(currentSlideElement, half);
    const covered = book ? halfOf(targetSlide, 1 - half) : null;
    for (const element of [moving, covered]) {
      if (!element) continue;
      element.style.visibility = 'hidden';
      curling.hidden.push(element);
    }
  }
  return true;
}

function moveCurl(amount: number) {
  if (!curling) return;
  curling.amount = clamp(amount, 0, 1);
  curl!.draw(curling.amount, curling.lift);
}

/** Parmak bırakıldığında veya düğmeye basıldığında kalan yolu tamamlar (ya da geri alır). */
function finishCurl(complete: boolean) {
  if (!curling) return;
  setTurning(true);
  const state = curling;
  const from = state.amount;
  const to = complete !== state.reverse ? 1 : 0;
  const duration = 120 + (options.spread ? 480 : 340) * Math.abs(to - from);
  if (complete) post({ type: 'turn' });
  const begin = performance.now();
  const done = () => {
    if (flush !== done) return;
    if (complete) {
      current = state.target;
      buildPaged();
      reportPosition();
    } else buildPaged();
  };
  flush = done;
  const frame = (now: number) => {
    if (curling !== state) return;
    const t = clamp((now - begin) / duration, 0, 1);
    moveCurl(from + (to - from) * (1 - (1 - t) ** 2));
    if (t < 1) {
      state.frame = requestAnimationFrame(frame);
      return;
    }
    done();
  };
  state.frame = requestAnimationFrame(frame);
}

function stopCurl() {
  if (!curling) return;
  cancelAnimationFrame(curling.frame);
  for (const element of curling.hidden) element.style.visibility = '';
  curling = null;
  setTurning(false);
  curl!.end();
}

function turn(delta: 1 | -1) {
  if (reflow) return void reflow.turn(delta);
  flush?.();
  const target = neighbor(delta);
  if (turning || target === null) return settle();
  if (startCurl(delta, 0.55)) return finishCurl(true);
  post({ type: 'turn' });
  const finish = () => {
    if (flush !== finish) return;
    flush = null;
    setTurning(false);
    current = target;
    buildPaged();
    reportPosition();
  };
  flush = finish;
  if (options.transition === 'none') return finish();
  setTurning(true);
  track.style.transition = 'transform .24s ease-out';
  track.style.transform = `translateX(${-delta * offsetSign() * 100}%)`;
  setTimeout(finish, 250);
}

function settle() {
  track.style.transition = 'transform .18s ease-out';
  track.style.transform = 'none';
}

// ---- Ortak ----

let layoutWidth = 0;
let layoutHeight = 0;

/** Araç çubukları açılıp kapanınca yalnızca yükseklik değişir; sayfa boyutu aynıysa yeniden kurulmaz. */
function onResize() {
  if (reflow) return reflow.relayout();
  const heightMatters = fitsWhole(options.mode === 'paged') && window.innerHeight !== layoutHeight;
  if (window.innerWidth === layoutWidth && !heightMatters) return;
  // Sayfa içindeki konum oran olarak korunur.
  const holder = column ? holders[current - 1] : null;
  const within = holder ? (stage.scrollTop - holder.offsetTop) / holder.offsetHeight : 0;
  build();
  const after = column ? holders[current - 1] : null;
  if (after) stage.scrollTop = after.offsetTop + within * after.offsetHeight;
}

/** Özgün görünümde ekranın üstündeki yer; sayfa bütünüyle görünüyorsa sayfanın başıdır. */
function originalPlace(): Place {
  let page = current;
  if (column) {
    const top = stage.scrollTop + 24;
    while (page > 1 && holders[page - 1].offsetTop > top) page--;
  }
  const box = (column ? holders[page - 1] : views.get(page)?.element)?.getBoundingClientRect();
  return { page, at: box?.height ? clamp(-box.top / box.height, 0, 0.99) : 0 };
}

function showPlace({ page, at }: Place) {
  if (!at || page !== current) return;
  const height = pageWidth(page, options.mode === 'paged') * (aspects.get(page) ?? aspect);
  const scroller = column ? stage : currentSlide();
  scroller.scrollTop = (column ? holders[page - 1].offsetTop : 0) + at * height;
}

/** İki görünüm de aynı yeri gösterecek biçimde yeniden kurar. */
const currentPlace = () => (!pdf ? null : reflow ? reflow.place() : originalPlace());

function switchLayout(place = currentPlace()) {
  build(place ?? { page: current });
  if (!reflow && place) showPlace(place);
}

function build(place: Place = { page: current }) {
  layoutWidth = window.innerWidth;
  layoutHeight = window.innerHeight;
  stopCurl();
  observer?.disconnect();
  observer = null;
  column = null;
  for (const item of views.values()) item.element.remove();
  stage.className = options.mode;
  stage.scrollLeft = 0;
  reflow?.close();
  reflow = null;
  if (options.layout === 'reflow') {
    stage.className = 'paged';
    // Özgün sayfaların tuvalleri bu görünümde gerekmez.
    trimAll();
    reflow = new Reflow({
      pdf, marks, lines: textLines,
      chapters: () => chapters,
      options: () => options,
      onPage: (page) => {
        current = page;
        reportPosition();
      },
      onTurn: () => post({ type: 'turn' }),
      onRendered: (page, hasText) => post({ type: 'rendered', page, hasText }),
      onError: fail,
    });
    stage.replaceChildren(reflow.element);
    void reflow.open(place);
    return;
  }
  if (options.mode === 'paged') buildPaged();
  else buildScroll();
}

function trimAll() {
  for (const item of views.values()) item.release();
  views.clear();
}

function applyLook() {
  const { theme } = options;
  const dark = isDarkTheme(theme);
  const set = (name: string, value: string) => document.documentElement.style.setProperty(name, value);
  set('--page', theme.background);
  set('--ink', theme.text);
  set('--frame', options.crop ? theme.background : frameColor(theme));
  // Kenardaki sayfa yığını: zeminin koyu ve açık tonları.
  set('--edge1', mix(theme.background, '#000000', dark ? 0.35 : 0.14));
  set('--edge2', mix(theme.background, dark ? '#FFFFFF' : '#000000', 0.04));
  set('--edge3', mix(theme.background, '#000000', dark ? 0.45 : 0.2));
  document.body.className = [dark ? 'dark' : '', options.paper ? 'paper' : '', options.direction === 'rtl' ? 'rtl' : ''].join(' ').trim();
  stage.style.filter = options.brightness < 1 ? `brightness(${options.brightness})` : '';
}

/** Yakınlaştırır ve parmakların altındaki noktayı yerinde tutar. */
function setZoom(zoom: number, x = window.innerWidth / 2, y = window.innerHeight / 2) {
  if (reflow) return;
  const next = clamp(zoom, 1, MAX_ZOOM);
  if (Math.abs(next / options.zoom - 1) < 0.01) return;
  // Nokta sayfaya göre oran olarak tutulur; ekrandan küçük sayfa ortalandığı için kaydırma konumu yetmez.
  const sheets = () => (options.mode === 'paged' ? [...currentSlide().querySelectorAll<HTMLElement>('.page')] : holders);
  const away = (box: DOMRect) => Math.max(box.left - x, x - box.right, 0) + Math.max(box.top - y, y - box.bottom, 0);
  const boxes = sheets().map((sheet) => sheet.getBoundingClientRect());
  const index = boxes.reduce((best, box, i) => (away(box) < away(boxes[best]) ? i : best), 0);
  const within = { x: (x - boxes[index].left) / boxes[index].width, y: (y - boxes[index].top) / boxes[index].height };
  options.zoom = next;
  if (options.mode === 'paged') buildPaged();
  else {
    holders.forEach((holder, i) => sizeHolder(holder, i + 1, pageWidth(i + 1, false)));
    near.forEach(mount);
  }
  const box = sheets()[index].getBoundingClientRect();
  const scroller = options.mode === 'paged' ? currentSlide() : stage;
  scroller.scrollLeft += box.left + within.x * box.width - x;
  scroller.scrollTop += box.top + within.y * box.height - y;
  reportPosition();
}

const currentSlide = () =>
  slideAt(0) ?? stage;

// ---- Dokunma ----

/** `roomPrev`/`roomNext`: o yönde çevirmeden önce gezilebilecek piksel (yakınlaştırılmamışsa 0). */
let touch: { x: number; y: number; time: number; swiping: boolean; roomPrev: number; roomNext: number; room: number } | null =
  null;
let pinch: { distance: number; scale: number; x: number; y: number } | null = null;

const distance = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

function bindGestures() {
  stage.addEventListener(
    'touchstart',
    (event) => {
      if (reflow) return;
      if (event.touches.length === 2) {
        if (curling && !turning) buildPaged();
        const x = (event.touches[0].clientX + event.touches[1].clientX) / 2;
        const y = (event.touches[0].clientY + event.touches[1].clientY) / 2;
        pinch = { distance: distance(event.touches), scale: 1, x, y };
        touch = null;
        return;
      }
      flush?.();
      const slide = options.mode === 'paged' ? currentSlide() : null;
      const left = slide ? slide.scrollLeft : 0;
      const right = slide ? Math.max(0, slide.scrollWidth - slide.clientWidth - slide.scrollLeft) : 0;
      const rtl = options.direction === 'rtl';
      touch = {
        x: event.touches[0].clientX,
        y: event.touches[0].clientY,
        time: Date.now(),
        swiping: false,
        roomPrev: rtl ? right : left,
        roomNext: rtl ? left : right,
        room: 0,
      };
    },
    { passive: true },
  );
  stage.addEventListener(
    'touchmove',
    (event) => {
      if (pinch && event.touches.length === 2) {
        event.preventDefault();
        pinch.scale = clamp(distance(event.touches) / pinch.distance, 1 / options.zoom, MAX_ZOOM / options.zoom);
        const target = (column ?? currentSlide().firstElementChild) as HTMLElement;
        const box = target.getBoundingClientRect();
        target.style.transformOrigin = `${pinch.x - box.left}px ${pinch.y - box.top}px`;
        target.style.transform = `scale(${pinch.scale})`;
        return;
      }
      if (!touch || options.mode !== 'paged' || turning || getSelection()?.toString()) return;
      const dx = event.touches[0].clientX - touch.x;
      const dy = event.touches[0].clientY - touch.y;
      const forward = dx * offsetSign() < 0;
      // Yakınlaştırılmışken parmak önce sayfayı gezdirir; kenarı geçince aynı hareket sayfayı çevirir.
      const room = forward ? touch.roomNext : touch.roomPrev;
      if (!touch.swiping && Math.abs(dx) > room + (room > 1 ? 24 : 12) && Math.abs(dx) > Math.abs(dy) * 1.3) {
        touch.swiping = true;
        touch.room = room;
      }
      if (touch.swiping) {
        event.preventDefault();
        track.style.transition = 'none';
        // Alt yarıdan tutulursa alt köşe, üst yarıdan tutulursa üst köşe kalkar.
        const lift = clamp((touch.y / window.innerHeight - 0.5) * 2, -1, 1);
        if (!curling) startCurl(forward ? 1 : -1, lift);
        if (curling) {
          const moved = Math.max(0, -dx * offsetSign() * curling.delta - touch.room) / (window.innerWidth * 0.85);
          curling.lift = clamp(lift - (dy / window.innerHeight) * 2, -1, 1);
          moveCurl(curling.reverse ? 1 - moved : moved);
        } else if (options.transition !== 'none') {
          track.style.transform = `translateX(${Math.sign(dx) * Math.max(0, Math.abs(dx) - touch.room)}px)`;
        }
      }
    },
    { passive: false },
  );
  const end = (event: TouchEvent) => {
    if (pinch) {
      if (event.touches.length > 0) return;
      const target = (column ?? currentSlide().firstElementChild) as HTMLElement;
      target.style.transform = '';
      const { scale, x, y } = pinch;
      pinch = null;
      setZoom(options.zoom * scale, x, y);
      return;
    }
    if (touch?.swiping) {
      const dx = event.changedTouches[0].clientX - touch.x;
      const fast = Math.abs(dx) / (Date.now() - touch.time) > 0.4;
      const delta = dx * offsetSign() < 0 ? 1 : -1;
      const travel = Math.abs(dx) - touch.room;
      const enough = travel > window.innerWidth * (touch.room > 1 ? 0.14 : 0.22) || (fast && travel > 30);
      if (curling) finishCurl(enough && delta === curling.delta);
      else if (enough) turn(delta);
      else settle();
    }
    touch = null;
  };
  stage.addEventListener('touchend', end);
  stage.addEventListener('touchcancel', end);
  document.addEventListener('gesturestart', (event) => event.preventDefault());

  let lastTap = 0;
  let tapTimer: ReturnType<typeof setTimeout>;
  stage.addEventListener('click', (event) => {
    if (getSelection()?.toString()) return;
    const { clientX: x, clientY: y } = event;
    clearTimeout(tapTimer);
    // Kitaptaki gibi: sayfanın dış kenarlarına dokunmak çevirir, ortası araç çubuklarını açar.
    const edge = x > window.innerWidth * 0.78 ? 1 : x < window.innerWidth * 0.22 ? -1 : 0;
    if (edge && options.mode === 'paged' && !highlightAt(x, y)) {
      lastTap = 0;
      turn((edge * offsetSign()) as 1 | -1);
      return;
    }
    if (Date.now() - lastTap < 300) {
      lastTap = 0;
      setZoom(options.zoom > 1.05 ? 1 : 2.2, x, y);
      return;
    }
    lastTap = Date.now();
    tapTimer = setTimeout(() => {
      const hit = highlightAt(x, y);
      post(hit ? { type: 'highlight-tap', id: hit } : { type: 'tap' });
    }, 300);
  });

  let selectionTimer: ReturnType<typeof setTimeout>;
  let hadSelection = false;
  document.addEventListener('selectionchange', () => {
    clearTimeout(selectionTimer);
    selectionTimer = setTimeout(() => {
      const selection = getSelection();
      const text = selection?.toString().replace(/\s+/g, ' ').trim();
      const node = selection?.rangeCount ? selection.getRangeAt(0).startContainer : null;
      const element = node instanceof Element ? node : node?.parentElement;
      const page = Number(element?.closest<HTMLElement>('[data-page]')?.dataset.page);
      const item = views.get(page);
      if (text && page && reflow) {
        hadSelection = true;
        post({ type: 'selection', page, text, rects: [] });
      } else if (text && item) {
        hadSelection = true;
        // Seçim sayfayı aşıyorsa başladığı sayfadaki kısım işaretlenir.
        const rects = item.normalize(selection!.getRangeAt(0).getClientRects()).filter((r) => r.y >= 0 && r.y < 1 && r.w < 0.99);
        post({ type: 'selection', page, text, rects });
      } else if (hadSelection) {
        hadSelection = false;
        post({ type: 'selection-clear' });
      }
    }, 350);
  });
}

function highlightAt(x: number, y: number): string | null {
  if (reflow) return document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-id]')?.dataset.id ?? null;
  for (const [page, item] of views) {
    if (!item.element.isConnected) continue;
    const box = item.element.getBoundingClientRect();
    const px = (x - box.left) / box.width;
    const py = (y - box.top) / box.height;
    const found = marks.highlights.find(
      (h) => h.page === page && h.rects.some((r) => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h),
    );
    if (found) return found.id;
  }
  return null;
}

const redraw = () => (reflow ? reflow.draw() : views.forEach((item) => item.drawMarks(marks)));

/** Dosya ve düzen yeniden kurulmadan renkler değişir; özgün tuvali bırakılmış uzak sayfalar sonra çizilir. */
function retheme() {
  if (curling) buildPaged();
  const nearest = [...views.entries()].sort(([a], [b]) => Math.abs(a - current) - Math.abs(b - current));
  for (const [page, item] of nearest) {
    if (!item.retheme(options.theme) && item.element.isConnected) enqueue(page, options.mode === 'paged', () => item.element.isConnected);
  }
  trimSpares();
}

const lineCache = new Map<number, TextLine[]>();

async function textLines(page: number): Promise<TextLine[]> {
  const cached = lineCache.get(page);
  if (cached) return cached;
  const sheet = await pdf.getPage(page);
  const content = await sheet.getTextContent();
  const viewport = sheet.getViewport({ scale: 1 });
  const pieces: TextPiece[] = [];
  for (const item of content.items) {
    if (!('str' in item) || !item.str.trim()) continue;
    const [a, b, c, d, e, f] = item.transform;
    const [x, y] = viewport.convertToViewportPoint(e, f);
    const [ax, ay] = viewport.convertToViewportPoint(e + a, f + b);
    // Çapraz filigran ve dikey kenar yazıları okunmaz.
    if (Math.abs(Math.atan2(ay - y, ax - x)) > 0.35) continue;
    pieces.push({ text: item.str, x, y, width: item.width, height: Math.hypot(c, d) || item.height, bold: content.styles[item.fontName]?.bold });
  }
  const lines = layoutLines(pieces);
  if (lineCache.size > 16) lineCache.delete(lineCache.keys().next().value!);
  lineCache.set(page, lines);
  return lines;
}

/** Kitapta metin katmanı var mı; açılan yerin çevresine ve kitabın geneline birkaç sayfadan bakılır. */
async function hasTextLayer(): Promise<boolean> {
  const total = pdf.numPages;
  const pages = [current, current + 1, current - 1, ...Array.from({ length: 7 }, (_, i) => Math.ceil(((i + 1) * total) / 8))];
  for (const page of new Set(pages.filter((p) => p >= 1 && p <= total))) {
    const content = await (await pdf.getPage(page)).getTextContent();
    const letters = content.items.reduce((sum: number, item: any) => sum + ('str' in item ? item.str.trim().length : 0), 0);
    if (letters >= 40) return true;
  }
  return false;
}

/** Kâğıt lifi için küçük, yinelenen bir gürültü karosu. */
function grainTile(): string {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 160;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(160, 160);
  let seed = 7;
  for (let i = 0; i < image.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const value = 255 - (seed % 16);
    image.data.set([value, value - 2, value - 5, 255], i);
  }
  context.putImageData(image, 0, 0);
  return `url(${canvas.toDataURL()})`;
}

// ---- React Native'den çağrılanlar ----

export const readerCommands = {
  async read(length: number, initial: ReaderOptions) {
    try {
      options = initial;
      outerZoom = options.zoom;
      if (options.crop) options.zoom = 1;
      const style = document.createElement('style');
      style.textContent = `${FONT_FACES}\n${STYLES}`;
      document.head.appendChild(style);
      document.documentElement.style.setProperty('--grain', grainTile());
      stage.id = 'stage';
      document.body.appendChild(stage);
      applyLook();
      pdf = await openDocument(length, (submit, wrong) => {
        submitPassword = submit;
        post({ type: 'password', wrong });
      });
      const first = (await pdf.getPage(1)).getViewport({ scale: 1 });
      aspect = first.height / first.width;
      current = clamp(options.page, 1, pdf.numPages);
      stage.addEventListener('scroll', () => requestAnimationFrame(onScroll), { passive: true });
      bindGestures();
      window.addEventListener('resize', onResize);
      const hasText = await hasTextLayer();
      const measured = measureColumn(pdf, hasText)
        .catch((): Column => ({ span: 1, odd: 0.5, even: 0.5 }))
        .then((found) => (textColumn = found));
      // Yatay açılışta sayfa doğrudan doğru boyda gelir; dikeyde ölçüm okumayı bekletmez.
      if (options.crop) await measured;
      else void measured.then(() => cropping() && switchLayout());
      build();
      post({ type: 'opened', pageCount: pdf.numPages, hasText });
    } catch (error) {
      fail(error);
    }
  },
  /** `title`: metin görünümünde sayfanın ortasında başlayan bölümün başlığına gider. */
  goTo(page: number, title?: string) {
    const target = clamp(Math.round(page), 1, pdf.numPages);
    if (reflow) return reflow.goTo(target, title);
    if (target === current) return;
    if (options.mode === 'paged') {
      flush?.();
      if (startOf(target) !== startOf(current)) {
        if (startOf(target) === neighbor(1)) {
          turn(1);
        } else if (startOf(target) === neighbor(-1)) {
          turn(-1);
        } else {
          current = target;
          buildPaged();
        }
      }
      // Açılımın hangi sayfasına gidildiyse o geçerli sayfa sayılır.
      flush?.();
      current = target;
    } else {
      current = target;
      scrollToPage(target);
    }
    reportPosition();
  },
  next: () => (reflow || options.mode === 'paged' ? turn(1) : readerCommands.goTo(current + 1)),
  previous: () => (reflow || options.mode === 'paged' ? turn(-1) : readerCommands.goTo(current - 1)),
  update(changes: Partial<ReaderOptions>) {
    if (!options) return;
    const layout = (['layout', 'mode', 'direction', ...(options.layout === 'reflow' ? [] : (['fit', 'spread', 'paper', 'crop'] as const))] as const).some(
      (key) => changes[key] !== undefined && changes[key] !== options[key],
    );
    // Sayfa sığdırma biçimi değişince yakınlaştırma sıfırlanır.
    if (changes.fit !== undefined && changes.fit !== options.fit) options.zoom = 1;
    const recolored = !!changes.theme && JSON.stringify(changes.theme) !== JSON.stringify(options.theme);
    const typeset = !!changes.text && JSON.stringify(changes.text) !== JSON.stringify(options.text);
    const cropped = changes.crop !== undefined && changes.crop !== options.crop;
    const resized = cropping() && changes.text !== undefined && changes.text.width !== options.text.width;
    if (recolored) flush?.();
    // Konum, sayfaların boyu değişmeden okunur.
    const place = layout || resized ? currentPlace() : null;
    if (cropped) {
      if (changes.crop) outerZoom = options.zoom;
      options.zoom = changes.crop ? 1 : outerZoom;
    }
    Object.assign(options, changes);
    applyLook();
    if ((layout || resized) && pdf) {
      // Yeniden kurulumda saklı sayfalar eski renkleriyle takılmasın.
      if (recolored) views.forEach((item) => item.retheme(options.theme));
      switchLayout(place);
    } else if (pdf && reflow) {
      if (recolored) reflow.retheme(options.theme);
      if (typeset) reflow.relayout();
    } else if (pdf && recolored) retheme();
    reportPosition();
  },
  setHighlights(highlights: EngineHighlight[]) {
    marks.highlights = highlights;
    redraw();
  },
  setChapters(list: EngineChapter[]) {
    chapters = list;
    reflow?.setChapters();
  },
  clearSelection: () => getSelection()?.removeAllRanges(),
  markSearch(query: string) {
    marks.search = query;
    redraw();
  },
  speak(page: number | null, text: string) {
    marks.speaking = page === null ? null : { page, text };
    // Metin görünümünde sayfa henüz dizilmediyse önce oraya gidilir.
    if (reflow && page !== null && !reflow.has(page)) return reflow.goTo(page);
    redraw();
    if (page !== null && !reflow && (options.mode !== 'paged' || startOf(page) !== startOf(current))) readerCommands.goTo(page);
  },
  async search(query: string) {
    const run = ++searchRun;
    const matches: SearchMatch[] = [];
    try {
      for (let page = 1; page <= pdf.numPages && matches.length < SEARCH_LIMIT; page++) {
        const sheet = await pdf.getPage(page);
        const content = await sheet.getTextContent();
        if (run !== searchRun) return;
        const text = content.items.map((i: any) => ('str' in i ? i.str + (i.hasEOL ? ' ' : '') : '')).join('');
        for (const [from, to] of findAll(text, query, SEARCH_LIMIT - matches.length)) {
          matches.push({
            page,
            before: text.slice(Math.max(0, from - 40), from),
            match: text.slice(from, to),
            after: text.slice(to, to + 40),
          });
        }
        if (page % 20 === 0) post({ type: 'search', query, matches, done: false });
        if (!views.has(page)) sheet.cleanup();
      }
      post({ type: 'search', query, matches, done: true });
    } catch (error) {
      fail(error);
    }
  },
  cancelSearch: () => void searchRun++,
  password: (value: string) => submitPassword?.(value),
  async outline() {
    const items: OutlineItem[] = [];
    const walk = async (nodes: any[], depth: number) => {
      for (const node of nodes) {
        if (items.length >= 600) return;
        try {
          const target = typeof node.dest === 'string' ? await pdf.getDestination(node.dest) : node.dest;
          const ref = target?.[0];
          if (ref !== undefined && ref !== null) {
            const index = typeof ref === 'object' ? await pdf.getPageIndex(ref) : ref;
            items.push({ title: String(node.title).replace(/\s+/g, ' ').trim(), page: index + 1, depth });
          }
        } catch {
          // Bozuk bir bağlantı listenin kalanını engellemez.
        }
        if (depth < 2 && node.items?.length) await walk(node.items, depth + 1);
      }
    };
    try {
      await walk((await pdf.getOutline()) ?? [], 0);
    } catch (error) {
      return fail(error);
    }
    post({ type: 'outline', items: items.filter((item) => item.title) });
  },
  async pageText(page: number) {
    try {
      const pages = [];
      // İki sayfa ötesi: üst başlıklar çoğu kitapta sağ ve sol sayfada farklıdır.
      for (let p = Math.max(1, page - 2); p <= Math.min(pdf.numPages, page + 2); p++) pages.push({ page: p, lines: await textLines(p) });
      post({ type: 'page-text', page, pages });
    } catch (error) {
      fail(error);
    }
  },
};
