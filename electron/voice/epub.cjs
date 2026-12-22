// Voice Lab import (ADR 060, PR C1): an EPUB becomes clean chapters of plain text, paragraphs kept.
//
// The book is untrusted data (HANDOFF Part 9.3). Reading is bounded: file size, number of entries, size of each
// entry after unpacking (counted while it unpacks, so a lying header cannot hide a zip bomb) and the total. Nothing is
// written to disk from the archive, and links in the package are resolved inside the archive only (no `../` out of
// it). Text is decoded by its byte-order mark or XML declaration, falling back to Windows-1252 when UTF-8 is broken.
// Front and back matter (cover, title page, contents, copyright, dedication, acknowledgements, afterword, author's
// notes, "Support me on Patreon") is dropped, by the package's own labels first and by its headings second.
const crypto = require('crypto');
const path = require('path');
const JSZip = require('jszip');

/** Limits for one book. Generous for a long web-novel volume, small for an attack. */
const LIMITS = Object.freeze({ fileBytes: 100 * 1024 * 1024, entries: 5000, entryBytes: 16 * 1024 * 1024, totalBytes: 256 * 1024 * 1024, chapters: 3000 });

const err = (/** @type {string} */ m, code = 'EPUB_INVALID') => Object.assign(new Error(m), { code });

// ---------- reading the archive safely ----------

/**
 * Unpacks one entry, counting bytes as they come; stops past `max`. @param {any} entry JSZip entry @param {number} max
 * @returns {Promise<Uint8Array>}
 */
function unpack(entry, max) {
  return new Promise((resolve, reject) => {
    /** @type {Uint8Array[]} */
    const chunks = [];
    let size = 0;
    let done = false;
    const stream = entry.internalStream('uint8array');
    stream.on('data', (/** @type {Uint8Array} */ c) => {
      if (done) return;
      size += c.length;
      if (size > max) { done = true; stream.pause(); reject(err(`“${entry.name}” unpacks to more than ${Math.round(max / 1048576)} MB. This file looks damaged or unsafe, so it was not read.`, 'EPUB_TOO_BIG')); return; }
      chunks.push(c);
    });
    stream.on('error', (/** @type {Error} */ e) => { if (!done) { done = true; reject(err(`“${entry.name}” could not be unpacked (${e.message}).`)); } });
    stream.on('end', () => { if (done) return; done = true; const out = new Uint8Array(size); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } resolve(out); });
    stream.resume();
  });
}

/** Text from bytes: BOM, then the XML declaration, then UTF-8, then Windows-1252. @param {Uint8Array} b */
function decode(b) {
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return new TextDecoder('utf-8').decode(b.subarray(3));
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2));
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2));
  const head = new TextDecoder('latin1').decode(b.subarray(0, 200));
  const declared = /encoding=["']([\w-]+)["']/i.exec(head)?.[1]?.toLowerCase();
  if (declared && declared !== 'utf-8' && declared !== 'utf8') { try { return new TextDecoder(declared).decode(b); } catch { /* unknown label: try UTF-8 */ } }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}

/** Resolves an href against a folder inside the archive; null when it leaves the archive. @param {string} dir @param {string} href */
function inside(dir, href) {
  let h;
  try { h = decodeURIComponent(String(href).split('#')[0] ?? ''); } catch { h = String(href).split('#')[0] ?? ''; }
  if (!h || /^[a-z][a-z0-9+.-]*:/i.test(h) || h.startsWith('/') || h.includes('\\')) return null;
  const joined = path.posix.normalize(dir === '.' || !dir ? h : `${dir}/${h}`);
  return joined.startsWith('../') || joined === '..' || path.posix.isAbsolute(joined) ? null : joined;
}

// ---------- HTML to text ----------

const NAMED = /** @type {Record<string, string>} */ ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', copy: '©', shy: '', thinsp: ' ', ensp: ' ', emsp: ' ', middot: '·', bull: '•', eacute: 'é', egrave: 'è', agrave: 'à', uuml: 'ü', ouml: 'ö', auml: 'ä', szlig: 'ß' });
/** @param {string} s */
function entities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, e) => {
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ''; }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

/** A scene-break marker the next steps (C2) can find. */
const BREAK = '* * *';

/**
 * Plain text with blank lines between paragraphs; `<hr>` and ornament lines become a scene-break marker.
 * @param {string} html @returns {string}
 */
function htmlToText(html) {
  const body = /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? html;
  const t = body
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|head|nav|svg|math)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<hr\b[^>]*>/gi, `\n\n${BREAK}\n\n`)
    .replace(/<br\b[^>]*>/gi, '\n')
    .replace(/<\/?(p|div|h[1-6]|li|blockquote|section|article|tr|table|pre|figure|figcaption|dt|dd)\b[^>]*>/gi, '\n\n')
    .replace(/<[^>]*>/g, '');
  return entities(t)
    .replace(/\r\n?/g, '\n').replace(/[\u00a0\t ]+/g, ' ')
    .split(/\n\s*\n/).map(p => p.replace(/\s*\n\s*/g, '\n').trim()).filter(Boolean)
    .map(p => (/^[\s*#~•·◆◇⁂§=_-]{3,}$/.test(p) || /^[*⁂~#]$/.test(p) ? BREAK : p))
    .filter((p, i, a) => !(p === BREAK && (i === 0 || a[i - 1] === BREAK)))
    .join('\n\n');
}

/** The first heading or the <title>. @param {string} html */
function titleOf(html) {
  const h = /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(html)?.[1] ?? /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '';
  return entities(h.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 200);
}

// ---------- front and back matter ----------

const MATTER_TYPES = /\b(cover|titlepage|title-page|toc|copyright-page|copyright|dedication|acknowledg(e)?ments?|colophon|frontmatter|backmatter|afterword|imprint|other\.backmatter|other\.frontmatter|loi|lot|index|bibliography|appendix|preface|foreword)\b/i;
const MATTER_TITLES = /^(table of )?contents$|^toc$|^copyright|^dedication$|^acknowledg|^about the (author|publisher)|^afterword|^author['’]?s? ?notes?$|^a\/n\b|^also by\b|^other (books|works) by|^title page$|^cover$|^colophon$|^newsletter|^support (me|the author)|^patreon|^join (my|our|the) (discord|patreon|newsletter)|^thank you for reading|^glossary$|^character list$|^bonus|^preview\b|^sneak peek/i;
/** Lines inside a chapter that are the author talking to readers, not the story. */
const AUTHOR_LINE = /^(a\/n\b|author['’]?s? note\b|t\/n\b|translator['’]?s? note\b)|\bpatreon\b|\bko-?fi\b|\bdiscord\.gg\b|\bjoin (my|our|the) discord\b|\bsupport (me|the author|my work)\b|\bplease (rate|review|leave a review)\b|\bleave a review\b|\badvance chapters\b/i;

/**
 * Why a document is front or back matter, or '' when it is story. @param {{ href: string, html: string, text: string, title: string, guide: Map<string, string>, linear: boolean }} d
 */
function matter({ href, html, text, title, guide, linear }) {
  if (!linear) return 'outside the reading order (linear="no")';
  const g = guide.get(href);
  if (g && MATTER_TYPES.test(g)) return `marked as ${g} in the book`;
  const epubType = [...html.matchAll(/epub:type\s*=\s*["']([^"']+)["']/gi)].map(m => m[1] ?? '').join(' ');
  if (MATTER_TYPES.test(epubType) && !/\b(chapter|bodymatter|part)\b/i.test(epubType)) return `marked as ${epubType.trim()} in the book`;
  if (title && MATTER_TITLES.test(title)) return `titled “${title}”`;
  if (/(^|[/_-])(cover|title(page)?|toc|nav|copyright|dedication|acknowledg\w*|about|afterword|colophon)\.x?html?$/i.test(href)) return `named ${path.posix.basename(href)}`;
  const paras = text.split('\n\n').filter(p => p !== BREAK);
  const links = (html.match(/<a\b[^>]*href/gi) || []).length;
  if (paras.length >= 3 && links >= paras.length * 0.6) return 'a list of links (a contents page)';
  if (paras.length && paras.filter(p => AUTHOR_LINE.test(p)).length / paras.length > 0.5) return 'mostly the author talking to readers';
  if (!paras.length) return 'no text';
  return '';
}

// ---------- the book ----------

/**
 * Reads one EPUB. Throws a plain-English error (code EPUB_*) for a file it will not read.
 * @param {Buffer | Uint8Array} bytes @param {{ name?: string, limits?: Partial<Record<keyof typeof LIMITS, number>> }} [o]
 * @returns {Promise<{ title: string, author: string, language: string, sha256: string, chapters: { index: number, href: string, title: string, text: string, words: number }[], dropped: { href: string, title: string, reason: string }[], removedLines: number, words: number, warnings: string[] }>}
 */
async function readEpub(bytes, o = {}) {
  const L = { ...LIMITS, ...(o.limits || {}) };
  const name = o.name || 'This book';
  if (bytes.length > L.fileBytes) throw err(`${name} is larger than ${Math.round(L.fileBytes / 1048576)} MB.`, 'EPUB_TOO_BIG');
  let zip;
  try { zip = await JSZip.loadAsync(bytes, { checkCRC32: false }); } catch { throw err(`${name} is not a readable EPUB (not a zip archive, or a damaged one).`); }
  const entries = Object.values(zip.files).filter(f => !f.dir);
  if (entries.length > L.entries) throw err(`${name} has more than ${L.entries} files inside. It was not read.`, 'EPUB_TOO_BIG');
  let total = 0;
  /** @type {Map<string, string>} */
  const cache = new Map();
  const read = async (/** @type {string} */ p) => {
    if (cache.has(p)) return /** @type {string} */ (cache.get(p));
    const e = zip.file(p);
    if (!e) return null;
    const b = await unpack(e, Math.min(L.entryBytes, L.totalBytes - total));
    total += b.length;
    const t = decode(b);
    cache.set(p, t);
    return t;
  };

  const container = await read('META-INF/container.xml');
  const opfPath = container ? inside('.', /full-path\s*=\s*["']([^"']+)["']/i.exec(container)?.[1] ?? '') : null;
  const opf = opfPath ? await read(opfPath) : null;
  const warnings = [];
  /** @type {string[]} */
  let order = [];
  /** @type {Set<string>} */
  const nonLinear = new Set();
  /** @type {Map<string, string>} */
  const guide = new Map();
  let meta = { title: '', author: '', language: '' };
  if (opf && opfPath) {
    const dir = path.posix.dirname(opfPath);
    const attr = (/** @type {string} */ tag, /** @type {string} */ a) => new RegExp(`\\b${a}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag)?.[1];
    /** @type {Map<string, string>} */
    const items = new Map();
    for (const m of opf.matchAll(/<(?:opf:)?item\b[^>]*>/gi)) {
      const id = attr(m[0], 'id'), href = attr(m[0], 'href');
      const at = id && href ? inside(dir, href) : null;
      if (id && at) items.set(id, at);
    }
    for (const m of opf.matchAll(/<(?:opf:)?itemref\b[^>]*>/gi)) {
      const at = items.get(attr(m[0], 'idref') ?? '');
      if (!at) continue;
      order.push(at);
      if (/^no$/i.test(attr(m[0], 'linear') ?? '')) nonLinear.add(at);
    }
    for (const m of opf.matchAll(/<(?:opf:)?reference\b[^>]*>/gi)) { const at = inside(dir, attr(m[0], 'href') ?? ''); const t = attr(m[0], 'type'); if (at && t) guide.set(at, t); }
    const dc = (/** @type {string} */ tag) => entities((new RegExp(`<dc:${tag}\\b[^>]*>([\\s\\S]*?)<\\/dc:${tag}>`, 'i').exec(opf)?.[1] ?? '').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
    meta = { title: dc('title'), author: dc('creator'), language: dc('language') };
  } else warnings.push('The book has no readable package file; chapters were taken in file-name order.');
  if (!order.length) order = entries.map(e => e.name).filter(n => /\.x?html?$/i.test(n)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  order = [...new Set(order)].slice(0, L.chapters);

  const chapters = [];
  const dropped = [];
  let removedLines = 0;
  for (const href of order) {
    if (!/\.x?html?$/i.test(href)) continue;
    const html = await read(href);
    if (html == null) { warnings.push(`A chapter listed in the book is missing: ${href}.`); continue; }
    const title = titleOf(html);
    const raw = htmlToText(html);
    const why = matter({ href, html, text: raw, title, guide, linear: !nonLinear.has(href) });
    if (why) { dropped.push({ href, title, reason: why }); continue; }
    const kept = raw.split('\n\n').filter(p => { const bad = AUTHOR_LINE.test(p) && p.length < 600; if (bad) removedLines++; return !bad; });
    // the heading is the chapter's title, not its first paragraph
    if (title && kept[0] && kept[0].replace(/\s+/g, ' ') === title) kept.shift();
    while (kept[0] === BREAK) kept.shift();
    while (kept.at(-1) === BREAK) kept.pop();
    const text = kept.join('\n\n');
    const words = (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
    if (!words) { dropped.push({ href, title, reason: 'no story text left' }); continue; }
    chapters.push({ index: chapters.length + 1, href, title: title || `Chapter ${chapters.length + 1}`, text, words });
  }
  if (!chapters.length) throw err(`${name} has no chapters with story text that Inkwright could read.`, 'EPUB_EMPTY');
  return {
    ...meta, title: meta.title || o.name?.replace(/\.epub$/i, '') || 'Untitled book',
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    chapters, dropped, removedLines, words: chapters.reduce((n, c) => n + c.words, 0), warnings,
  };
}

/** "Doe, Jane" and "jane doe." are the same author. @param {string} a */
function sameAuthorKey(a) {
  const s = String(a || '').normalize('NFKC').toLowerCase().replace(/\(.*?\)/g, '').trim();
  const parts = s.includes(',') ? s.split(',').map(x => x.trim()).reverse().join(' ') : s;
  return parts.replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Several books → one corpus. Warns (does not refuse) when the books name different authors or none, and drops a
 * book given twice. @template {{ sha256: string, author: string, words: number, chapters: unknown[] }} B @param {B[]} books
 */
function corpus(books) {
  const seen = new Set();
  const unique = books.filter(b => (seen.has(b.sha256) ? false : (seen.add(b.sha256), true)));
  const warnings = [];
  if (unique.length < books.length) warnings.push('The same book was added twice; it counts once.');
  const authors = [...new Set(unique.map(b => sameAuthorKey(b.author)).filter(Boolean))];
  if (authors.length > 1) warnings.push(`These books name different authors (${[...new Set(unique.map(b => b.author))].join('; ')}). A voice learned from several authors blends them.`);
  if (unique.some(b => !b.author)) warnings.push('At least one book does not name its author, so Inkwright cannot check that all books are by the same author.');
  return { books: unique, words: unique.reduce((n, b) => n + b.words, 0), chapters: unique.reduce((n, b) => n + b.chapters.length, 0), warnings };
}

module.exports = { LIMITS, BREAK, readEpub, corpus, htmlToText, decode, inside, sameAuthorKey, entities };
