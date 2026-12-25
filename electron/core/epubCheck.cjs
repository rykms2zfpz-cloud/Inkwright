// Our own basic check of a finished e-book (ADR 157). It opens the file that was saved, not the novel, so it also sees what went
// wrong on the way. It only reports; the export is done by then. The official check is EPUBCheck, which needs Java.
const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');
const { inside, entities } = require('../voice/epub.cjs');

/** @typedef {{ severity: 'mistake' | 'hint', text: string, where: string, chapter?: string }} Finding `where`: the page of the book, '' for the book as a whole */
/** @typedef {{ tag: string, attrs: Record<string, string>, up: Node | null, text: string }} Node */

const NAME = '[\\p{L}_:][\\p{L}\\p{N}_:.\\-]*';
const PIECE = new RegExp([
  '<!--[\\s\\S]*?-->', '<!\\[CDATA\\[(?<cdata>[\\s\\S]*?)\\]\\]>', '<\\?[\\s\\S]*?\\?>', '<!DOCTYPE[^>]*>', `</(?<close>${NAME})\\s*>`,
  `<(?<open>${NAME})(?<attrs>(?:\\s+${NAME}\\s*=\\s*(?:"[^"<]*"|'[^'<]*'))*)\\s*(?<alone>/?)>`, '(?<text>[^<]+)',
].join('|'), 'uy');
const ATTR = new RegExp(`(${NAME})\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'gu');
const LONE_AND = /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);)/i;

/** Reads XML as strictly as an e-reader does. `problem` is the first thing that is wrong, '' when all is well. @param {string} xml */
function read(xml) {
  const nodes = /** @type {Node[]} */ ([]), s = xml.replace(/^\ufeff/, '');
  let at = 0, open = /** @type {Node | null} */ (null);
  const bad = (/** @type {string} */ why) => ({ nodes, problem: `${why} (line ${s.slice(0, at).split('\n').length})` });
  while (at < s.length) {
    PIECE.lastIndex = at;
    const m = PIECE.exec(s), g = m?.groups;
    if (!m || !g) return bad('a tag is damaged');
    if (LONE_AND.test((g.text ?? '') + (g.attrs ?? ''))) return bad('an “&” is not written as “&amp;”');
    if (/[^\P{Cc}\t\n\r]|[\ufffe\uffff]/u.test(m[0])) return bad('there is a sign that e-books can’t hold');
    if (g.open) {
      if (!open && nodes.length) return bad('there is something after the end');
      const node = /** @type {Node} */ ({ tag: g.open, attrs: {}, up: open, text: '' });
      for (const [, name = '', a, b] of (g.attrs ?? '').matchAll(ATTR)) {
        if (Object.hasOwn(node.attrs, name)) return bad(`“${name}” stands twice in one tag`);
        node.attrs[name] = entities(a ?? b ?? '');
      }
      nodes.push(node);
      if (!g.alone) open = node;
    } else if (g.close) {
      if (open?.tag !== g.close) return bad(open ? `<${open.tag}> is not closed before </${g.close}>` : `</${g.close}> was never opened`);
      open = open.up;
    } else if (open) open.text += g.cdata ?? entities(g.text ?? '');
    else if (g.text?.trim()) return bad('there is text outside the page');
    at = PIECE.lastIndex;
  }
  return open ? bad(`<${open.tag}> is not closed`) : { nodes, problem: nodes.length ? '' : 'it is empty' };
}

/** @param {Node} n @param {(n: Node) => boolean} is */
const within = (n, is) => { for (let x = /** @type {Node | null} */ (n); x; x = x.up) if (is(x)) return true; return false; };
const has = (/** @type {string | undefined} */ list, /** @type {string} */ word) => (list ?? '').split(/\s+/).includes(word);
/** The text in `top`, tags left out. @param {Node[]} nodes @param {Node} top */
const textIn = (nodes, top) => nodes.filter(n => within(n, x => x === top)).map(n => n.text).join(' ').replace(/\s+/g, ' ').trim();
const goodAddress = (/** @type {string} */ href) => { try { return !!new URL(href); } catch { return false; } };

const decoded = (/** @type {string} */ s) => { try { return decodeURIComponent(s); } catch { return s; } };

/** `mimetype` must be the first entry, not packed, so a device knows the file by its first bytes. @param {Buffer} b */
const marked = b => b.length > 58 && b.readUInt32LE(0) === 0x04034b50 && b.readUInt16LE(8) === 0 && b.readUInt16LE(28) === 0 && b.toString('latin1', 30, 58) === 'mimetypeapplication/epub+zip';

/**
 * @param {Buffer} bytes the e-book as it was saved
 * @param {Record<string, string>} [chapters] which chapter of the novel a file in the book was made from
 * @returns {Promise<Finding[]>}
 */
async function checkEpub(bytes, chapters = {}) {
  const found = /** @type {Finding[]} */ ([]);
  const say = (/** @type {Finding['severity']} */ severity, /** @type {string} */ text, where = '', file = '') => { found.push({ severity, text, where, ...(chapters[file] ? { chapter: chapters[file] } : {}) }); };
  /** @type {import('jszip')} */
  let zip;
  try { zip = await JSZip.loadAsync(bytes); } catch { say('mistake', 'The file is damaged and can’t be opened. Export it again.'); return found; }
  const files = new Set(Object.values(zip.files).filter(f => !f.dir).map(f => f.name));
  const xml = async (/** @type {string} */ name) => read(await zip.file(name)?.async('string') ?? '');
  if (!marked(bytes)) say('mistake', 'The file doesn’t begin with the mark that says it is an e-book. Some shops and readers will refuse it.');

  // the way in: container.xml names the package file, which lists everything else
  const opf = (files.has('META-INF/container.xml') ? (await xml('META-INF/container.xml')).nodes : []).find(n => n.tag === 'rootfile')?.attrs['full-path'] ?? '';
  if (!files.has(opf)) { say('mistake', 'The list of contents of the file (the package file) is missing, so no reader can open the book.'); return found; }
  const pack = await xml(opf);
  if (pack.problem) { say('mistake', `The list of contents of the file can’t be read: ${pack.problem}.`); return found; }
  const dir = path.posix.dirname(opf), all = (/** @type {string} */ tag) => pack.nodes.filter(n => n.tag === tag);

  /** @param {Node[]} nodes @param {string} [where] @param {string} [file] @returns {Set<string>} */
  const ids = (nodes, where, file) => {
    const seen = /** @type {Set<string>} */ (new Set());
    for (const { attrs: { id } } of nodes) {
      if (id === undefined) continue;
      if (seen.has(id)) say('mistake', `The id “${id}” is used twice.`, where, file);
      else if (!/^[\p{L}_][\p{L}\p{N}_.-]*$/u.test(id)) say('mistake', `The id “${id}” is not allowed. An id begins with a letter and has no spaces.`, where, file);
      seen.add(id);
    }
    return seen;
  };
  ids(pack.nodes);

  const meta = (/** @type {string} */ tag) => all(tag).map(n => n.text.trim()).find(Boolean) ?? '';
  if (!meta('dc:title')) say('mistake', 'The book has no title. Fill it in under Details.');
  if (!meta('dc:identifier') || !all('dc:identifier').some(n => n.attrs.id && n.attrs.id === all('package')[0]?.attrs['unique-identifier'])) say('mistake', 'The book has no identifier of its own.');
  const lang = meta('dc:language');
  let known = !!lang;
  try { Intl.getCanonicalLocales(lang); } catch { known = false; }
  if (!known) say('mistake', lang ? `“${lang}” is not a language code. Use one like “en” or “de” under Details.` : 'The book doesn’t say its language. Fill in the language code under Details.');

  const items = all('item').map(({ attrs }) => ({ id: attrs.id ?? '', file: inside(dir, attrs.href ?? '') ?? '', name: attrs.href ?? '', type: attrs['media-type'], nav: has(attrs.properties, 'nav') }));
  for (const i of items) if (!files.has(i.file)) say('mistake', `The file “${i.name}” is listed but missing.`);
  const listed = new Set(items.map(i => i.file));
  for (const f of files) if (f !== 'mimetype' && f !== opf && !f.startsWith('META-INF/') && !listed.has(f)) say('hint', `The file “${f}” is in the book but not in its list, so readers don’t see it.`);
  const order = all('itemref').map(n => n.attrs.idref ?? '');
  if (!order.length) say('mistake', 'The book has no pages.');
  for (const id of order) if (!items.some(i => i.id === id)) say('mistake', `The reading order names a page that isn’t there (“${id}”).`);

  // the pages
  const pages = /** @type {Map<string, { nodes: Node[], where: string, ids: Set<string>, nav: boolean }>} */ (new Map());
  for (const i of items.filter(x => x.type === 'application/xhtml+xml' && files.has(x.file))) {
    const p = await xml(i.file), where = p.nodes.find(n => n.tag === 'title')?.text.trim() || i.name;
    if (p.problem) say('mistake', `This page can’t be read by an e-reader: ${p.problem}.`, where, i.file);
    // A page that broke off is told once. What was read of it still counts as a place to go to.
    pages.set(i.file, { nodes: p.nodes, where, ids: p.problem ? new Set(p.nodes.map(n => n.attrs.id ?? '')) : ids(p.nodes, where, i.file), nav: i.nav });
  }
  for (const [file, { nodes, where, nav }] of pages) {
    for (const n of nodes) {
      const href = n.attrs.href ?? '', src = n.attrs.src ?? '';
      if (n.tag === 'img') {
        if (!files.has(inside(path.posix.dirname(file), src) ?? '')) say('mistake', `The picture “${src}” is missing.`, where, file);
        if (n.attrs.alt === undefined) say('mistake', `The picture “${src}” has no description for readers who can’t see it.`, where, file);
      }
      if (n.tag !== 'a' || n.attrs.href === undefined) continue;
      const shown = textIn(nodes, n) || href;
      if (/^[a-z][a-z\d+.-]*:/i.test(href)) { if (!goodAddress(href)) say('mistake', `The link “${shown}” has an address that can’t work.`, where, file); continue; }
      const to = href.startsWith('#') ? file : inside(path.posix.dirname(file), href) ?? '', spot = decoded(href.split('#')[1] ?? '');
      if (!files.has(to) || (spot && pages.has(to) && !pages.get(to)?.ids.has(spot))) say('mistake', nav ? `“${shown}” in the table of contents leads nowhere.` : `The link “${shown}” leads nowhere.`, where, file);
    }
    const body = nodes.find(n => n.tag === 'body');
    if (chapters[file] && body && !nodes.some(n => n.tag === 'img') && !nodes.some(n => n.text.trim() && within(n, x => x === body) && !within(n, x => x.tag === 'h1' || has(x.attrs.class, 'scene-break')))) say('mistake', 'This chapter has a title but no text.', where, file);
  }
  const toc = [...pages.values()].find(p => p.nav)?.nodes ?? [];
  if (!toc.some(n => n.tag === 'a' && within(n, x => x.tag === 'nav' && has(x.attrs['epub:type'], 'toc')))) say('mistake', 'The book has no table of contents.');
  return found;
}

/** Checks a saved e-book. Never fails: the export is done, and a check that breaks must not look like a broken export. @param {string} file @param {Record<string, string>} [chapters] @returns {Promise<Finding[]>} */
async function checkFile(file, chapters) {
  try { return await checkEpub(fs.readFileSync(file), chapters); } catch { return [{ severity: 'hint', where: '', text: 'The check could not finish, so it can’t say anything about this file. The e-book itself was saved.' }]; }
}

module.exports = { checkEpub, checkFile };
