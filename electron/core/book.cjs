// Book export (from Margin's Book/Export): an EPUB 3 e-book and print-ready HTML that the main process turns into a
// PDF at a trim size (via Chromium's printToPDF), with title page, copyright, dedication, contents and chapters.
const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');
const md = require('./md.cjs');
const { uuid, words, safeName } = require('./novel.cjs');

const TRIMS = { '5x8': [5, 8], '5.25x8': [5.25, 8], '5.5x8.5': [5.5, 8.5], '6x9': [6, 9], a5: [5.83, 8.27] };

function bookSettings(/** @type {any} */ novel) {
  const s = novel.load('book.json', {});
  return { title: novel.title(), subtitle: '', author: '', publisher: '', year: String(new Date().getFullYear()), language: 'en',
    dedication: '', afterword: '', cover: '', trim: '6x9', font: 'Georgia', fontSize: 11, toc: true, chapters: null, sceneBreak: '* * *', dropCaps: false, pageEnds: 'lines', maps: [], pictures: [], ...s };
}
function saveBookSettings(/** @type {any} */ novel, /** @type {Record<string, any>} */ patch) { novel.store('book.json', { ...novel.load('book.json', {}), ...patch }); return bookSettings(novel); }

/** The bytes of a PNG that came as a data address. @param {any} data */
function pngOf(data) {
  const b = Buffer.from(String(data || '').replace(/^data:image\/png;base64,/, ''), 'base64');
  if (b.length < 100 || b.readUInt32BE(0) !== 0x89504e47) throw new Error('The map could not be made.');
  return b;
}
/** Keeps a map in the novel (`Art/Maps/`) and puts it in the book; the same place again replaces it (ADR 087). @param {any} novel @param {{ place: string, name: string, title: string, png: Buffer }} o */
function addMap(novel, { place, name, title, png }) {
  const maps = bookSettings(novel).maps, had = maps.find((/** @type {any} */ m) => m.place === place);
  let file = had?.file || `Art/Maps/${safeName(name)}.png`;
  if (!had && novel.exists(file)) file = `Art/Maps/${safeName(`${name} (${place})`)}.png`;   // another place of that name, or a picture of the author's
  fs.mkdirSync(novel.abs('Art/Maps'), { recursive: true });
  fs.writeFileSync(novel.abs(file), png);
  return saveBookSettings(novel, { maps: had ? maps.map((/** @type {any} */ m) => (m === had ? { place, file, title } : m)) : [...maps, { place, file, title }] });
}
/** The maps of the book with their pictures. One that is gone stops the export: a book without its map should not go to the printer unnoticed. */
function maps(/** @type {any} */ novel, /** @type {any} */ b) {
  return (Array.isArray(b.maps) ? b.maps : []).filter((/** @type {any} */ m) => /^Art\/Maps\/[^\\/:]+\.png$/.test(m?.file)).map((/** @type {any} */ m) => {
    if (!novel.exists(m.file)) throw new Error(`The map “${m.title}” is missing (${m.file}). Make it again on the Universe page, or take it out of the book.`);
    return { title: String(m.title || 'Map'), png: fs.readFileSync(novel.abs(m.file)) };
  });
}

/**
 * The pictures of the chapters, by chapter (ADR 088). `coverArt` holds the rules: only the novel's Art folder, only models whose license allows
 * selling, and a missing file stops the export. @param {any} novel @param {any} b @param {(abs: string) => { data: Buffer, type: string }} photo
 */
function picturesOf(novel, b, photo) {
  const { coverArt } = require('./coverExport.cjs');
  /** @type {Map<string, { data: Buffer, type: string, caption: string }[]>} */
  const by = new Map();
  for (const c of selected(novel, b)) for (const p of (Array.isArray(b.pictures) ? b.pictures : []).filter((/** @type {any} */ x) => x?.chapter === c.path && x.file)) {
    const art = coverArt(novel, String(p.file));
    if (art) by.set(c.path, [...(by.get(c.path) || []), { ...photo(art.abs), caption: String(p.caption || '').trim() }]);
  }
  return by;
}
/** @param {string} abs @returns {{ data: Buffer, type: string }} */
const asItIs = abs => ({ data: fs.readFileSync(abs), type: /\.png$/i.test(abs) ? 'png' : 'jpeg' });
const figure = (/** @type {any} */ src, /** @type {any} */ p, /** @type {string} */ title) => `<figure class="pic"><img src="${src}" alt="${md.escHTML(p.caption || `Picture for ${title}`)}"/>${p.caption ? `<figcaption>${md.escHTML(p.caption)}</figcaption>` : ''}</figure>`;

/** The chapters the book settings select (all when none are picked). */
function selected(/** @type {any} */ novel, b = bookSettings(novel)) {
  const all = novel.chapters();
  return Array.isArray(b.chapters) && b.chapters.length ? all.filter((/** @type {any} */ c) => b.chapters.includes(c.path)) : all;
}

const sceneBreak = (/** @type {any} */ b) => `<p class="scene-break">${md.escHTML(b.sceneBreak)}</p>`;
/**
 * A large first letter (ADR 158), when the chapter begins with one: not before a box, a number or a scene break. A quotation mark in
 * front of it goes along, smaller. Spans, because Kindle doesn't know ::first-letter or ::before. @param {string} html
 */
const dropCap = html => html.replace(/^<p>((?:<(?:em|strong|del|a)\b[^>]*>)*)([“‘’„‚«»‹›¿¡]*)(\p{L}\p{M}*)/u, (_, tags, quote, letter) => `<p class="first-cap">${tags}<span class="cap">${quote && `<span class="cap-q">${quote}</span>`}${letter}</span>`);
/** Its style: three lines of text high at the line height of the page; boxes and scene breaks wait until it ends. @param {number} line */
const capCSS = line => `
.cap{float:left;font-size:${(line * 3.6).toFixed(2)}em;line-height:.76;margin:.04em .08em 0 0;font-variant:normal;font-style:normal;font-weight:normal}.cap-q{font-size:.5em;line-height:0;vertical-align:.7em}
.scene-break,blockquote,pre,aside,table,h2,h3{clear:both}`;

/** @param {any} novel @param {any} b @param {any[]} [of] */
function chapterList(novel, b, of = selected(novel, b)) {
  return of.map((c, i) => {
    const src = novel.read(c.path), html = md.toHTML(src, { dropFirstHeading: true, sceneBreak: sceneBreak(b) });
    return { path: c.path, title: md.titleOf(src, c.name), html: b.dropCaps ? dropCap(html) : html, words: words(md.toText(src)), pictures: md.pictures(src), n: i + 1 };
  });
}

/** Pictures written into the text itself aren't printed; the author is told how many. @param {{ pictures: number }[]} chapters */
const leftOut = chapters => chapters.reduce((a, c) => a + c.pictures, 0);

const EBOOK_CSS = `body{font-family:serif;line-height:1.5;margin:0 5%}h1{text-align:center;margin:2em 0 1.5em;font-weight:normal}p{text-indent:1.4em;margin:0}h1+p,.scene-break+p,pre+p,table+p{text-indent:0}
.scene-break{text-align:center;text-indent:0;margin:1em 0}aside.stat-block{border:1px solid #999;padding:.3em .6em;margin:1em 0;font-family:monospace;font-size:.85em}aside.stat-block table{border-collapse:collapse;width:100%}aside.stat-block caption{font-weight:bold}aside.stat-block th,aside.stat-block td{text-align:left;padding:0 .4em;font-weight:normal}aside.stat-block .divider td{border-top:1px solid #999}pre.system{font-family:monospace;font-size:.85em;white-space:pre-wrap;border:1px solid #999;padding:.5em;margin:1em 0}
.title{text-align:center;margin-top:30%}.title h1{font-size:2em}.center{text-align:center;text-indent:0}blockquote{margin:1em 2em;font-style:italic}
figure.pic{margin:0 0 1.5em;text-align:center;page-break-inside:avoid}figure.pic img{max-width:100%;max-height:80vh}figure.pic figcaption{font-size:.85em;font-style:italic;margin-top:.4em}figure.pic+p{text-indent:0}
table.grid{border-collapse:collapse;margin:1em auto}table.grid th,table.grid td{border:1px solid #999;padding:.2em .6em;text-align:left}`;

const ebookCSS = (/** @type {any} */ b) => EBOOK_CSS + (b.dropCaps ? capCSS(1.5) : '');

const xhtml = (/** @type {string} */ title, /** @type {any} */ body, /** @type {any} */ lang) => `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}" lang="${lang}">\n<head><meta charset="utf-8"/><title>${md.escHTML(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>\n<body>\n${body}\n</body>\n</html>`;
// XHTML wants self-closed void tags.
const xml = (/** @type {any} */ h) => h.replace(/<(hr|br)\s*>/g, '<$1 />').replace(/&nbsp;/g, '&#160;');

const chapterFile = (/** @type {number} */ i) => `ch${String(i + 1).padStart(3, '0')}.xhtml`;
const ebookChapter = (/** @type {any} */ c, /** @type {any} */ figures) => `<h1>${md.escHTML(c.title)}</h1>\n${figures}${c.html}`;

/** @param {any} novel @param {string} outFile @param {{ cover?: Buffer, photo?: (abs: string) => { data: Buffer, type: string } }} [o] cover: the JPEG of the Cover studio, used when the book asks for it */
async function epub(novel, outFile, { cover, photo = asItIs } = {}) {
  const b = bookSettings(novel), art = picturesOf(novel, b, photo), lang = md.escHTML(b.language || 'en');
  if (b.cover === 'studio' && !cover) throw new Error('The cover from the Cover studio could not be made.');
  if (b.cover && b.cover !== 'studio' && !fs.existsSync(b.cover)) throw new Error(`The cover picture is missing (${b.cover}). Choose it again on the Book page, or remove it there.`);
  const chapters = chapterList(novel, b);
  if (!chapters.length) throw new Error('There are no chapters to export.');
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file('META-INF/container.xml', '<?xml version="1.0"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  const id = 'urn:uuid:' + (novel.load('book.json', {}).uuid || (() => { const u = uuid().toLowerCase(); saveBookSettings(novel, { uuid: u }); return u; })());
  /** @type {{ name: string, title: string, props?: any }[]} */
  const files = [];
  /** @type {(name: string, title: string, body: any, props?: any) => void} */
  const add = (name, title, body, props) => { zip.file(`OEBPS/${name}`, xhtml(title, xml(body), lang)); files.push({ name, title, props }); };
  let coverItem = '';
  /** @type {string[]} */
  const pictures = [];
  if (cover && b.cover === 'studio') {
    zip.file('OEBPS/cover.jpg', cover);
    coverItem = '<item id="cover-image" href="cover.jpg" media-type="image/jpeg" properties="cover-image"/>';
    add('cover.xhtml', 'Cover', '<div style="text-align:center"><img src="cover.jpg" alt="Cover" style="max-width:100%;max-height:100%"/></div>');
  } else if (b.cover) {
    const ext = path.extname(b.cover).toLowerCase() === '.png' ? 'png' : 'jpeg';
    zip.file(`OEBPS/cover.${ext === 'png' ? 'png' : 'jpg'}`, fs.readFileSync(b.cover));
    coverItem = `<item id="cover-image" href="cover.${ext === 'png' ? 'png' : 'jpg'}" media-type="image/${ext}" properties="cover-image"/>`;
    add('cover.xhtml', 'Cover', `<div style="text-align:center"><img src="cover.${ext === 'png' ? 'png' : 'jpg'}" alt="Cover" style="max-width:100%;max-height:100%"/></div>`);
  }
  add('title.xhtml', b.title, `<div class="title"><h1>${md.escHTML(b.title)}</h1>${b.subtitle ? `<p class="center">${md.escHTML(b.subtitle)}</p>` : ''}${b.author ? `<p class="center" style="margin-top:3em">${md.escHTML(b.author)}</p>` : ''}</div>`);
  add('copyright.xhtml', 'Copyright', `<p class="center" style="margin-top:40%">Copyright © ${md.escHTML(b.year)} ${md.escHTML(b.author || '')}</p><p class="center">All rights reserved.</p>${b.publisher ? `<p class="center">${md.escHTML(b.publisher)}</p>` : ''}`);
  if (b.dedication) add('dedication.xhtml', 'Dedication', `<p class="center" style="margin-top:30%;font-style:italic">${md.inline(b.dedication)}</p>`);
  maps(novel, b).forEach((/** @type {any} */ m, /** @type {number} */ i) => { zip.file(`OEBPS/map${i + 1}.png`, m.png); pictures.push(`<item id="map-image${i + 1}" href="map${i + 1}.png" media-type="image/png"/>`); add(`map${i + 1}.xhtml`, m.title, `<div style="text-align:center"><img src="map${i + 1}.png" alt="Map: ${md.escHTML(m.title)}" style="max-width:100%;max-height:100%"/></div>`); });
  chapters.forEach((c, i) => add(chapterFile(i), c.title, ebookChapter(c, (art.get(c.path) || []).map((p, k) => { const name = `pic${i + 1}-${k + 1}.${p.type === 'png' ? 'png' : 'jpg'}`; zip.file(`OEBPS/${name}`, p.data); pictures.push(`<item id="pic${i + 1}-${k + 1}" href="${name}" media-type="image/${p.type}"/>`); return figure(name, p, c.title); }).join(''))));
  if (b.afterword) add('afterword.xhtml', 'Afterword', `<h1>Afterword</h1>\n${md.toHTML(b.afterword, { sceneBreak: sceneBreak(b) })}`);
  const nav = `<nav epub:type="toc" id="toc"><h1>Contents</h1><ol>${files.filter(f => f.name !== 'cover.xhtml').map(f => `<li><a href="${f.name}">${md.escHTML(f.title)}</a></li>`).join('')}</ol></nav>`;
  zip.file('OEBPS/nav.xhtml', xhtml('Contents', nav, lang));
  zip.file('OEBPS/style.css', ebookCSS(b));
  const manifest = files.map((f, i) => `<item id="f${i}" href="${f.name}" media-type="application/xhtml+xml"/>`).join('\n');
  const spine = files.map((f, i) => `<itemref idref="f${i}"/>`).join('\n');
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  zip.file('OEBPS/content.opf', `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="${lang}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="bookid">${id}</dc:identifier><dc:title>${md.escHTML(b.title)}</dc:title><dc:language>${lang}</dc:language>
${b.author ? `<dc:creator>${md.escHTML(b.author)}</dc:creator>` : ''}${b.publisher ? `<dc:publisher>${md.escHTML(b.publisher)}</dc:publisher>` : ''}
<meta property="dcterms:modified">${now}</meta>${coverItem ? '<meta name="cover" content="cover-image"/>' : ''}
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="css" href="style.css" media-type="text/css"/>
${coverItem}${pictures.join('\n')}
${manifest}
</manifest>
<spine>
${spine}
</spine>
</package>`);
  const buf = await zip.generateAsync({ type: 'nodebuffer', mimeType: 'application/epub+zip', compression: 'DEFLATE' });
  fs.writeFileSync(outFile, buf);
  return { file: outFile, chapters: chapters.length, words: chapters.reduce((a, c) => a + c.words, 0), pictures: leftOut(chapters), pages: Object.fromEntries(chapters.map((c, i) => [`OEBPS/${chapterFile(i)}`, c.path])) };
}

const MARGIN = { top: 0.75, outer: 0.6, bottom: 0.8, inner: 0.75 };   // inches; the inner one is at the spine
const trimOf = (/** @type {any} */ b) => /** @type {Record<string, number[]>} */ (TRIMS)[b.trim] || TRIMS['6x9'];
function printCSS(/** @type {any} */ b) {
  const [w = 6, h = 9] = trimOf(b);
  const alone = b.pageEnds === 'even' ? 1 : 2;   // how many lines of a paragraph may stand alone at the end or the top of a page
  const font = String(b.font || 'Georgia').replace(/[;"{}]/g, '');
  return `@page{size:${w}in ${h}in;margin:${MARGIN.top}in ${MARGIN.outer}in ${MARGIN.bottom}in ${MARGIN.inner}in}
@page :left{margin-left:${MARGIN.outer}in;margin-right:${MARGIN.inner}in}
html{font-family:"${font}",Georgia,serif;font-size:${Number(b.fontSize) || 11}pt;line-height:1.38;color:#000;-webkit-print-color-adjust:exact}
body{margin:0;hyphens:auto;text-align:justify}
p{margin:0;text-indent:1.5em;orphans:${alone};widows:${alone}}h1+p,.scene-break+p,pre+p,.first{text-indent:0}
.page{break-after:page}.chapter{break-before:page;padding-top:1.4in}
.chapter h1{font-weight:normal;font-size:1.6em;text-align:center;margin:0 0 .3em}.chapter .num{text-align:center;text-transform:uppercase;letter-spacing:.2em;font-size:.8em;margin-bottom:.4em;text-indent:0}
.chapter h1 + p::first-line{font-variant:small-caps}
.scene-break{text-align:center;text-indent:0;margin:.8em 0}
aside.stat-block{border:1px solid #444;padding:.3em .6em;margin:.8em 0;break-inside:avoid;font-family:Consolas,monospace;font-size:.8em}aside.stat-block table{border-collapse:collapse;width:100%}aside.stat-block caption{font-weight:bold;text-align:center}aside.stat-block th,aside.stat-block td{text-align:left;padding:0 .4em;text-indent:0;font-weight:normal}aside.stat-block .divider td{border-top:1px solid #888}
pre.system{font-family:Consolas,monospace;font-size:.8em;white-space:pre-wrap;border:1px solid #444;padding:.4em .6em;margin:.8em 0;break-inside:avoid;text-align:left}
.title{text-align:center;padding-top:2.2in}.title h1{font-size:2.4em;font-weight:normal;margin:0}.title .sub{font-style:italic;margin-top:.6em}.title .by{margin-top:2in;font-size:1.2em}
.copy{padding-top:5in;font-size:.8em;text-align:center}.copy p,.ded p,.toc p{text-indent:0}.ded{text-align:center;padding-top:2.4in;font-style:italic}
.map{text-align:center}.map img{max-width:100%;max-height:${h - 1.6}in;display:block;margin:0 auto}
figure.pic{margin:0 0 1em;text-align:center;break-inside:avoid}figure.pic img{max-width:100%;max-height:${(h - 1.6) * 0.55}in}figure.pic figcaption{font-size:.85em;font-style:italic;margin-top:.3em}figure.pic+p{text-indent:0}
.toc{padding-top:1in}.toc h2{text-align:center;font-weight:normal}.toc p{display:flex;gap:.5em;margin:.2em 0}.toc span{flex:1;border-bottom:1px dotted #999}
blockquote{margin:1em 2em;font-style:italic}
table.grid{border-collapse:collapse;margin:.8em auto;break-inside:avoid}table.grid th,table.grid td{border:1px solid #888;padding:.2em .6em;text-align:left}table.grid+p{text-indent:0}${b.dropCaps ? capCSS(1.38) : ''}`;
}
const inPage = (/** @type {any} */ c, /** @type {any} */ art) => (art.get(c.path) || []).map((/** @type {any} */ p) => figure(`data:image/${p.type};base64,${p.data.toString('base64')}`, p, c.title)).join('');
const printChapter = (/** @type {any} */ c, /** @type {any} */ art) => `<section class="chapter"><p class="num">Chapter ${c.n}</p><h1>${md.escHTML(c.title)}</h1>${inPage(c, art)}${c.html}</section>`;
const doc = (/** @type {any} */ b, /** @type {string} */ title, /** @type {any} */ css, /** @type {any} */ body) => `<!DOCTYPE html><html lang="${md.escHTML(b.language)}"><head><meta charset="utf-8"><title>${md.escHTML(title)}</title><style>${css}</style></head><body>${body}</body></html>`;

/** Print-ready HTML for printToPDF: mirrored margins, chapters on a new page. */
function printHTML(/** @type {any} */ novel, { photo = asItIs } = {}) {
  const b = bookSettings(novel), art = picturesOf(novel, b, photo), [w, h] = trimOf(b);
  const chapters = chapterList(novel, b);
  if (!chapters.length) throw new Error('There are no chapters to export.');
  const parts = [`<section class="title page"><h1>${md.escHTML(b.title)}</h1>${b.subtitle ? `<div class="sub">${md.escHTML(b.subtitle)}</div>` : ''}${b.author ? `<div class="by">${md.escHTML(b.author)}</div>` : ''}</section>`,
    `<section class="copy page"><p>Copyright © ${md.escHTML(b.year)} ${md.escHTML(b.author || '')}</p><p>All rights reserved.</p>${b.publisher ? `<p>${md.escHTML(b.publisher)}</p>` : ''}</section>`];
  if (b.dedication) parts.push(`<section class="ded page"><p>${md.inline(b.dedication)}</p></section>`);
  if (b.toc) parts.push(`<section class="toc page"><h2>Contents</h2>${chapters.map(c => `<p>${md.escHTML(c.title)}</p>`).join('')}</section>`);
  for (const m of maps(novel, b)) parts.push(`<section class="map page"><img src="data:image/png;base64,${m.png.toString('base64')}" alt="${md.escHTML(m.title)}"></section>`);
  for (const c of chapters) parts.push(printChapter(c, art));
  if (b.afterword) parts.push(`<section class="chapter"><h1>Afterword</h1>${md.toHTML(b.afterword, { sceneBreak: sceneBreak(b) })}</section>`);
  return { html: doc(b, b.title, printCSS(b), parts.join('\n')),
    width: w, height: h, chapters: chapters.length, words: chapters.reduce((a, c) => a + c.words, 0), pictures: leftOut(chapters) };
}

/**
 * One chapter as the PDF or an e-reader shows it, for the preview next to the editor (ADR 140). Sizes in inches.
 * @param {any} novel @param {string} rel @param {string} kind 'print' | 'reader' @param {{ photo?: (abs: string) => { data: Buffer, type: string } }} [o]
 */
function page(novel, rel, kind, { photo = asItIs } = {}) {
  if (kind !== 'print' && kind !== 'reader') throw new Error('There is no such preview.');
  const b = bookSettings(novel), one = novel.chapters().filter((/** @type {any} */ c) => c.path === rel);
  if (!one.length) throw new Error('Only a chapter can be shown as a page.');
  const at = selected(novel, b).findIndex((/** @type {any} */ c) => c.path === rel), all = novel.chapters().findIndex((/** @type {any} */ c) => c.path === rel);
  const c = { ...chapterList(novel, b, one)[0], n: (at < 0 ? all : at) + 1 }, art = picturesOf(novel, { ...b, chapters: [rel] }, photo);
  if (kind === 'reader') return { html: doc(b, c.title || '', ebookCSS(b), `\n${ebookChapter(c, inPage(c, art))}\n`), width: 3.57, height: 4.83, points: 10, margin: { top: 0.25, outer: 0.25, bottom: 0.25, inner: 0.25 } };   // a 6-inch e-reader
  const [width, height] = trimOf(b);
  return { html: doc(b, c.title || '', printCSS(b), printChapter(c, art)), width, height, margin: MARGIN };
}

/** One Markdown or plain-text manuscript file. */
function manuscript(/** @type {any} */ novel, format = 'md') {
  const b = bookSettings(novel);
  const head = `# ${b.title}\n\n${b.author ? `by ${b.author}\n\n` : ''}`;
  // 'narration': an audiobook script, stat blocks read aloud as sentences (ADR 042)
  const as = format === 'narration' ? (/** @type {any} */ t) => md.toText(require('./statblock.cjs').narrateMarkdown(t)) : format === 'txt' ? (/** @type {any} */ t) => md.toText(t) : (/** @type {any} */ t) => md.visible(t).trim();
  // Each chapter on its own: a fence or a comment left open in one must not reach into the next.
  return `${as(head)}\n\n${selected(novel, b).map((/** @type {any} */ c) => as(novel.read(c.path))).join('\n\n\n')}`;
}

module.exports = { TRIMS, pngOf, addMap, bookSettings, saveBookSettings, epub, printHTML, page, manuscript, chapterList, selected };
