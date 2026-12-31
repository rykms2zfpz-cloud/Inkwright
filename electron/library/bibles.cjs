// The author's own story bibles of books they own (ADR 172): story-bible.json files, read from a folder the author picks
// and copied to <userData>/library/bibles. Only shown to the author: no prompt, novel or export reads them.
const fs = require('fs');
const path = require('path');
const { z } = require('zod');
const { sha, storeJSON, readJSON } = require('../storage/atomic.cjs');

const FILE = 'story-bible.json', MAX_BYTES = 8 * 1024 * 1024, HITS = 60;
const Line = z.string().trim().min(1).max(2000);
const Bible = z.strictObject({
  title: Line, author: z.string().max(300).default(''), series: Line, by: z.string().max(100).default(''), note: z.array(Line).max(50).default([]),
  entries: z.array(z.strictObject({ section: Line, subject: Line, fact: Line, book: z.number().int().min(1), chapter: z.number().int().min(0), quote: z.string().max(2000).default('') })).min(1).max(20000),
});
/** @typedef {z.infer<typeof Bible>} BibleFile */

const dirOf = (/** @type {string} */ userData) => path.join(userData, 'library', 'bibles');
const idOf = (/** @type {string} */ series) => sha(series).slice(0, 16);
/** @param {string} userData @param {string} id */
function fileOf(userData, id) {
  if (!/^[0-9a-f]{16}$/.test(String(id))) throw new Error('This story bible is not on the shelf.');
  return path.join(dirOf(userData), `${id}.json`);
}
const good = (/** @type {unknown} */ v) => Bible.safeParse(v).success;

/** The bibles in a folder: the folder itself and the folders right in it, but none that start with "_" or ".". @param {string} root */
function scan(root) {
  const dirs = fs.readdirSync(root, { withFileTypes: true }).filter(e => e.isDirectory() && !/^[_.]/.test(e.name)).map(e => path.join(root, e.name));
  return [root, ...dirs].map(d => path.join(d, FILE)).filter(f => fs.existsSync(f));
}

/** Copies the bibles in; one that is there already is replaced by the newer file. A bad file never stops the others. @param {string} userData @param {string} root */
function importFolder(userData, root) {
  const r = { added: 0, updated: 0, failed: /** @type {{ name: string, error: string }[]} */ ([]) };
  for (const f of scan(root)) {
    const name = path.basename(path.dirname(f));
    try {
      if (fs.statSync(f).size > MAX_BYTES) throw new Error('the file is too large');
      const got = Bible.safeParse(JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')));
      if (!got.success) { const i = got.error.issues[0]; throw new Error(`${i?.path.join(' › ') || 'the file'}: ${i?.message}`); }
      const to = fileOf(userData, idOf(got.data.series)), known = fs.existsSync(to);
      storeJSON(to, got.data);
      r[known ? 'updated' : 'added']++;
    } catch (e) { r.failed.push({ name, error: e instanceof SyntaxError ? 'the file is not readable JSON' : e instanceof Error ? e.message : String(e) }); }
  }
  return r;
}

/** @param {string} userData @returns {(BibleFile & { id: string })[]} */
function all(userData) {
  const dir = dirOf(userData);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => /^[0-9a-f]{16}\.json$/.test(f))
    .map(f => { const b = readJSON(path.join(dir, f), /** @type {BibleFile | null} */ (null), { check: good }); return b && { ...b, id: f.slice(0, 16) }; })
    .filter(b => !!b).sort((a, b) => a.title.localeCompare(b.title));
}

/** What the shelf shows. @param {string} userData */
const list = userData => all(userData).map(b => ({ id: b.id, title: b.title, author: b.author, entries: b.entries.length }));

/** @param {string} userData @param {string} id */
function read(userData, id) {
  const b = readJSON(fileOf(userData, id), /** @type {BibleFile | null} */ (null), { check: good });
  if (!b) throw new Error('This story bible is not on the shelf.');
  return { ...b, id };
}

/** Entries that have every word, over all bibles, taken in turns so that one book cannot fill the list. @param {string} userData @param {string} text */
function search(userData, text) {
  const words = [...new Set(String(text ?? '').slice(0, 300).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])].slice(0, 12);
  if (!words.length) return { hits: [], more: false };
  const books = all(userData).map(b => b.entries.filter(e => { const t = `${e.section} ${e.subject} ${e.fact}`.toLowerCase(); return words.every(w => t.includes(w)); }).map(e => ({ ...e, id: b.id, title: b.title }))).filter(l => l.length);
  const hits = [];
  for (let i = 0; books.some(l => i < l.length); i++) for (const l of books) { const e = l[i]; if (e) hits.push(e); }
  return { hits: hits.slice(0, HITS), more: hits.length > HITS };
}

/** Takes the copy off the shelf; the author's own file stays. @param {string} userData @param {string} id */
function remove(userData, id) { fs.rmSync(fileOf(userData, id), { force: true }); return true; }

module.exports = { Bible, scan, importFolder, list, read, search, remove, FILE };
