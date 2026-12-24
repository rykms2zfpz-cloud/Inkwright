// Finds every name of a list in a text in one pass (Aho–Corasick), whole words only. Used by the codex (ADR 014) and the look-up memory (ADR 130).
const isWord = (/** @type {string | undefined} */ ch) => !!ch && /[\p{L}\p{N}_]/u.test(ch);
/** An entry that is known to be there. @template T @param {T[]} list @param {number} i @returns {T} */
const at = (list, i) => /** @type {T} */ (list[i]);

/**
 * Builds an Aho–Corasick automaton over lower-cased terms. @param {[string, string][]} terms [term, entry id]
 * @returns {{ next: Map<string, number>[], fail: number[], out: { term: string, id: string }[][] }}
 */
function automaton(terms) {
  /** @type {Map<string, number>[]} */
  const next = [new Map()];
  /** @type {{ term: string, id: string }[][]} */
  const out = [[]];
  for (const [term, id] of terms) {
    const t = term.toLowerCase();
    if (!t.trim()) continue;
    let s = 0;
    for (const ch of t) {
      if (!at(next, s).has(ch)) { next.push(new Map()); out.push([]); at(next, s).set(ch, next.length - 1); }
      s = /** @type {number} */ (at(next, s).get(ch));
    }
    at(out, s).push({ term, id });
  }
  const fail = new Array(next.length).fill(0);
  const queue = [...at(next, 0).values()];
  while (queue.length) {
    const s = /** @type {number} */ (queue.shift());
    for (const [ch, t] of at(next, s)) {
      queue.push(t);
      let f = at(fail, s);
      while (f && !at(next, f).has(ch)) f = at(fail, f);
      fail[t] = at(next, f).has(ch) && at(next, f).get(ch) !== t ? /** @type {number} */ (at(next, f).get(ch)) : 0;
      out[t] = [...at(out, t), ...at(out, at(fail, t))];
    }
  }
  return { next, fail, out };
}

/** Hits per entry id: count and the terms seen. Whole words only. @param {ReturnType<typeof automaton>} ac @param {string} text */
function scan(ac, text) {
  /** @type {Map<string, { count: number, terms: Set<string> }>} */
  const hits = new Map();
  const chars = [...String(text)];
  const low = chars.map(c => c.toLowerCase());
  let s = 0;
  for (let i = 0; i < low.length; i++) {
    const ch = String(low[i]);
    while (s && !at(ac.next, s).has(ch)) s = at(ac.fail, s);
    s = at(ac.next, s).get(ch) ?? 0;
    for (const o of at(ac.out, s)) {
      const len = [...o.term].length;
      if (isWord(chars[i - len]) || isWord(chars[i + 1])) continue;
      const h = hits.get(o.id) || { count: 0, terms: new Set() };
      h.count++; h.terms.add(o.term);
      hits.set(o.id, h);
    }
  }
  return hits;
}

const WORD = /[\p{L}\p{N}]+/gu;
const plain = (/** @type {string} */ s) => s.replace(/[’‘]/g, "'");   // as long as before, so places stay right

/**
 * Where the names stand: whole words, as they are written ("Storm" is not "storm"; a name in small letters may start a sentence),
 * the longest one first, with a plural or possessive s. @param {string} text @param {string[]} names @returns {[number, number][]}
 */
function ranges(text, names) {
  /** @type {Map<string, string[]>} names by their first word */
  const by = new Map();
  for (const raw of names) {
    const name = plain(raw.trim()), first = name.match(WORD)?.[0];
    if (!first) continue;
    for (const v of new Set([name, (name[0] || '').toUpperCase() + name.slice(1), name.toUpperCase()])) {
      const k = v.match(WORD)?.[0] || '';
      by.set(k, [...(by.get(k) || []), v]);
    }
  }
  for (const list of by.values()) list.sort((a, b) => b.length - a.length);
  const t = plain(text);
  /** @type {[number, number][]} */
  const out = [];
  let end = 0;
  for (const m of t.matchAll(WORD)) {
    if (m.index < end) continue;
    // a plural of a one-word name is another word here ("Gravehounds")
    for (const v of [...(by.get(m[0]) || []), ...(/s$/i.test(m[0]) ? by.get(m[0].slice(0, -1)) || [] : [])].sort((a, b) => b.length - a.length)) {
      const from = m.index - (v.match(/^[^\p{L}\p{N}]*/u)?.[0].length || 0);
      if (from < 0 || !t.startsWith(v, from)) continue;
      const tail = /^(?:'?s|')?(?![\p{L}\p{N}])/iu.exec(t.slice(from + v.length, from + v.length + 4));
      if (!tail) continue;
      end = from + v.length + (tail[0] === "'" ? 0 : tail[0].length);
      out.push([from, end]);
      break;
    }
  }
  return out;
}

/** Is this place in a text part of a name? @param {[number, number][]} list */
const within = list => (/** @type {number} */ index, /** @type {number} */ length) => list.some(([a, b]) => index >= a && index + length <= b);

module.exports = { automaton, scan, ranges, within };
