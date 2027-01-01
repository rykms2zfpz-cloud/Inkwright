// Search by meaning (Ctrl+K, ADR 146): a small local model turns every passage of the novel into a list of numbers;
// passages about the same thing get similar numbers. Kept per novel in Inkwright's data folder: the numbers and a
// fingerprint of each passage, never its text. Everything here can be thrown away and made again.
const fs = require('fs');
const path = require('path');
const { sha, atomicWrite } = require('../storage/atomic.cjs');
const { pattern } = require('./find.cjs');

const WORDS = 120;      // a passage is closed when it has this many words
const LONGEST = 220;    // a longer paragraph is cut between two sentences
const INLINE = 16;      // so many new passages are read while searching; more need `learn`
const BATCH = 32;

/** @param {string} s */
const count = s => (s.match(/\S+/g) || []).length;
/** @param {string} s */
const plain = s => s.replace(/[*_~`\\]/g, '').replace(/\s+/g, ' ').trim();

/** Paragraphs, a few short ones together, with their place in the file. No headings, no scene breaks. @param {string} text */
function passages(text) {
  /** @type {{ at: number, text: string }[]} */
  const out = [];
  /** @type {{ from: number, to: number, n: number } | null} */
  let open = null;
  const close = () => { if (open) out.push({ at: open.from, text: text.slice(open.from, open.to) }); open = null; };
  for (const m of text.matchAll(/[^\n]+(?:\n(?![ \t]*\n)[^\n]+)*/g)) {
    const at = m.index + (m[0].length - m[0].trimStart().length), p = m[0].trim(), n = count(p);
    if (!/[\p{L}\p{N}]/u.test(p) || /^#{1,6}\s/.test(p)) { close(); continue; }
    if (n > LONGEST) {
      close();
      let from = 0, words = 0;
      for (const s of p.matchAll(/.+?(?:[.!?…]["'”’)*_]*(?=\s)|$)\s*/gsu)) {
        words += count(s[0]);
        if (words >= WORDS) { const to = s.index + s[0].length; out.push({ at: at + from, text: p.slice(from, to).trimEnd() }); from = to; words = 0; }
      }
      if (p.slice(from).trim()) out.push({ at: at + from, text: p.slice(from) });
      continue;
    }
    if (open && open.n + n > LONGEST) close();
    open = open ? { from: open.from, to: at + p.length, n: open.n + n } : { from: at, to: at + p.length, n };
    if (open.n >= WORDS) close();
  }
  close();
  return out;
}

/** @param {{ root: string }} novel @param {string} dir */
const fileOf = (novel, dir) => path.join(dir, `${sha(path.resolve(novel.root).toLowerCase()).slice(0, 24)}.bin`);

/** The numbers follow a novel whose folder got another name. @param {string} dir @param {string} from @param {string} to */
function move(dir, from, to) {
  const was = fileOf({ root: from }, dir), now = fileOf({ root: to }, dir);
  if (was !== now && fs.existsSync(was)) fs.renameSync(was, now);
}
const KEEP_DAYS = 30;   // a novel in the Recycle Bin, or on a disk that is not plugged in, may come back
/** Removes the numbers of novels whose folder has been gone for a month. Files that don't say whose they are stay. @param {string} dir */
function tidy(dir, now = Date.now()) {
  let gone = 0;
  /** @type {string[]} */
  let files;
  try { files = fs.readdirSync(dir).filter(f => f.endsWith('.bin')); } catch { return 0; }
  for (const f of files) {
    const file = path.join(dir, f);
    try {
      if (now - fs.statSync(file).mtimeMs < KEEP_DAYS * 86400000) continue;
      const raw = fs.readFileSync(file), { root } = JSON.parse(raw.subarray(0, raw.indexOf(10)).toString('utf8'));
      if (typeof root !== 'string' || fs.existsSync(root) || !fs.existsSync(path.dirname(root)) || fileOf({ root }, dir) !== file) continue;   // the last: it was renamed
      fs.unlinkSync(file); gone++;
    } catch { /* damaged or in use: it stays */ }
  }
  return gone;
}

/** The numbers kept for this novel; empty when there are none, they are damaged, or another model made them. @param {any} novel @param {{ dir: string, model: string }} o */
function known(novel, { dir, model }) {
  const none = { count: 0, dims: 0, rows: /** @type {Map<string, Int8Array>} */ (new Map()) };
  try {
    const raw = fs.readFileSync(fileOf(novel, dir)), nl = raw.indexOf(10), head = JSON.parse(raw.subarray(0, nl).toString('utf8'));
    if (head.v !== 1 || head.model !== model || raw.length !== nl + 1 + head.keys.length * head.dims) return none;
    const all = new Int8Array(raw.buffer, raw.byteOffset + nl + 1, head.keys.length * head.dims);
    return { count: head.keys.length, dims: head.dims, rows: new Map(head.keys.map((/** @type {string} */ k, /** @type {number} */ i) => [k, all.subarray(i * head.dims, (i + 1) * head.dims)])) };
  } catch { return none; }
}

/** @param {any} novel @param {{ dir: string, model: string }} o @param {Map<string, Int8Array>} rows */
function keep(novel, { dir, model }, rows) {
  const dims = rows.values().next().value?.length || 0;
  fs.mkdirSync(dir, { recursive: true });
  atomicWrite(fileOf(novel, dir), Buffer.concat([Buffer.from(`${JSON.stringify({ v: 1, root: path.resolve(novel.root), model, dims, keys: [...rows.keys()] })}\n`), ...[...rows.values()].map(r => Buffer.from(r.buffer, r.byteOffset, r.length))]));
}

/** One byte per number is enough to compare them, and a quarter of the space. @param {number[]} v */
function small(v) {
  const top = v.reduce((a, x) => Math.max(a, Math.abs(x)), 0) || 1;
  return Int8Array.from(v, x => Math.round((x / top) * 127));
}

/** Every passage of the chapters and notes, with its fingerprint. @param {any} novel */
async function read(novel) {
  const out = [];
  for (const [i, f] of [...novel.chapters(), ...novel.references()].entries()) {
    if (i % 20 === 0) await new Promise(r => setImmediate(r));   // the window stays quick
    const text = novel.read(f.path), title = text.match(/^#\s+(.+)$/m)?.[1]?.trim() || f.name;
    for (const p of passages(text)) { const words = plain(p.text); out.push({ path: f.path, title, at: p.at, words, key: sha(words).slice(0, 20) }); }
  }
  return out;
}

/**
 * @typedef {(texts: string[], kind: 'passage' | 'question') => Promise<number[][]>} Embed
 * @param {Embed} embed @param {string[]} texts @param {'passage' | 'question'} kind @param {number} [dims]
 */
async function numbers(embed, texts, kind, dims) {
  const r = await embed(texts, kind);
  if (!Array.isArray(r) || r.length !== texts.length || r.some(v => !Array.isArray(v) || !v.length || v.length !== (dims || r[0]?.length) || !v.every(Number.isFinite))) throw new Error('The search model gave an answer that does not fit. Try again.');
  return r;
}

/**
 * Reads the passages that are not known yet and forgets those that are gone. Stopping keeps what was read.
 * `go`: asked before each batch, false stops quietly; `most`: with more new passages than this, nothing is read.
 * @typedef {{ dir: string, model: string, embed: Embed, batch?: number, signal?: AbortSignal, onProgress?: (done: number, all: number) => void, go?: () => boolean, most?: number }} Learn
 * @param {any} novel @param {Learn} o @param {Awaited<ReturnType<typeof read>> | null} [list]
 * @returns {Promise<{ read: number, count: number, stopped?: boolean }>}
 */
function learn(novel, o, list = null) {   // one after the other: two at once would each write over what the other read
  waiting++;
  const mine = turn.then(() => { waiting--; return learnNow(novel, o, list); });
  turn = mine.then(() => {}, () => {});
  return mine;
}
let turn = Promise.resolve(), waiting = 0;
/** @param {any} novel @param {Learn} o @returns {Promise<{ read: number, count: number, stopped?: boolean }>} */
async function learnNow(novel, o, list = /** @type {Awaited<ReturnType<typeof read>> | null} */ (null)) {
  const { embed, batch = BATCH, signal, onProgress, go, most = Infinity } = o, all = list || await read(novel), have = known(novel, o);
  const rows = new Map(have.rows), todo = [...new Map(all.filter(p => !rows.has(p.key)).map(p => [p.key, p.words]))];
  let dims = have.dims, saved = Date.now(), done = 0;
  const wanted = new Set(all.map(p => p.key)), stale = [...rows.keys()].filter(k => !wanted.has(k));
  if ((!todo.length && !stale.length) || todo.length > most) return { read: 0, count: rows.size };
  for (const k of stale) rows.delete(k);
  try {
    for (let i = 0; i < todo.length; i += batch) {
      signal?.throwIfAborted();
      if (go && (waiting || !go())) return { read: done, count: rows.size, stopped: true };
      const part = todo.slice(i, i + batch), r = await numbers(embed, part.map(([, words]) => words), 'passage', dims);
      dims = r[0]?.length;
      part.forEach(([k], j) => rows.set(k, small(r[j] || [])));
      done += part.length; onProgress?.(done, todo.length);
      if (Date.now() - saved > 15000) { keep(novel, o, rows); saved = Date.now(); }
    }
  } finally { keep(novel, o, rows); }
  return { read: todo.length, count: rows.size };
}

/** A pattern and a count that lead the editor to this passage, as in `find`. @param {string} text @param {{ at: number, words: string }} p */
function placeOf(text, p) {
  const source = pattern(p.words.split(' ').slice(0, 8).join(' '));
  return { pattern: source, nth: [...text.slice(0, p.at).matchAll(new RegExp(source, 'giu'))].length };
}

/**
 * The passages nearest in meaning, best first. `unread`: passages the model has not read (then the author is asked to let it).
 * @param {any} novel @param {unknown} query @param {{ dir: string, model: string, embed: Embed, limit?: number }} o
 */
async function search(novel, query, o) {
  const q = String(query ?? '').trim(), list = await read(novel);
  let have = known(novel, o), unread = new Set(list.filter(p => !have.rows.has(p.key)).map(p => p.key)).size;
  if (!q || !have.count) return { hits: [], unread, count: have.count };
  if (unread && unread <= INLINE) { await learn(novel, o, list); have = known(novel, o); unread = 0; }
  const [v = []] = await numbers(o.embed, [q], 'question', have.dims);
  const near = (/** @type {Int8Array} */ r) => { let dot = 0, len = 0; for (let i = 0; i < r.length; i++) { const x = /** @type {number} */ (r[i]); dot += x * /** @type {number} */ (v[i]); len += x * x; } return dot / Math.sqrt(len || 1); };
  const best = list.flatMap(p => { const r = have.rows.get(p.key); return r ? [{ p, score: near(r) }] : []; }).sort((a, b) => b.score - a.score).slice(0, o.limit || 12);
  return { hits: best.map(({ p }) => ({ path: p.path, title: p.title, ...placeOf(novel.read(p.path), p), before: '', hit: '', after: p.words.length > 190 ? `${p.words.slice(0, 190)}…` : p.words })), unread, count: have.count };
}

module.exports = { passages, known, learn, search, move, tidy, INLINE };
