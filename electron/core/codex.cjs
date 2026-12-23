// Codex with aliases, activation, priority, token budget and progressions (HANDOFF Part 4 P2 #10; ADR 014), like a
// lorebook. An Aho–Corasick scan over the scene plan and the recent prose finds every name and alias in one pass;
// `select` decides what goes into a prompt and says why (the Context Inspector shows it). Stored in
// .margin/inkwright/codex.json; seeded from the roadmap and the plan, and the author's edits always win.
const { estTokens, head } = require('../ai/promptBuilder.cjs');

const STORE = 'inkwright/codex.json';
const ACTIVATION = new Set(['always', 'mention', 'manual']);
const isWord = (/** @type {string | undefined} */ ch) => !!ch && /[\p{L}\p{N}_]/u.test(ch);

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
      if (!next[s].has(ch)) { next.push(new Map()); out.push([]); next[s].set(ch, next.length - 1); }
      s = /** @type {number} */ (next[s].get(ch));
    }
    out[s].push({ term, id });
  }
  const fail = new Array(next.length).fill(0);
  const queue = [...next[0].values()];
  while (queue.length) {
    const s = /** @type {number} */ (queue.shift());
    for (const [ch, t] of next[s]) {
      queue.push(t);
      let f = fail[s];
      while (f && !next[f].has(ch)) f = fail[f];
      fail[t] = next[f].has(ch) && next[f].get(ch) !== t ? /** @type {number} */ (next[f].get(ch)) : 0;
      out[t] = [...out[t], ...out[fail[t]]];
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
    const ch = low[i];
    while (s && !ac.next[s].has(ch)) s = ac.fail[s];
    s = ac.next[s].get(ch) ?? 0;
    for (const o of ac.out[s]) {
      const len = [...o.term].length;
      if (isWord(chars[i - len]) || isWord(chars[i + 1])) continue;
      const h = hits.get(o.id) || { count: 0, terms: new Set() };
      h.count++; h.terms.add(o.term);
      hits.set(o.id, h);
    }
  }
  return hits;
}

/** The entry's text for a chapter: the base text plus the latest progression that has started. @param {any} e @param {number} chapter */
function textFor(e, chapter) {
  const p = (e.progressions || []).filter((/** @type {any} */ x) => x.fromChapter <= chapter).sort((/** @type {any} */ a, /** @type {any} */ b) => b.fromChapter - a.fromChapter)[0];
  return p ? `${e.text}\nNow (from chapter ${p.fromChapter}): ${p.text}` : e.text;
}

/**
 * What goes into a prompt, in order, with the reason and the tokens. Always-on entries first, then mentioned ones
 * (priority, then hits), then the ones the author picked; each cut to its own budget; the total budget decides.
 * @param {any[]} entries @param {{ text: string, chapter: number, budget?: number, manual?: string[] }} o
 */
function select(entries, { text, chapter, budget = 1500, manual = [] }) {
  const on = entries.filter(e => e.enabled !== false);
  const hits = scan(automaton(on.flatMap(e => [e.name, ...(e.aliases || [])].filter(Boolean).map(t => /** @type {[string, string]} */ ([t, e.id])))), text);
  const rows = on.map(e => {
    const h = hits.get(e.id);
    const reason = e.activation === 'always' ? 'always on'
      : manual.includes(e.id) ? 'picked by you'
        : e.activation === 'manual' ? 'manual: only when you pick it'
          : h ? `mentioned ${h.count}× (${[...h.terms].map(t => `“${t}”`).join(', ')})` : 'not mentioned';
    const wanted = e.activation === 'always' || manual.includes(e.id) || (e.activation === 'mention' && !!h);
    // the Cast sheet's portrayal card (ADR 059, B5) comes on top of the entry's own budget; it is ≤ 250 tokens itself
    const body = head(`### ${e.name}\n${textFor(e, chapter)}`, e.tokenBudget || 300) + (e.portrayal ? `\n${head(e.portrayal, 250)}` : '');
    return { id: e.id, name: e.name, kind: e.kind, text: body, tokens: estTokens(body), reason, wanted, rank: [e.activation === 'always' ? 0 : manual.includes(e.id) ? 2 : 1, -(e.priority || 0), -(h?.count || 0)] };
  }).sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.rank[2] - b.rank[2]);
  let left = budget;
  return rows.map(({ rank, wanted, ...r }) => {
    if (!wanted) return { ...r, included: false };
    if (r.tokens > left) return { ...r, included: false, reason: `${r.reason}; left out: over the codex budget (${budget} tokens)` };
    left -= r.tokens;
    return { ...r, included: true };
  });
}

/** Default entries from the names the roadmap and the plan know. @param {{ name: string, aliases?: string[], text: string, kind?: string }[]} known */
function seed(known) {
  const used = new Set();
  return known.map(k => {
    let id = String(k.name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'entry';
    while (used.has(id)) id += '-2';
    used.add(id);
    return { id, name: k.name, kind: k.kind || 'character', aliases: k.aliases || [], activation: 'mention', priority: 5, tokenBudget: 300, text: k.text || '', progressions: [], seeded: true };
  });
}

/** The author's entries win; names they don't have yet are added from the seed. @param {any[]} stored @param {any[]} seeded */
function merge(stored, seeded) {
  const have = new Set(stored.map(e => e.name.toLowerCase()));
  return [...stored, ...seeded.filter(e => !have.has(e.name.toLowerCase()))];
}

/** @param {any} e */
function validate(e) {
  if (!e || typeof e.name !== 'string' || !e.name.trim()) throw new Error('A codex entry needs a name.');
  if (!ACTIVATION.has(e.activation)) throw new Error('The activation must be always, mention or manual.');
  if (!Array.isArray(e.aliases) || e.aliases.some((/** @type {any} */ a) => typeof a !== 'string')) throw new Error('Aliases must be a list of names.');
  for (const p of e.progressions || []) if (!Number.isInteger(p.fromChapter) || p.fromChapter < 1 || typeof p.text !== 'string') throw new Error('Each progression needs a chapter number and a text.');
  if (!(Number(e.tokenBudget) > 0 && Number(e.tokenBudget) <= 2000)) throw new Error('The token budget must be between 1 and 2000.');
  return { ...e, priority: Math.max(0, Math.min(10, Number(e.priority) || 0)), tokenBudget: Number(e.tokenBudget) };
}

/**
 * What the page shows about a name: the text as it stands in this chapter, never a later one. Entries the author switched off stay out.
 * @param {any[]} entries @param {number} chapter @param {{ character: string, file: string }[]} [faces] the portraits picked as reference
 */
function cards(entries, chapter, faces = []) {
  return entries.filter(e => e.enabled !== false).map(e => {
    const names = [e.name, ...(e.aliases || [])].filter(Boolean), mine = new Set(names.map(n => n.toLowerCase()));
    return { id: e.id, name: e.name, kind: e.kind || '', names, text: head(textFor(e, chapter) || '', 160), picture: faces.find(f => mine.has(String(f.character).toLowerCase()))?.file || '' };
  });
}

module.exports = { cards, automaton, scan, select, textFor, seed, merge, validate, STORE };
