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

module.exports = { automaton, scan };
