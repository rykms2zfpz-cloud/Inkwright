// Find words in the text of the whole novel (Ctrl+K, ADR 133). No index: reading a million words takes about 0.1 s, and
// an index would be one more thing to keep true. Runs on this PC only, so chapters fenced off from Claude are searched too.

const MIN = 3;   // letters before a search starts
const MARKS = '[*_~`]*';
const GAP = `${MARKS}(?:[^\\S\\n]+|[^\\S\\n]*\\n[^\\S\\n]*)${MARKS}`;   // between two words: also one line break, never an empty line
/** Characters a keyboard types in one way and a book prints in several. @type {[RegExp, string][]} */
const SAME = [[/['’‘ʼ]/, "['’‘ʼ]"], [/["“”„]/, '["“”„]'], [/[-‐–—]/, '[-‐–—]']];

/** @param {string} word */
const letters = word => [...word].map(ch => SAME.find(([re]) => re.test(ch))?.[1] || ch.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('');

/** The words as a pattern (flags `giu`), used here and to jump to the place in the editor. @param {unknown} query */
function pattern(query) { return String(query ?? '').trim().split(/\s+/).filter(Boolean).map(letters).join(GAP); }

/** @param {string} s */
const plain = s => s.replace(/[*_~`\\]/g, '').replace(/\s+/g, ' ');

/** The text around a match, from its own line. @param {string} text @param {number} at @param {string} hit */
function around(text, at, hit) {
  const from = text.lastIndexOf('\n', at - 1) + 1, end = text.indexOf('\n', at + hit.length), to = end < 0 ? text.length : end;
  const left = plain(text.slice(from, at).replace(/^\s*(?:#+|[-*+>]|\d+\.)\s+/, '')), right = plain(text.slice(at + hit.length, to));
  return { before: left.length > 50 ? `…${left.slice(-50).replace(/^\S*\s/, '')}` : left, hit: plain(hit), after: right.length > 110 ? `${right.slice(0, 110)}…` : right };
}

/**
 * Every place with these words, in the order of the book, then the notes. Without the exact words: paragraphs that have
 * all of them. `nth` counts the matches of `pattern` in that file, so the editor can go to exactly this one.
 * @param {any} novel @param {unknown} query @param {{ limit?: number, stale?: () => boolean }} [o] `stale`: a newer search has begun
 */
async function find(novel, query, { limit = 60, stale = () => false } = {}) {
  const q = String(query ?? '').trim();
  const none = { hits: /** @type {any[]} */ ([]), total: 0, files: 0, pattern: '', words: false };
  if (q.length < MIN) return none;
  const words = q.split(/\s+/).map(letters);
  const exact = new RegExp(pattern(q), 'giu'), any = new RegExp(words.join('|'), 'giu'), each = words.map(w => new RegExp(w, 'iu'));
  const first = { ...none, pattern: exact.source }, second = { ...none, hits: /** @type {any[]} */ ([]), pattern: any.source, words: true };
  /** @param {typeof none} r @param {string} rel @param {string} text @param {string} title @param {{ at: number, hit: string, nth: number }[]} places */
  const add = (r, rel, text, title, places) => {
    if (!places.length) return;
    r.total += places.length; r.files++;
    for (const p of places.slice(0, limit - r.hits.length)) r.hits.push({ path: rel, title, nth: p.nth, ...around(text, p.at, p.hit) });
  };
  for (const [i, f] of [...novel.chapters(), ...novel.references()].entries()) {
    if (i % 20 === 0) { await new Promise(r => setImmediate(r)); if (stale()) return null; }   // the window stays quick, and typing on ends this search
    const text = novel.read(f.path), title = text.match(/^#\s+(.+)$/m)?.[1]?.trim() || f.name;
    add(first, f.path, text, title, [...text.matchAll(exact)].map((m, nth) => ({ at: m.index, hit: m[0], nth })));
    if (first.total || words.length < 2) continue;
    const all = [...text.matchAll(any)];
    let from = 0;
    const places = [];
    for (const line of text.split('\n')) {
      const to = from + line.length;
      if (each.every(re => re.test(line))) { const nth = all.findIndex(m => m.index >= from && m.index < to); if (nth >= 0) places.push({ at: all[nth].index, hit: all[nth][0], nth }); }
      from = to + 1;
    }
    add(second, f.path, text, title, places);
  }
  return first.total ? first : second.total ? second : none;
}

module.exports = { find, pattern, MIN };
