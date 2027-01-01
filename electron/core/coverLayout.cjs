// Cover layout (HANDOFF Part 6.1–6.3; ADR 019): the art model paints a picture without text, and Inkwright sets all
// the type here, in HTML that Electron renders to the eBook JPEG (capturePage) and the paperback PDF (printToPDF).
// Fonts are the shipped SIL OFL fonts (resources/fonts/LICENSES.md). All author text is escaped.
const fs = require('fs');
const path = require('path');

const esc = (/** @type {unknown} */ s) => String(s ?? '').replace(/[&<>"']/g, c => /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] || c);
const num = (/** @type {number} */ n) => String(+n.toFixed(4));
/** @param {unknown} c @param {string} fallback */
function color(c, fallback) {
  if (c == null || c === '') return fallback;
  if (!/^#[0-9a-f]{6}$/i.test(String(c))) throw new Error(`Not a colour: ${c}. Use a colour like #c8692a.`);
  return String(c);
}
/** @param {string} dir @param {string} name */
const fontUrl = (dir, name) => `data:font/ttf;base64,${fs.readFileSync(path.join(dir, name)).toString('base64')}`;   // inside the page: a file: page may not load files from the packaged app (ADR 067)
/** Only a data: image may be the art (never a web address or a file). @param {unknown} u */
function artUrl(u) {
  const s = String(u || '');
  if (!s) return '';
  if (!/^(data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+)$/.test(s)) throw new Error('The cover art must be a picture on this PC.');
  return s;
}

/**
 * @typedef {{ title: string, series?: string, number?: number | string, author?: string, tagline?: string, blurb?: string, artUrl?: string,
 *   accent?: string, titleColor?: string, titlePosition?: 'top' | 'bottom', titlePx?: number,
 *   title3dUrl?: string, title3dLines?: number, title3dShape?: number }} CoverSpec  title3d…: a rendered title (ADR 113), its lines and height ÷ width
 */

/** @param {{ fontDir: string }} o */
function fontFaces({ fontDir }) {
  return `@font-face { font-family: 'Cinzel'; src: url('${fontUrl(fontDir, 'Cinzel.ttf')}'); font-weight: 400 900; }
@font-face { font-family: 'EB Garamond'; src: url('${fontUrl(fontDir, 'EBGaramond.ttf')}'); font-weight: 400 800; }`;
}

const SOLID_MAX = 1420;   // of 1600: on paper this leaves 0.2 in to the cut edge (KDP wants 0.125 in)

/** The front cover's parts, sized in `unit` per 1600 px of cover width. @param {CoverSpec} s @param {(px: number) => string} u */
function frontParts(s, u) {
  const accent = color(s.accent, '#c8692a'), ink = color(s.titleColor, '#f6efe4');
  const top = (s.titlePosition || 'top') === 'top';
  const longest = Math.max(1, ...String(s.title || '').split(/[\s-]+/).map(w => [...w].length));
  const titlePx = Math.max(60, Math.min(320, Number(s.titlePx) || 200, s.title3dUrl ? 320 : 1380 / (longest * 0.76)));   // the longest word stays in one piece
  // a 3D title is nearly as wide as the cover from the middle of the size slider on; its letters are about 0.7 of a line high
  const solid = s.title3dUrl ? artUrl(s.title3dUrl) : '', solidPx = SOLID_MAX * Math.min(1, titlePx / 200);
  const css = `
.art { position: absolute; inset: 0; background: #1b1714 ${s.artUrl ? `url('${artUrl(s.artUrl)}')` : ''} center / cover no-repeat; }
.shade { position: absolute; left: 0; right: 0; ${top ? 'top: 0' : 'bottom: 0'}; height: 42%; background: linear-gradient(${top ? '180deg' : '0deg'}, rgba(0,0,0,.72), rgba(0,0,0,0)); }
.foot { position: absolute; left: 0; right: 0; ${top ? 'bottom: 0' : 'top: 0'}; height: 22%; background: linear-gradient(${top ? '0deg' : '180deg'}, rgba(0,0,0,.7), rgba(0,0,0,0)); }
.block { position: absolute; left: ${u(110)}; right: ${u(110)}; ${top ? `top: ${u(150)}` : `bottom: ${u(260)}`}; text-align: center; color: ${ink}; }
.series { font: 600 ${u(54)} 'Cinzel', serif; letter-spacing: .32em; text-transform: uppercase; color: ${accent}; text-shadow: 0 ${u(3)} ${u(10)} rgba(0,0,0,.8); }
.title { font: 700 ${u(titlePx)} / 1.02 'Cinzel', serif; margin: ${u(30)} 0; text-shadow: 0 ${u(6)} ${u(24)} rgba(0,0,0,.85), 0 0 ${u(4)} rgba(0,0,0,.9); overflow-wrap: break-word; }
.title3d { display: block; width: ${u(solidPx)}; position: relative; left: 50%; transform: translateX(-50%); margin: ${u(24)} 0; font-size: ${u(solidPx * (s.title3dShape || 0.5) / Math.max(1, s.title3dLines || 1))}; filter: drop-shadow(0 ${u(10)} ${u(22)} rgba(0,0,0,.75)); }
.badge { display: inline-block; font: 600 ${u(46)} 'Cinzel', serif; letter-spacing: .2em; padding: ${u(10)} ${u(34)}; border: ${u(3)} solid ${accent}; color: ${ink}; background: rgba(0,0,0,.35); }
.tagline { font: italic 500 ${u(58)} 'EB Garamond', serif; margin-top: ${u(26)}; text-shadow: 0 ${u(3)} ${u(12)} rgba(0,0,0,.85); }
.author { position: absolute; left: 0; right: 0; ${top ? `bottom: ${u(120)}` : `top: ${u(120)}`}; text-align: center; font: 600 ${u(84)} 'Cinzel', serif; letter-spacing: .14em; color: ${ink}; text-shadow: 0 ${u(4)} ${u(16)} rgba(0,0,0,.9); }`;
  const html = `<div class="art"></div><div class="shade"></div><div class="foot"></div>
<div class="block">${s.series ? `<div class="series">${esc(s.series)}</div>` : ''}${solid ? `<img class="title3d" id="cover-title" src="${solid}" alt="${esc(s.title)}">` : `<div class="title" id="cover-title">${esc(s.title)}</div>`}${s.number ? `<div class="badge">Book ${esc(s.number)}</div>` : ''}${s.tagline ? `<div class="tagline">${esc(s.tagline)}</div>` : ''}</div>
${s.author ? `<div class="author">${esc(s.author)}</div>` : ''}`;
  return { css, html, titlePx, ink };
}

/** The Kindle eBook cover, 1600 × 2560 px. @param {CoverSpec} s @param {{ fontDir: string }} o */
function front(s, o) {
  const p = frontParts(s, px => `${num(px)}px`);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${fontFaces(o)}
@page { size: 1600px 2560px; margin: 0; }
html, body { margin: 0; width: 1600px; height: 2560px; overflow: hidden; background: #000; }
.cover { position: relative; width: 1600px; height: 2560px; overflow: hidden; }
${p.css}
</style></head><body><div class="cover">${p.html}</div></body></html>`;
}

const SPINE_LEAST = 0.097;   // 7 pt, the smallest type KDP prints on a spine
/**
 * How big the spine's words and the back cover text can be, so that the words stay on the spine and the text above the
 * white box for the barcode. Widths are counted from the letters (a little too wide, never too narrow). @param {CoverSpec} s
 * @param {ReturnType<typeof import('./cover.cjs').paperback>} d @returns {{ spine: number, blurb: number, warnings: string[] }}
 */
function fitWrap(s, d) {
  const letters = [s.title, s.author].map(x => [...String(x || '')].length).reduce((a, b) => a + b, 0), room = d.trim.height + 2 * d.bleed - 0.6 - 0.25;
  const spine = Math.min(0.32, Math.max(0.08, d.spineTextWidth * 0.62), room / (Math.max(1, letters) * 0.86));
  const wide = d.layout.spineX - d.bleed - 1.2, high = d.height - 2 * d.bleed - 0.8 - 1.45 - 0.1;
  const parts = String(s.blurb || '').split(/\n\s*\n/).map(x => x.trim()).filter(Boolean);
  const tall = (/** @type {number} */ px) => parts.reduce((sum, p) => sum + Math.max(1, Math.ceil(p.length * px * 0.44 / wide)) * px * 1.45 + 0.12, 0);
  let blurb = 0.17;
  while (blurb > 0.131 && tall(blurb) > high) blurb = Math.round((blurb - 0.005) * 1000) / 1000;
  return { spine, blurb, warnings: [
    ...(d.spineText && spine < SPINE_LEAST ? ['The title and the author are too long for the spine: the letters get smaller than KDP prints (7 pt). A shorter title helps.'] : []),
    ...(tall(blurb) > high ? ['The back cover text is too long: it runs behind the white box where KDP prints the barcode. Make it shorter.'] : [])] };
}

/**
 * The paperback full wrap (back, spine, front with bleed) in inches, from `cover.paperback`.
 * @param {CoverSpec} s @param {ReturnType<typeof import('./cover.cjs').paperback>} d @param {{ fontDir: string }} o
 */
function wrap(s, d, o) {
  const inch = (/** @type {number} */ x) => `${num(x)}in`;
  const frontW = d.trim.width + d.bleed;   // the front panel runs out to the outside bleed
  const p = frontParts(s, px => inch(px / 1600 * frontW));
  const accent = color(s.accent, '#c8692a');
  const blurb = String(s.blurb || '').split(/\n\s*\n/).filter(Boolean).map(x => `<p>${esc(x.trim())}</p>`).join('');
  const fit = fitWrap(s, d);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${fontFaces(o)}
@page { size: ${inch(d.width)} ${inch(d.height)}; margin: 0; }
html, body { margin: 0; width: ${inch(d.width)}; height: ${inch(d.height)}; overflow: hidden; background: #111; }
.panel { position: absolute; top: 0; height: ${inch(d.height)}; overflow: hidden; }
.back { left: 0; width: ${inch(d.layout.spineX)}; background: #15110e; color: #efe6d8; }
.back .bg { position: absolute; inset: -0.4in; background: ${s.artUrl ? `url('${artUrl(s.artUrl)}') center / cover` : accent}; filter: blur(0.25in) brightness(.35); }
.back .text { position: absolute; left: ${inch(d.bleed + 0.6)}; right: 0.6in; top: ${inch(d.bleed + 0.8)}; font: 400 ${inch(fit.blurb)} / 1.45 'EB Garamond', serif; }
.back .text p { margin: 0 0 0.12in; }
.barcode { position: absolute; width: 2in; height: 1.2in; right: 0.25in; bottom: ${inch(d.bleed + 0.25)}; background: #fff; }
.spine { left: ${inch(d.layout.spineX)}; width: ${inch(d.spine)}; background: ${accent}; }
.spine-text { position: absolute; inset: 0.3in 0; display: flex; align-items: center; justify-content: space-between; writing-mode: vertical-rl; text-orientation: sideways; font: 700 ${inch(fit.spine)} 'Cinzel', serif; color: #fff; letter-spacing: .08em; white-space: nowrap; }
.front { left: ${inch(d.layout.frontX)}; width: ${inch(frontW)}; }
${p.css}
</style></head><body>
<div class="panel back"><div class="bg"></div><div class="text">${blurb}</div><div class="barcode"></div></div>
<div class="panel spine">${d.spineText ? `<div class="spine-text"><span>${esc(s.title)}</span><span>${esc(s.author || '')}</span></div>` : ''}</div>
<div class="panel front">${p.html}</div>
</body></html>`;
}

const BANNER = Object.freeze({ width: 2500, height: 625, maxBytes: 3 * 1024 * 1024 });   // ADR 165

/**
 * A wide banner from the same picture, for a Patreon page or a website. Phones cut off the sides, so words stay in the
 * middle. @param {CoverSpec} s @param {{ part?: number, words?: boolean }} pick  part: 0 (top of the picture) to 100
 * @param {{ fontDir: string }} o
 */
function banner(s, { part = 50, words = true }, o) {
  const at = Math.max(0, Math.min(100, Number.isFinite(Number(part)) ? Number(part) : 50));
  const ink = color(s.titleColor, '#f6efe4'), accent = color(s.accent, '#c8692a'), title = String(s.title || '').trim();
  const longest = Math.max(1, ...title.split(/\s+/).map(w => w.length));
  const px = Math.round(Math.max(48, Math.min(180, 1600 / (longest * 0.82), 3000 / (Math.max(1, title.length) * 0.82))));   // two lines at most
  const solid = s.title3dUrl ? artUrl(s.title3dUrl) : '';
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${fontFaces(o)}
html, body { margin: 0; width: ${BANNER.width}px; height: ${BANNER.height}px; overflow: hidden; background: #1b1714; }
.art { position: absolute; inset: 0; background: ${s.artUrl ? `url('${artUrl(s.artUrl)}')` : accent} 50% ${num(at)}% / cover no-repeat; }
.shade { position: absolute; inset: 0; background: radial-gradient(ellipse at center, rgba(0,0,0,.62), rgba(0,0,0,.18) 75%); }
.words { position: absolute; inset: 40px 420px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; color: ${ink}; }
.title { font: 700 ${px}px / 1.05 'Cinzel', serif; text-shadow: 0 6px 24px rgba(0,0,0,.85), 0 0 4px rgba(0,0,0,.9); overflow-wrap: anywhere; }
.title3d { max-width: 1500px; max-height: 400px; filter: drop-shadow(0 8px 18px rgba(0,0,0,.8)); }
.author { margin-top: 26px; font: 600 54px 'Cinzel', serif; letter-spacing: .14em; text-shadow: 0 4px 16px rgba(0,0,0,.9); }
</style></head><body><div class="art"></div>${words ? `<div class="shade"></div>
<div class="words">${solid ? `<img class="title3d" src="${solid}" alt="${esc(title)}">` : `<div class="title">${esc(title)}</div>`}${s.author ? `<div class="author">${esc(s.author)}</div>` : ''}</div>` : ''}</body></html>`;
}

/** WCAG contrast ratio between the ink (a hex colour or an [r, g, b] average) and an [r, g, b] average. @param {string | number[]} hex @param {number[]} rgb */
function contrast(hex, rgb) {
  const lum = (/** @type {number[]} */ c) => { const [r = 0, g = 0, b = 0] = c.map(v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const h = String(hex).replace('#', '');
  const a = lum(Array.isArray(hex) ? hex : [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16))), b = lum(rgb);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * Amazon shows covers about 100 px tall in search results. Below ~4 px of letter height the title can't be read,
 * and below a contrast of 3:1 it fades into the art. @param {{ titlePx: number, contrast: number, height?: number, solid?: boolean }} o
 */
function thumbnailCheck({ titlePx, contrast: c, height = 2560, solid = false }) {
  const out = [];
  if (titlePx * 0.7 * (100 / height) < 4) out.push('The title is too small to read at Amazon’s thumbnail size (about 100 px tall). Make it bigger.');
  if (c < 3) out.push(`The title has too little contrast with the picture behind it (${c.toFixed(1)}:1, aim for 3:1 or more). Pick a ${solid ? 'lighter or darker material' : 'lighter or darker title colour'}, or move the title.`);
  return out;
}

// Runs inside the rendered front cover: the average colour of the art behind the title, for the contrast check.
const MEASURE = `(async () => {
  const t = document.getElementById('cover-title'), art = document.querySelector('.art');
  const r = t.getBoundingClientRect(), cv = document.createElement('canvas');
  cv.width = 1600; cv.height = 2560;
  const ctx = cv.getContext('2d');
  const m = getComputedStyle(art).backgroundImage.match(/url\\("?(.*?)"?\\)/);
  if (m) { const img = new Image(); img.src = m[1]; await img.decode(); const s = Math.max(1600 / img.width, 2560 / img.height);
    ctx.drawImage(img, (1600 - img.width * s) / 2, (2560 - img.height * s) / 2, img.width * s, img.height * s); }
  // the same dark shade the page draws behind the title
  const top = getComputedStyle(document.querySelector('.shade')).top === '0px', h = 2560 * 0.42;
  const g = ctx.createLinearGradient(0, top ? 0 : 2560, 0, top ? h : 2560 - h);
  g.addColorStop(0, 'rgba(0,0,0,.72)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, top ? 0 : 2560 - h, 1600, h);
  const d = ctx.getImageData(Math.max(0, r.left), Math.max(0, r.top), Math.max(1, Math.min(r.width, 1600)), Math.max(1, Math.min(r.height, 2560))).data;
  let R = 0, G = 0, B = 0, n = 0;
  for (let i = 0; i < d.length; i += 16) { R += d[i]; G += d[i + 1]; B += d[i + 2]; n++; }
  let ink = null;   // a 3D title has no single colour: the average of its letters
  if (t.tagName === 'IMG') { await t.decode(); cv.width = 400; cv.height = Math.max(1, Math.round(400 * t.naturalHeight / t.naturalWidth)); ctx.drawImage(t, 0, 0, cv.width, cv.height);
    const q = ctx.getImageData(0, 0, cv.width, cv.height).data; const c = [0, 0, 0]; let k = 0;
    for (let i = 0; i < q.length; i += 4) if (q[i + 3] > 200) { c[0] += q[i]; c[1] += q[i + 1]; c[2] += q[i + 2]; k++; }
    if (k) ink = c.map(x => x / k); }
  return { rgb: [R / n, G / n, B / n], ink, titlePx: parseFloat(getComputedStyle(t).fontSize) };
})()`;

module.exports = { SOLID_MAX, BANNER, front, fitWrap, wrap, banner, contrast, thumbnailCheck, MEASURE, esc, fontFaces, artUrl };
