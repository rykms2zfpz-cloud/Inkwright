// A character who starts one way and ends another (F3, ADR 174). The author says how somebody is at the start and at the
// end, when it turns and what sets it off; this file reads the distance between the two and what it means for the arcs.
// Four simple values stand for a person: warm or cold, kind or cruel, trusting or guarded, bold or timid, each from -2 to 2.
import { keptOf } from './storyCards.js';

/** @typedef {{ warm?: number, kind?: number, trust?: number, bold?: number }} Values */
/** @typedef {{ title: string, text?: string, id?: string, auto?: boolean }} Idea */
/** @typedef {{ start?: Idea[], end?: Idea[], when?: string, cause?: Idea[], taps?: { start?: Values, end?: Values }, dismissed?: boolean }} Change */

export const TRAITS = /** @type {[keyof Values, string, string][]} */ ([['warm', 'cold', 'warm'], ['kind', 'cruel', 'kind'], ['trust', 'guarded', 'trusting'], ['bold', 'timid', 'bold']]);
export const WHEN = /** @type {[string, string][]} */ ([['early', 'Early'], ['middle', 'In the middle'], ['late', 'Late'], ['gradual', 'Bit by bit'], ['none', 'They do not change']]);
/** Where the turn sits in the story, by when it comes. */
const MIDDLE = /** @type {Record<string, number>} */ ({ early: 0.15, middle: 0.5, late: 0.8 });
const VILLAINS = ['genre.villain-lead', 'protagonist.villain-protagonist'];
const NOT_WORDS = new Set(['and', 'the', 'who', 'what', 'their', 'them', 'they', 'with', 'everything', 'everyone', 'people', 'longer', 'ease', 'fault', 'exact', 'false']);

const keys = (/** @type {Values} */ v) => /** @type {(keyof Values)[]} */ (Object.keys(v));
const wordsOf = (/** @type {string} */ t) => t.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
const size = (/** @type {Values} */ v) => Math.hypot(...keys(v).map(k => v[k] || 0));
/** @param {Values[]} list @returns {Values} */
function mean(list) {
  /** @type {Values} */ const out = {};
  for (const [k] of TRAITS) { const of = list.filter(v => k in v); if (of.length) out[k] = of.reduce((n, v) => n + (v[k] || 0), 0) / of.length; }
  return out;
}

/** What a line says about a person: a card of the library, or the words in it that a card uses too; null when nothing is known. @param {Idea} c @param {any[]} ways @returns {Values | null} */
function read(c, ways) {
  const card = ways.find(w => w.title.toLowerCase() === c.title.trim().toLowerCase());
  if (card) return card.traits;
  const said = wordsOf(`${c.title} ${c.text || ''}`);
  /** @type {Values[]} */ const found = [];
  said.forEach((word, i) => {
    if (word.length < 4 || NOT_WORDS.has(word)) return;
    const of = ways.filter(w => wordsOf(w.title).includes(word));
    if (!of.length) return;
    const v = mean(of.map(w => w.traits)), no = ['not', 'never', 'no', 'hardly'].includes(said[i - 1] || '');
    found.push(no ? Object.fromEntries(keys(v).map(k => [k, -(v[k] || 0)])) : v);
  });
  return found.length ? mean(found) : null;
}

/** The values of the start or the end; what the author tapped counts more than what the words say. @param {Change | undefined} c @param {'start' | 'end'} side @param {any[]} ways @returns {Values | null} */
export function valuesOf(c, side, ways) {
  const read1 = (c?.[side] || []).map(x => read(x, ways)).filter(v => v !== null), taps = c?.taps?.[side];
  return read1.length || (taps && keys(taps).length) ? { ...mean(read1), ...taps } : null;
}

/** How far it is from one to the other; what only one side says does not count. @param {Values | null} a @param {Values | null} b @returns {Values} */
function between(a, b) {
  if (!a || !b) return b || {};
  const both = keys(b).filter(k => k in a);
  return Object.fromEntries((both.length ? both : keys(b)).map(k => [k, (b[k] || 0) - (a[k] || 0)]));
}
export const steepness = (/** @type {Values | null} */ a, /** @type {Values | null} */ b) => size(between(a, b));
/** 1: the same direction, 0: nothing in common, -1: the opposite. @param {Values} a @param {Values} b */
export const alike = (a, b) => (size(a) && size(b) ? TRAITS.reduce((n, [k]) => n + (a[k] || 0) * (b[k] || 0), 0) / (size(a) * size(b)) : 0);

/** Does the genre or the kind of hero the author chose say that the hero is the villain? */
const villainous = (/** @type {any} */ bp) => [...bp.genres, ...bp.people].some(p => !p.auto && VILLAINS.includes(p.fromTemplate?.id));
export const changeOf = (/** @type {any} */ bp, /** @type {string} */ who) => /** @type {Change} */ (bp.changes?.[who] || {});
/** Has the author said where it goes? Then no other card about the hero's end is needed. @param {any} bp */
export const endSaid = bp => !!(changeOf(bp, 'hero').end?.length || changeOf(bp, 'hero').when);

const quote = (/** @type {Idea[] | undefined} */ l) => (l || []).map(c => c.title.trim().replace(/[.!]+$/, '')).join(', ');
const low = (/** @type {string} */ t) => t.charAt(0).toLowerCase() + t.slice(1);

/**
 * The start is said, and the genre or the kind of hero says "villain": what lies between? Null when there is no gap.
 * @param {any} bp @param {string} who @param {Map<string, any>} _byId @param {any[]} ways @returns {{ text: string, end: Idea, when: string } | null}
 */
export function gap(bp, who, _byId, ways) {
  const c = changeOf(bp, who);
  if (who !== 'hero' || !c.start?.length || c.end?.length || c.when || c.dismissed || !villainous(bp)) return null;
  const from = valuesOf(c, 'start', ways), end = ways.find(w => w.title === 'Ruthless');
  if (!from || !end || (from.warm || 0) + (from.kind || 0) <= 0) return null;
  return { text: `${quote(c.start)} at the start, but a villain’s story: ${steepness(from, end.traits) >= 3 ? 'a hard turn' : 'a turn'} early on?`, end: { id: end.id, title: end.title, text: end.text }, when: 'early' };
}
export const takeGap = (/** @type {any} */ bp, /** @type {string} */ who, /** @type {{ end: Idea, when: string }} */ g) => setChange(bp, who, { end: [g.end], when: g.when });

/** Writes part of a change; an empty one goes away. @param {any} bp @param {string} who @param {Change | null} patch */
export function setChange(bp, who, patch) {
  const c = patch ? { ...changeOf(bp, who), ...patch } : {}, taps = Object.fromEntries(Object.entries(c.taps || {}).filter(([, v]) => v));
  const next = Object.fromEntries(Object.entries({ ...c, taps: Object.keys(taps).length ? taps : undefined }).filter(([, v]) => v !== undefined && v !== '' && v !== false && !(Array.isArray(v) && !v.length)));
  const { [who]: _old, ...others } = bp.changes || {};
  const out = { ...bp, changes: Object.keys(next).length ? { ...others, [who]: next } : others };
  // the wizard's own idea about the hero's end gives way to what the author says
  if (who === 'hero' && endSaid(out)) out.cards = (out.cards || []).map((/** @type {any} */ p) => (p.deck === 'hero-arc' ? { ...p, items: p.items.filter((/** @type {any} */ i) => !i.auto) } : p)).filter((/** @type {any} */ p) => p.items.length);
  return out;
}

/** What somebody is called: the hero's name when there is one. @param {any} bp @param {string} who */
export const nameOf = (bp, who) => (who === 'hero' ? keptOf(bp, 'hero-name')[0]?.title || 'The hero' : (bp.company || []).find((/** @type {any} */ m) => m.uid === who)?.name || '');

/**
 * What a change means for the arcs: its direction, how steep it is, when it comes, and why. Null when somebody does not change
 * or nobody said so. For the hero, a kept card such as "From hero to villain" says it too.
 * @param {any} bp @param {string} who @param {Map<string, any>} byId @param {{ ways: any[], turns?: any[] }} character
 * @returns {{ dir: Values, steep: number, when: string, from: string, to: string, why: string, cause: string } | null}
 */
export function turnOf(bp, who, byId, { ways, turns = [] }) {
  const c = changeOf(bp, who), card = who === 'hero' && !c.end?.length && c.when !== 'none' ? cardTurn(bp, turns) : null;
  if (card) return { ...card, steep: size(card.dir), when: c.when || 'middle', from: quote(c.start) || card.from, cause: quote(c.cause) };
  const g = gap(bp, who, byId, ways), end = c.end?.length ? c.end : g ? [g.end] : [];
  if (c.when === 'none' || !end.length) return null;
  const from = quote(c.start), to = quote(end), name = who === 'hero' ? 'the hero' : nameOf(bp, who);
  if (from.toLowerCase() === to.toLowerCase()) return null;
  const a = valuesOf(c, 'start', ways), b = valuesOf({ ...c, end }, 'end', ways);
  return { dir: between(a, b), steep: steepness(a, b), when: c.when || g?.when || 'middle', from, to, cause: quote(c.cause),
    why: g ? `because ${name} starts ${low(from)} and this is a villain’s story` : from ? `because ${name} goes from ${low(from)} to ${low(to)}` : `because ${name} ends ${low(to)}` };
}

/** A kept card about the hero's end. @param {any} bp @param {any[]} turns */
function cardTurn(bp, turns) {
  for (const c of keptOf(bp, 'hero-arc')) {
    const t = !c.auto && turns.find(x => x.title === c.title);
    if (!t) continue;
    const [, from = '', to = c.title] = c.title.match(/^From (.+?) to (.+)$/) || [];
    return { dir: /** @type {Values} */ (t.traits), from, to, why: `because you kept “${c.title}”` };
  }
  return null;
}

/** The arc that turns the hero: one that goes the same way, best one that usually sits there. @param {any[]} items @param {{ dir: Values, when: string }} turn @param {() => number} rnd */
export function turnArc(items, turn, rnd) {
  const at = MIDDLE[turn.when] ?? 0.5, near = (/** @type {any} */ it) => Math.abs(it.placement.typical - at) <= 0.12;
  const same = items.filter(it => it.shift && alike(turn.dir, it.shift) > 0.35), fit = same.filter(near).length ? same.filter(near) : same;
  if (!fit.length) return items.find(it => it.shift && !size(it.shift)) || null;
  const ws = fit.map(it => alike(turn.dir, it.shift) ** 3);
  let r = rnd() * ws.reduce((x, y) => x + y, 0), k = 0;
  while (k < fit.length - 1 && (r -= ws[k] || 0) >= 0) k++;
  return fit[k];
}

/**
 * Puts the turn where the author wants it and sizes the arcs around it, so that "early" is over before a quarter of the story.
 * The length of an arc the author kept stays.
 * @param {any[]} arcs in story order, with their usual words @param {any} arc @param {{ when: string, steep: number }} turn @returns {any[]}
 */
export function placeTurn(arcs, arc, turn) {
  const sum = arcs.reduce((n, a) => n + a.words, 0), total = sum + arc.words, share = arcs.map(a => a.words / sum);
  const long = Math.max(0.07, Math.min(turn.steep >= 3 ? 0.12 : 0.15, arc.words / total)), last = Math.max(1, arcs.length - 1);
  const ends = share.map((_, i) => share.slice(0, i + 1).reduce((n, s) => n + s, 0));
  let from = (MIDDLE[turn.when] ?? 0.5) - long / 2, k = 1;   // k: how many arcs come before it
  for (let i = 2; i <= last; i++) if (Math.abs((ends[i - 1] || 0) - from) < Math.abs((ends[k - 1] || 0) - from)) k = i;
  if (turn.when === 'early') from = Math.max(0.05, Math.min(0.23 - long, ends[k - 1] || 0));
  const before = ends[k - 1] || 1, after = 1 - before;
  const sized = arcs.map((a, i) => (!a.auto ? a : { ...a, words: Math.max(1, Math.round(total * (i < k ? ((share[i] || 0) / before) * from : ((share[i] || 0) / (after || 1)) * (1 - from - long)))) }));
  // between two arcs the author kept, their order holds; the turn only slips in
  return [...sized.slice(0, k), { ...arc, words: Math.max(1, Math.round(total * long)) }, ...sized.slice(k)];
}

const STEPS = /** @type {((from: string, to: string) => [string, string])[]} */ ([
  (from) => [`Is still ${from}, with one small sign`, 'One moment does not fit, and somebody notices.'],
  () => ['Does something they would not have done before', 'It surprises them more than anybody.'],
  () => ['Falls back into the old way', 'For a while it looks as if nothing had changed.'],
  () => ['Cannot go back any more', 'The old way no longer works, and they know it.'],
  (_from, to) => [`Is ${to} now`, 'The people who knew them at the start can see how far it is.'],
]);

/** Writes everybody's change into the arcs: in one arc, or spread over several when it comes bit by bit. What the author wrote about a change stays. @param {any} bp @param {Map<string, any>} byId @param {{ ways: any[], turns?: any[] }} character */
export function tellTurns(bp, byId, character) {
  const arcs = bp.arcs.map((/** @type {any} */ a) => { const { change = [], ...parts } = a.parts || {}, mine = change.filter((/** @type {any} */ c) => !c.auto); return { ...a, parts: mine.length ? { ...parts, change: mine } : parts }; }), total = arcs.reduce((/** @type {number} */ n, /** @type {any} */ a) => n + a.words, 0);
  const tell = (/** @type {number} */ i, /** @type {string} */ who, /** @type {[string, string]} */ [title, text]) => { if (arcs[i]) (arcs[i].parts.change ||= []).push({ title: title.slice(0, 300), text, who, auto: true }); };
  for (const who of ['hero', ...(bp.company || []).map((/** @type {any} */ m) => m.uid)]) {
    const t = turnOf(bp, who, byId, character);
    if (!t || arcs.some((/** @type {any} */ a) => a.parts.change?.some((/** @type {any} */ c) => c.who === who && !c.auto))) continue;
    const from = low(t.from) || 'who they were', to = low(t.to);
    if (t.when === 'gradual') {
      const n = Math.min(5, arcs.length), which = [[], [4], [0, 4], [0, 3, 4], [0, 1, 3, 4], [0, 1, 2, 3, 4]][n] || [];
      which.forEach((s, i) => { const say = STEPS[s]; if (say) tell(n < 2 ? 0 : Math.round((i * (arcs.length - 1)) / (n - 1)), who, say(from, to)); });
      continue;
    }
    let at = 0, i = arcs.findIndex((/** @type {any} */ a) => who === 'hero' && byId.get(a.fromTemplate?.id)?.shift);
    if (i < 0) i = arcs.findIndex((/** @type {any} */ a) => (at += a.words / total) >= (MIDDLE[t.when] ?? 0.5));
    tell(i, who, [t.from ? `Turns from ${from} to ${to}` : `Becomes ${to}`, t.cause ? `What sets it off: ${low(t.cause)}.` : t.steep >= 3 ? 'A hard turn: nobody who knew them expected it.' : '']);
  }
  return { ...bp, arcs };
}
