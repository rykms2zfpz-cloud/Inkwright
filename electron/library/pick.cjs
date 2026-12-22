// Picks the passages one scene gets to see (ADR 063). The token budget is hard: whatever the library holds, the
// result never goes over it, and only the chosen passages are read from disk.
const crypto = require('crypto');
const { estTokens } = require('../ai/promptBuilder.cjs');

const STOP = new Set(('about above after again against along also although always among another around back because been before behind being below between both came cannot come could does doing done down during each even ever every from gets give goes going good have having here hers herself himself into itself just keep know like little long look made make many more most much must myself never next only onto other over part past same scene shall should show since some something still such take tell than that their them then there these they thing this those though through time together told took turn under until upon very want ways well were what when where which while will with within without words would your yours '
  // plainly empty too (step 2.3): they say nothing about what happens in a scene
  + 'able actually almost already anybody anyone anything anywhere aren became become becomes begin begins began certain couldn didn different doesn either else enough everybody everyone everything everywhere first '
  + 'hadn happen happened happens hasn haven however including instead isn last later least less maybe might neither nobody nothing often once perhaps quite rather really seem seemed seems several shouldn simply '
  + 'somebody somehow someone sometimes somewhere soon start started starts then toward towards usually wasn weren whatever whenever wherever whether whose whom wouldn').split(' '));
const MAX_WORDS = 24, FINALISTS = 16, SAME_BOOK = 0.6;

/** The words worth searching for, most frequent first, without the novel's own names. @param {string} text @param {string[]} [names] */
function terms(text, names = []) {
  const own = new Set(names.join(' ').toLowerCase().match(/\p{L}+/gu) || []);
  /** @type {Map<string, number>} */
  const n = new Map();
  // lines of the scene card about how to tell it (POV, tense, length) say nothing about what happens
  const story = text.split('\n').filter(l => !/^\W*(pov|point of view|tense|length|words|cast)\b/i.test(l)).join('\n');
  for (const w of story.toLowerCase().match(/\p{L}{4,}/gu) || []) if (!STOP.has(w) && !own.has(w)) n.set(w, (n.get(w) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, MAX_WORDS).map(x => x[0]);
}

/** Tells whether a remembered excerpt is still the same text, without keeping the text. @param {string} t */
const mark = t => crypto.createHash('sha256').update(t).digest('hex').slice(0, 16);

/** Word starts, so "duel" also finds "duelling". @param {string} w */
const stem = w => w.slice(0, 6);
/** The stem, only where a word begins: "wren" is not in "gutwrenching". @param {string} s */
const starts = s => new RegExp(`(?<![\\p{L}\\p{N}])${s}`, 'u');

/**
 * The run of whole paragraphs that covers the most different words and fits; '' when not even one paragraph fits.
 * @param {string} text @param {string[]} words @param {number} tokens
 */
function excerpt(text, words, tokens) {
  const paras = text.split('\n\n');
  const stems = [...new Set(words.map(stem))].map(s => ({ s, re: starts(s) }));
  const found = paras.map(p => { const l = p.toLowerCase(); return stems.filter(x => x.re.test(l)).map(x => x.s); });
  const cost = paras.map(p => estTokens(`${p}\n\n`));
  let best = '', bestScore = -1;
  for (let i = 0; i < paras.length; i++) {
    const seen = new Set();
    let used = 0, j = i;
    while (j < paras.length && used + (cost[j] ?? 0) <= tokens) { used += cost[j] ?? 0; for (const s of found[j] ?? []) seen.add(s); j++; }
    // a fuller window wins a tie, so the end of a passage is not favoured
    const total = seen.size + used / (tokens * 2);
    if (j > i && total > bestScore) { bestScore = total; best = paras.slice(i, j).join('\n\n'); }
  }
  return best;
}

/**
 * `rare` lets rare words count more than common ones. Only the blind comparison asks for it: it showed no gain (ADR 063, 068).
 * @param {Pick<ReturnType<typeof import('./store.cjs').open>, 'search' | 'text' | 'rarity'>} store
 * @param {{ text: string, names?: string[], genre?: string, lead?: string, adult?: boolean, tokens?: number, max?: number, avoid?: number[], books?: string[], rare?: boolean, allow?: (text: string) => boolean }} o
 * @returns {{ id: number, title: string, author: string, text: string, tokens: number, why: string, at: number, length: number, mark: string }[]} at, length: where the excerpt stands in its passage
 */
function pick(store, o) {
  const words = terms(o.text, o.names);
  const budget = Math.max(0, Math.floor(o.tokens ?? 1500)), max = Math.max(1, o.max ?? 2);
  const avoid = new Set(o.avoid || []), had = new Set(o.books || []);
  const hits = store.search(words, { adult: !!o.adult }).filter(h => !avoid.has(h.id));
  const top = Math.max(...hits.map(h => h.rank), 1e-9);
  // Quality scales the match instead of adding to it: a perfect match in rough prose still teaches rough prose.
  const quality = (/** @type {(typeof hits)[number]} */ h) => h.prose ** 2 * (0.6 + 0.4 * h.weight) * (o.genre && h.genre === o.genre ? 1.1 : 1) * (o.lead && h.lead === o.lead ? 1.05 : 1) * (had.has(h.title) ? SAME_BOOK : 1);
  const each = Math.floor(budget / max);
  const worth = o.rare ? store.rarity(words) : null;
  const sum = (/** @type {string[]} */ ws) => worth ? ws.reduce((n, w) => n + (worth.get(w) ?? 0), 0) : ws.length;
  const whole = sum(words) || 1;
  // The search ranks whole passages; what the writer reads is the excerpt, so the best few are judged again by theirs.
  const need = Math.min(2, words.length);
  const finalists = hits.map(h => ({ h, q: quality(h) })).sort((a, b) => (b.h.rank / top) * b.q - (a.h.rank / top) * a.q).slice(0, FINALISTS)
    .map(({ h, q }) => {
      const text = excerpt(store.text(h.id), words, each);
      const low = text.toLowerCase();
      const why = words.filter(w => starts(stem(w)).test(low));
      return { h, text, why, tokens: estTokens(text), score: q * (sum(why) / whole + 0.3 * (h.rank / top)) };
    })
    .filter(f => f.tokens >= 80 && f.why.length >= need && (!o.allow || o.allow(f.text)))   // a line or two, or a chance hit, teaches nothing
    .sort((a, b) => b.score - a.score);
  const out = [];
  const authors = new Set();
  for (const { h, text, tokens, why } of finalists) {
    if (out.length >= max) break;
    const by = h.author.toLowerCase() || h.sha256;
    if (authors.has(by)) continue;
    authors.add(by);
    out.push({ id: h.id, title: h.title, author: h.author, text, tokens, why: why.slice(0, 5).join(', '), at: store.text(h.id).indexOf(text), length: text.length, mark: mark(text) });
  }
  return out;
}

module.exports = { mark, stem, pick, terms, excerpt };
