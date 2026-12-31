// Start anywhere, in any order (F2, ADR 174): which page comes first, the order of the author's own, what counts as
// answered, where "Continue" goes, and which genres fit what was kept so far. Pure: every function returns a new Blueprint.
// `order`: the pages in the author's order. `answered`: pages the author worked on or went past with "Continue"; a setup
// from before has neither, and then the library order holds and everything with something on it counts as answered.
import { SLOT_OF, chosen } from './storySetup.js';
import { keptOf } from './storyCards.js';

const FIRST = 'step.start', LAST = 'step.review';

/** "What do you already have?": the answer puts its pages first. */
export const BEGIN = [
  { id: 'hero', title: 'A character', text: 'Somebody is already there. Start with who they are.', pages: ['step.hero', 'step.people', 'step.foe'] },
  { id: 'feel', title: 'A feel', text: 'You know how reading it should feel.', pages: ['step.promise'] },
  { id: 'world', title: 'A world', text: 'You have a place, a people or a rule.', pages: ['step.world', 'step.places', 'step.universe'] },
  { id: 'genre', title: 'A genre', text: 'You know which shelf it belongs on.', pages: ['step.genre', 'step.promise'] },
  { id: 'scene', title: 'A scene or an ending', text: 'One moment is clear, or how it all ends.', pages: ['step.road', 'step.hero'] },
  { id: 'nothing', title: 'Nothing yet', text: 'Start with a genre and let the wizard suggest the rest.', pages: ['step.genre', 'step.promise'] },
];

/**
 * All pages in the author's order. The start stays first and the review last; a page the order does not know (new in the
 * library) comes after its neighbour there. @param {any[]} steps @param {any} bp @returns {string[]}
 */
export function orderOf(steps, bp) {
  const all = steps.map(s => s.id), mid = all.filter(id => id !== FIRST && id !== LAST);
  const out = [...new Set(/** @type {string[]} */ (bp?.order || []))].filter(id => mid.includes(id));
  if (!out.length) return all;
  mid.forEach((id, i) => {
    if (out.includes(id)) return;
    const before = mid.slice(0, i).reverse().find(x => out.includes(x));
    out.splice(before ? out.indexOf(before) + 1 : 0, 0, id);
  });
  return [FIRST, ...out, LAST];
}

/** The answer to "What do you already have?". Pages the author has moved keep their places behind the first ones. @param {any} bp @param {any[]} steps @param {string} id */
export function begin(bp, steps, id) {
  const pages = BEGIN.find(b => b.id === id)?.pages || ['step.genre'];
  const order = [...pages, ...orderOf(steps, bp).filter(p => !pages.includes(p) && p !== FIRST && p !== LAST)];
  return { ...bp, begin: id, quick: false, path: undefined, order, answered: answeredOf(bp, steps), step: pages[0] };
}

/** Is the order the one of the library? Then the list shows its groups. @param {any[]} steps @param {any} bp */
export const usualOrder = (steps, bp) => orderOf(steps, bp).every((id, i) => id === steps[i].id);

/** Moves a page one place among the pages that show. @param {any} bp @param {any[]} steps @param {string[]} visible @param {string} id @param {number} by */
export function movePage(bp, steps, visible, id, by) {
  const other = visible[visible.indexOf(id) + by];
  if ([FIRST, LAST].includes(id) || !visible.includes(id) || !other || other === FIRST || other === LAST) return bp;
  const order = orderOf(steps, bp).filter(x => x !== FIRST && x !== LAST && x !== id);
  order.splice(order.indexOf(other) + (by > 0 ? 1 : 0), 0, id);
  return { ...bp, order };
}

/** Is there anything on this page, by whomever? @param {any} bp @param {any} step */
export function hasContent(bp, step) {
  if (step.id === FIRST || step.id === LAST) return false;
  if (step.id === 'step.genre') return bp.genres.length > 0;
  if (step.id === 'step.cards') return (bp.cards || []).length > 0;
  if (step.id === 'step.people') return bp.people.length > 0 || bp.tropes.length > 0;
  if (step.id === 'step.arcs') return bp.arcs.length > 0;
  if (step.id === 'step.hero' && bp.changes?.hero) return true;
  if (step.id === 'step.cast' && (bp.company || []).length) return true;
  if (step.id === 'step.romance' && (bp.romance.heat > 0 || bp.romance.promise !== 'none')) return true;
  if ((step.decks || []).some((/** @type {string} */ d) => keptOf(bp, d).length)) return true;
  if (step.pick.some((/** @type {string} */ k) => k in SLOT_OF && chosen(bp, k, step.id))) return true;
  return bp.picks.some((/** @type {any} */ p) => p.step === step.id && p.items.some((/** @type {any} */ i) => i.fromTemplate || i.values.length));
}

const answeredOf = (/** @type {any} */ bp, /** @type {any[]} */ steps) => bp.answered || steps.filter(s => hasContent(bp, s)).map(s => s.id);
/** A tick: the author has dealt with the page, and something is on it. @param {any} bp @param {any} step */
export const isAnswered = (bp, step) => hasContent(bp, step) && (!bp.answered || bp.answered.includes(step.id));

/** After "Continue": the page is dealt with, also when it stayed empty. @param {any} bp @param {any[]} steps @param {string} id */
export const passed = (bp, steps, id) => ([FIRST, LAST].includes(id) ? bp : { ...bp, answered: [...new Set([...answeredOf(bp, steps), id])] });
/** After a change by the author on this page; a page that is empty again is open again. @param {any} bp @param {any[]} steps @param {string} id */
export function edited(bp, steps, id) {
  const step = steps.find(s => s.id === id);
  if (!step || hasContent(bp, step)) return passed(bp, steps, id);
  return bp.answered?.includes(id) ? { ...bp, answered: bp.answered.filter((/** @type {string} */ x) => x !== id) } : bp;
}

/** Where "Continue" goes: the next page that is not dealt with, then those before this one, then the review. @param {any} bp @param {any[]} steps @param {string[]} visible @param {string} id */
export function nextOpen(bp, steps, visible, id) {
  const done = answeredOf(bp, steps), at = visible.indexOf(id);
  if (id === LAST) return null;
  return [...visible.slice(at + 1), ...visible.slice(0, Math.max(0, at))].find(x => x !== FIRST && x !== LAST && !done.includes(x) && !bp.unresolved.includes(x)) || LAST;
}

const words = (/** @type {string} */ t) => new Set(t.toLowerCase().split(/[^a-z0-9-]+/).flatMap(w => [w, ...w.split('-')]));
/**
 * Genres that fit what the author kept or wrote, best first, each with the cards that speak for it. A tag few genres share
 * says more than one that many have. What the wizard suggested by itself (`auto`) does not count.
 * @param {any} bp @param {{ items: any[], acts: any[] }} lib @returns {{ id: string, score: number, why: string[] }[]}
 */
export function genreFit(bp, lib) {
  const genres = lib.items.filter(it => it.kind === 'genre'), byId = new Map(lib.items.map(it => [it.id, it]));
  /** @type {Map<string, number>} */ const often = new Map();
  for (const g of genres) for (const t of g.tags) often.set(t, (often.get(t) || 0) + 1);
  const decks = new Map(lib.acts.flatMap(a => a.decks).map(d => [d.id, d]));
  /** @type {{ title: string, tags: string[], genres: string[] }[]} */ const says = [];
  for (const p of bp.cards || []) for (const c of p.items) {
    if (c.auto) continue;
    const card = c.id && decks.get(p.deck)?.cards.find((/** @type {any} */ x) => x.id === c.id);
    const own = card ? null : words(`${c.title} ${c.text || ''}`);
    says.push({ title: c.title, tags: card ? card.tags : [...often.keys()].filter(t => own?.has(t)), genres: [] });
  }
  for (const p of [...(bp.people || []).filter((/** @type {any} */ x) => !x.auto), ...(bp.tropes || []).filter((/** @type {any} */ t) => t.stance === 'want')]) {
    const it = byId.get(p.fromTemplate?.id);
    if (it) says.push({ title: it.name, tags: it.tags, genres: it.genres || [] });
  }
  return genres.map((g, i) => {
    const why = says.map(s => ({ title: s.title, n: (s.genres.includes(g.id) ? 1 : 0) + s.tags.filter(t => g.tags.includes(t)).reduce((n, t) => n + 1 / Math.sqrt(often.get(t) || 1), 0) })).filter(x => x.n > 0).sort((a, b) => b.n - a.n);
    return { id: g.id, i, score: why.reduce((n, x) => n + x.n, 0), why: [...new Set(why.map(x => x.title))].slice(0, 3) };
  }).filter(g => g.score >= 0.5).sort((a, b) => b.score - a.score || a.i - b.i).map(({ i: _i, ...g }) => g);
}

/**
 * The scores of the genre cards with that on top: the three best are recommended, with the reason. While no
 * size is chosen, no genre is an unusual one for it. @param {any[]} scores @param {{ id: string, score: number, why: string[] }[]} fit @param {any} bp
 */
export function withFit(scores, fit, bp) {
  if (!bp.length.tier) scores = scores.map(s => ({ ...s, unusual: false }));
  if (!fit.length) return scores;
  const by = new Map(fit.map((f, i) => [f.id, { ...f, i }]));
  return scores.map(s => { const f = by.get(s.id); return { ...s, score: s.score + (f ? 10 + f.score * 5 : 0), recommended: !!f && f.i < 3, unusual: !f && s.unusual, why: f?.why }; });
}
