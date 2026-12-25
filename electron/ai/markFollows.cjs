// The explicit mark follows the text (ADR 167). Marks are kept by file name, so a chapter that came back from "Deleted"
// or was renamed outside Inkwright had none: no lock, and no age check at export. A chapter without a mark that is at
// least half the text of a marked one gets the same mark. This only ever adds marks; the old name keeps its own.
const MD = require('../core/md.cjs');

const N = 8;
/** Fewer words than this say little: many new chapters hold the same line. Then only a renamed file with the same words counts. */
const SHORT = 50;
const SHARE = 0.5;

/** @typedef {{ words: number, whole: string, prints: Uint32Array }} Look */

/** A text in short: every fourth of its 8-word runs as a number, chosen by the number itself, so that two texts keep the same ones.
 * @param {string} text @param {(t: string) => string[]} words @returns {Look} */
function look(text, words) {
  const all = words(text), body = words(text.replace(MD.FRONT, '').replace(/^\s*#[^\r\n]*/, ''));
  /** @type {Set<number>} */
  const prints = new Set();
  for (let i = 0; i + N <= body.length; i++) {
    let h = 0x811c9dc5;
    for (let j = i; j < i + N; j++) {
      const w = /** @type {string} */ (body[j]);
      for (let k = 0; k < w.length; k++) h = Math.imul(h ^ w.charCodeAt(k), 0x01000193);
      h = Math.imul(h ^ 32, 0x01000193);
    }
    h = (h ^ (h >>> 15)) >>> 0;
    if (h % 4 === 0) prints.add(h);
  }
  return { words: body.length, whole: body.length < SHORT ? all.join(' ') : '', prints: Uint32Array.from(prints) };
}

/** What a marked file says, by the hash of its version: the same for every call. @type {WeakMap<object, Map<string, Look & { set: Set<number> }>>} */
const looks = new WeakMap();

/** The marked files with their last text; a file that is gone is known from History. @param {any} novel @param {Record<string, string>} files @param {(t: string) => string[]} words */
function marked(novel, files, words) {
  const have = looks.get(novel) || new Map(), used = new Map();
  /** @type {Map<string, any>} */
  const last = new Map();
  const read = () => { last.clear(); for (const v of novel.versions()) if (files[v.path]) last.set(v.path, v); };
  read();
  // Marked, but never saved here: without a version nobody would know the text once the file has another name.
  let more = false;
  for (const p of Object.keys(files)) if (!last.has(p) && novel.exists(p)) try { more = novel.adoptExternal(p) || more; } catch { /* not readable now: the next look tries again */ }
  if (more) read();
  const out = [];
  for (const [p, level] of Object.entries(files)) {
    const v = last.get(p);
    if (level === 'none' || !v) continue;
    let mine = have.get(v.hash);
    if (!mine) {
      const text = novel.versionText(v);
      if (text == null) continue;
      const l = look(text, words);
      mine = { ...l, set: new Set(l.prints) };
    }
    used.set(v.hash, mine);
    out.push({ ...mine, level, here: novel.exists(p) });
  }
  looks.set(novel, used);
  return out;
}

/**
 * The marks that chapters without one take over from a marked text: path -> level. `files` holds what is marked now; a
 * chapter with an entry of its own is left alone, and 'none' is one: the author took the mark off.
 * @param {any} novel @param {Record<string, string>} files @param {(t: string) => string[]} words @returns {Record<string, string>}
 */
function follow(novel, files, words) {
  /** @type {Record<string, string>} */
  const found = {};
  if (!Object.values(files).some(l => l !== 'none') || typeof novel.chapterPaths !== 'function') return found;
  const sources = marked(novel, files, words);
  if (!sources.length) return found;
  const any = new Set(sources.flatMap(s => [...s.set]));
  for (const p of novel.chapterPaths()) {
    if (files[p]) continue;
    /** @type {Look} */
    let mine;
    try { mine = novel.once(p, 'mark', '', (/** @type {string} */ t) => look(t, words)); } catch { continue; /* not readable: nothing of it can be sent or exported either */ }
    const short = mine.words < SHORT;
    const near = short ? [] : [...mine.prints].filter(h => any.has(h));
    for (const s of sources) {
      const same = short || s.words < SHORT ? !s.here && !!mine.whole && mine.whole === s.whole
        : near.length > 0 && near.reduce((n, h) => n + (s.set.has(h) ? 1 : 0), 0) >= SHARE * Math.min(s.set.size, mine.prints.length);
      if (same && found[p] !== 'sexual') found[p] = s.level;
    }
  }
  return found;
}

module.exports = { follow };
