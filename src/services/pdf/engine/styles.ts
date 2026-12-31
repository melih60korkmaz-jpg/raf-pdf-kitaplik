export const STYLES = `
* { margin: 0; padding: 0; box-sizing: border-box; -webkit-tap-highlight-color: transparent; -webkit-touch-callout: none; }
html, body { width: 100%; height: 100%; overflow: hidden; }
body { background: var(--frame); transition: background-color .26s ease-in-out; }
#stage, .slide { position: absolute; inset: 0; overflow: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; }
#stage.paged { overflow: hidden; }
.column { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 8px 0; width: max-content; min-width: 100%; }
.holder { position: relative; background: var(--page); transition: background-color .26s ease-in-out; }
/* Yatay okuma: sayfa ekrandan geniştir, yan boşlukları dışarıda kalır; sayfalar aralıksız sürer. */
.column.crop { gap: 0; padding: 0; }
.column.crop .holder { overflow: hidden; }
.column.crop .page { width: var(--sheet-width); left: var(--shift); box-shadow: -50vw 0 0 var(--left-edge, transparent), 50vw 0 0 var(--right-edge, transparent); }
.track { position: absolute; inset: 0; }
.curl { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 5; }
.spread { display: flex; width: max-content; min-width: 100%; min-height: 100%; align-items: center; justify-content: center; margin: auto; gap: 2px; }
.page { position: relative; width: 100%; height: 100%; overflow: hidden; background: var(--page); transition: background-color .26s ease-in-out; }
.page canvas { display: block; width: 100%; height: 100%; }
.page canvas.leaving { position: absolute; inset: 0; }
/* Tek sayfada kâğıt ekranın üstüne ve altına uzar; rengini sayfanın kenarından alır (PageView.extend). */
.holder.full { display: flex; align-items: center; min-height: 100vh; overflow: hidden; }
.holder.full .page { flex: none; height: var(--sheet); overflow: visible; }
.beyond { position: absolute; left: 0; right: 0; height: 100vh; pointer-events: none; }
.beyond.above { bottom: 100%; }
.beyond.below { top: 100%; }
.holder:not(.full) .beyond { display: none; }
/* Doğal kâğıt: lif dokusu, cilt gölgesi ve kenardaki sayfa yığını; renkler temadan türer. */
body.paper .holder::after { content: ''; position: absolute; inset: 0; z-index: 3; pointer-events: none;
  mix-blend-mode: multiply; background-image: var(--grain); }
body.paper .spine-left::after { background-image: linear-gradient(to right, rgba(70,48,20,.17), rgba(70,48,20,.05) 4%, transparent 11%), var(--grain); }
body.paper .spine-right::after { background-image: linear-gradient(to left, rgba(70,48,20,.17), rgba(70,48,20,.05) 4%, transparent 11%), var(--grain); }
body.paper .spread { gap: 0; }
body.paper .spine-left { border-radius: 1px 3px 3px 1px;
  box-shadow: 1px 0 0 var(--edge1), 3px 0 0 var(--edge2), 4px 0 0 var(--edge3), 6px 0 0 var(--edge2), 7px 0 0 var(--edge3), 4px 6px 16px rgba(50,32,10,.28); }
body.paper .spine-right { border-radius: 3px 1px 1px 3px;
  box-shadow: -1px 0 0 var(--edge1), -3px 0 0 var(--edge2), -4px 0 0 var(--edge3), -6px 0 0 var(--edge2), -7px 0 0 var(--edge3), -4px 6px 16px rgba(50,32,10,.28); }
.blank { flex: none; }
.marks { position: absolute; inset: 0; pointer-events: none; }
.mark { position: absolute; mix-blend-mode: multiply; border-radius: 2px; }
.mark.yellow { background: rgba(255, 221, 51, .55); }
.mark.green { background: rgba(116, 214, 128, .5); }
.mark.blue { background: rgba(110, 180, 255, .45); }
.mark.pink { background: rgba(255, 128, 180, .45); }
.mark.found { background: rgba(255, 150, 0, .45); }
.mark.speaking { background: rgba(185, 154, 101, .45); }
body.dark .mark { mix-blend-mode: normal; }
body.dark .mark.yellow { background: rgba(255, 221, 51, .3); }
body.dark .mark.green { background: rgba(116, 214, 128, .3); }
body.dark .mark.blue { background: rgba(110, 180, 255, .32); }
body.dark .mark.pink { background: rgba(255, 128, 180, .32); }
.textLayer { position: absolute; inset: 0; overflow: clip; line-height: 1; text-align: initial; transform-origin: 0 0;
  -webkit-text-size-adjust: none; text-size-adjust: none; forced-color-adjust: none; z-index: 2;
  --min-font-size: 1; --text-scale-factor: calc(var(--total-scale-factor) * var(--min-font-size)); --min-font-size-inv: calc(1 / var(--min-font-size)); }
.textLayer span, .textLayer br { color: transparent; position: absolute; white-space: pre; transform-origin: 0% 0%; -webkit-user-select: text; user-select: text; }
.textLayer > :not(.markedContent), .textLayer .markedContent span:not(.markedContent) { z-index: 1;
  --font-height: 0; font-size: calc(var(--text-scale-factor) * var(--font-height));
  --scale-x: 1; --rotate: 0deg; transform: rotate(var(--rotate)) scaleX(var(--scale-x)) scale(var(--min-font-size-inv)); }
.textLayer .markedContent { display: contents; }
.textLayer ::selection { background: rgba(0, 110, 255, .3); color: transparent; }
/* Metin görünümü */
.reflow { position: absolute; inset: 0; background: var(--page); color: var(--ink); transition: background-color .26s ease-in-out, color .26s ease-in-out;
  font: var(--text-size)/var(--text-line) var(--text-font); letter-spacing: var(--text-spacing); text-align: var(--text-align);
  overflow-wrap: break-word; -webkit-hyphens: manual; hyphens: manual;
  -webkit-text-size-adjust: none; text-size-adjust: none; }
.reflow.scroll { overflow: auto; overscroll-behavior: contain; }
/* Satırlar kenarda sertçe kesilmez, zemine karışır. */
.reflow.scroll::before, .reflow.scroll::after { content: ''; position: fixed; left: 0; right: 0; height: 18px; z-index: 1; pointer-events: none; }
.reflow.scroll::before { top: 0; background: linear-gradient(var(--page), transparent); }
.reflow.scroll::after { bottom: 0; background: linear-gradient(transparent, var(--page)); }
.reflow.scroll .text { width: var(--text-width); margin: 0 auto; padding: 24px 0 45vh; }
.reflow.paged { overflow: hidden; }
.reflow.paged .text { position: absolute; inset: 24px auto 24px 0; width: 100vw; padding: 0 calc((100vw - var(--text-width)) / 2);
  column-width: var(--text-width); column-gap: calc(100vw - var(--text-width)); column-fill: auto; }
/* Bölüm kutusu yer kaplamaz: sayfa sınırında bölünen paragraf iki parçası da satır içi olunca kesintisiz akar. */
.reflow section { display: contents; }
.reflow p, .reflow h2, .reflow h3 { -webkit-user-select: text; user-select: text; margin-bottom: var(--text-gap); }
.reflow p { orphans: 2; widows: 2; }
.reflow p.open { margin-bottom: 0; }
.reflow p.joins, .reflow p.follows { display: inline; }
.reflow p.follows:not(.joins)::after { content: ''; display: block; height: var(--text-gap); }
.reflow h2, .reflow h3 { font-size: 1.32em; line-height: 1.3; margin: .9em 0 .55em; break-after: avoid; break-inside: avoid; text-align: left; }
.reflow h3 { font-size: 1.1em; }
.reflow.scroll .chapter { display: block; margin-top: 3em; }
.reflow.scroll .chapter::before { content: '•  •  •'; display: block; white-space: pre; text-align: center; font-size: 14px; line-height: 1; opacity: .4; margin-bottom: 3.6em; }
/* Tarama sayfası küçülmeden, kaydırılarak okunur. */
.reflow.scroll figure.sheet { width: 100% !important; }
.reflow ::selection { background: rgba(0, 110, 255, .3); }
.reflow .mark { position: static; color: inherit; }
.reflow figure { margin: .6em auto 1em; break-inside: avoid; position: relative; }
.reflow figure canvas { display: block; width: 100%; height: 100%; }
`;
