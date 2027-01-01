// Cover studio data and the checks on exported cover files (HANDOFF Part 6.3–6.6; ADR 019). Rendering happens in
// main (an offscreen window: capturePage for the eBook JPEG, printToPDF for the paperback wrap); every file is
// measured again here after it is written, so a wrong size never reaches KDP quietly.
const fs = require('fs');
const cover = require('./cover.cjs');
const { appError } = require('../storage/atomic.cjs');

const DEFAULTS = Object.freeze({ art: '', idea: '', series: '', number: '', tagline: '', blurb: '', accent: '#c8692a', titleColor: '#f6efe4',
  titlePosition: 'top', titlePx: 200, titleLook: '', title3d: null, briefNotes: '', briefPeople: null, trim: '6x9', paper: 'cream', pages: 0 });
const OWN = ['title', 'author'];   // these come from the Book settings, never from cover.json

/** The cover design: defaults, then what was saved, then the book's title and author. @param {any} novel */
function spec(novel) {
  const book = require('./book.cjs').bookSettings(novel);
  const saved = novel.load('cover.json', {});
  const trim = cover.TRIMS.includes(book.trim) ? book.trim : DEFAULTS.trim;
  const s = { ...DEFAULTS, trim, ...saved, title: book.title, author: book.author };
  return s;
}
/** @param {any} novel @param {Record<string, any>} patch */
function saveSpec(novel, patch) {
  const clean = Object.fromEntries(Object.entries(patch || {}).filter(([k]) => k in DEFAULTS && !OWN.includes(k)));
  novel.store('cover.json', { ...novel.load('cover.json', {}), ...clean });
  return spec(novel);
}

/** A rough page count from the word count (about 300 words on a 6 × 9 page), even, at least KDP's 24. @param {number} words @param {string} trim */
function estimatePages(words, trim) {
  let t;
  try { t = cover.parseTrim(trim); } catch { t = { width: 6, height: 9 }; }
  const perPage = 300 * (t.width * t.height) / 54;
  const n = Math.ceil((Number(words) || 0) / perPage) + (words ? 8 : 0);   // + title page, copyright, contents, end matter
  return Math.max(24, n + (n % 2));
}

/** Width and height from a JPEG's start-of-frame marker, or null. @param {Buffer} b */
function jpegSize(b) {
  if (!b || b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1] ?? 0;
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

/** The first page's size in inches and the page count, from the PDF's MediaBox entries, or null. @param {Buffer} b */
function pdfPageSize(b) {
  const s = b.toString('latin1');
  const m = /\/MediaBox\s*\[\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\]/.exec(s);
  if (!m) return null;
  const r = (/** @type {number} */ x) => Math.round(x / 72 * 1000) / 1000;
  const [left = 0, bottom = 0, right = 0, top = 0] = m.slice(1).map(Number);
  return { width: r(right - left), height: r(top - bottom), pages: (s.match(/\/Type\s*\/Page(?![a-z])/g) || []).length };
}

const num = (/** @type {number} */ n) => String(+n.toFixed(3));

/** Problems with the eBook JPEG (none = fine). @param {Buffer} b */
function checkEbook(b) {
  const s = jpegSize(b);
  if (!s) return ['The eBook cover is not a JPEG file.'];
  const out = [];
  if (s.width !== cover.EBOOK.width || s.height !== cover.EBOOK.height) out.push(`The eBook cover is ${s.width} × ${s.height} px; Kindle wants ${cover.EBOOK.width} × ${cover.EBOOK.height} px.`);
  if (b.length >= cover.EBOOK.maxBytes) out.push('The eBook cover is 50 MB or more; KDP takes less than 50 MB.');
  return out;
}

/** Problems with the paperback PDF (none = fine). @param {Buffer} b @param {ReturnType<typeof cover.paperback>} dims */
function checkWrap(b, dims) {
  const s = pdfPageSize(b);
  if (!s) return ['The paperback cover PDF could not be measured.'];
  const out = [];
  if (Math.abs(s.width - dims.width) > 0.01 || Math.abs(s.height - dims.height) > 0.01) out.push(`The PDF is ${num(s.width)} × ${num(s.height)} in, but this wrap must be ${num(dims.width)} × ${num(dims.height)} in.`);
  if (s.pages > 1) out.push(`The PDF has ${s.pages} pages; a KDP cover is one page.`);
  return out;
}

/**
 * Warnings when the art has too few pixels: for the 1600 × 2560 eBook cover, and for 300 DPI on the printed front
 * (the art fills the front panel including bleed). @param {{ width: number, height: number } | null | undefined} px
 * @param {ReturnType<typeof cover.paperback> | null} dims
 */
function sharpness(px, dims) {
  if (!px?.width || !px?.height) return [];
  const out = [];
  if (px.width < cover.EBOOK.width * 0.9 || px.height < cover.EBOOK.height * 0.9) out.push(`The picture is ${px.width} × ${px.height} px, smaller than the 1600 × 2560 eBook cover, so it will look a little soft. An upscale model in ComfyUI fixes this (see Help).`);
  if (dims) {
    const dpi = Math.floor(Math.min(px.width / (dims.trim.width + dims.bleed), px.height / dims.height));
    if (dpi < cover.DPI) out.push(`On the printed cover the picture is about ${dpi} DPI; KDP asks for ${cover.DPI} DPI, so it will print soft.`);
  }
  return out;
}

/**
 * The art for the cover: a picture in the novel's Art folder. Art Inkwright painted has a sidecar, and its model's
 * license must allow selling (the catalog decides, not the sidecar). Pictures without a sidecar are the author's own.
 * @param {any} novel @param {string} rel
 */
function coverArt(novel, rel) {
  if (!rel) return null;
  if (!/^Art\/[^\\]+\.(png|jpe?g)$/i.test(rel) || rel.split('/').includes('..')) throw appError('BAD_PATH', 'The cover art must be a picture in the novel’s Art folder.');
  const abs = novel.abs(rel);
  if (!fs.existsSync(abs)) throw appError('COVER_ART', `The cover picture ${rel} is gone. Pick another one.`);
  /** @type {any} */
  let sidecar = null;
  try { sidecar = JSON.parse(fs.readFileSync(abs.replace(/\.(png|jpe?g)$/i, '.json'), 'utf8')); } catch { /* the author's own picture */ }
  if (sidecar) {
    const entry = require('../comfy/art.cjs').catalog().find((/** @type {any} */ m) => m.id === sidecar.modelId);
    cover.assertCommercial({ modelId: sidecar.modelId || sidecar.model || 'an unknown model', license: entry ? entry.license : sidecar.license, nonCommercial: !!(entry?.nonCommercial || sidecar.nonCommercial) });
  }
  const pixels = sidecar?.pixels || (/\.png$/i.test(rel) ? require('../comfy/art.cjs').pngSize(fs.readFileSync(abs)) : null);
  return { rel, abs, sidecar, pixels };
}

module.exports = { spec, saveSpec, estimatePages, jpegSize, pdfPageSize, checkEbook, checkWrap, sharpness, coverArt, DEFAULTS };
