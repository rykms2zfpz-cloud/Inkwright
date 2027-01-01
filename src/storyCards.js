// Story cards (ADR 112): pure helpers for the renderer. What is kept lives in the Blueprint as `cards`; every function
// returns a new Blueprint and never changes the one it gets.

import { ofNovel } from './jobResult.js';

/** @typedef {{ id?: string, title: string, text?: string, tags?: string[], lean?: string[], auto?: boolean }} Card */

/** The kept cards of a question. @param {any} bp @param {string} deck @returns {Card[]} */
export const keptOf = (bp, deck) => (bp.cards || []).find((/** @type {any} */ p) => p.deck === deck)?.items || [];
/** @param {Card} a @param {Card} b */
const same = (a, b) => (a.id && b.id ? a.id === b.id : a.title === b.title);
export const isKept = (/** @type {any} */ bp, /** @type {string} */ deck, /** @type {Card} */ c) => keptOf(bp, deck).some(x => same(x, c));

/** @param {any} bp @param {string} deck @param {Card[]} items */
export function setKept(bp, deck, items) {
  const rest = (bp.cards || []).filter((/** @type {any} */ p) => p.deck !== deck);
  return { ...bp, cards: items.length ? [...rest, { deck, items: items.map(({ id, title, text = '', auto }) => ({ ...(id ? { id } : {}), title, text, ...(auto ? { auto } : {}) })) }] : rest };
}

/** Keeps a card or takes it out. A question with one answer swaps it; the others take as many as the author likes. @param {any} bp @param {any} deck @param {Card} card */
export function toggleCard(bp, deck, card) {
  const now = keptOf(bp, deck.id);
  if (now.some(x => same(x, card))) return setKept(bp, deck.id, now.filter(x => !same(x, card)));
  if (deck.max === 1) return setKept(bp, deck.id, [card]);
  return setKept(bp, deck.id, [...now, card]);
}

/** A small random generator, so a hand stays the same until the author asks for a new one. @param {string} seed */
export function random(seed) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
}

/** What takes something from people who use power or win is only suggested when the author says it does (F5, ADR 174). */
const PRICE = ['cost', 'hard-wins'];
/** @param {{ tags?: string[], lean?: string[] }} c @param {string[]} tags */
export const fits = (c, tags) => ![...(c.lean || []), ...(c.tags || [])].some(t => PRICE.includes(t) && !tags.includes(t));

/**
 * All cards of a question in the order they are dealt: chance, with cards that fit the genres further up; those about a price
 * nobody asked for come last.
 * @param {any} deck @param {string[]} tags @param {() => number} rnd @returns {Card[]}
 */
export function shuffled(deck, tags, rnd) {
  const weight = (/** @type {Card} */ c) => { const hits = (c.tags || []).filter(t => tags.includes(t)).length; return hits ? 1 + 2 * hits : c.tags?.length && tags.length ? 0.5 : 1; };
  return deck.cards.map((/** @type {Card} */ c) => ({ c, k: rnd() ** (1 / weight(c)) - (fits(c, tags) ? 0 : 1) })).sort((/** @type {any} */ a, /** @type {any} */ b) => b.k - a.k).map((/** @type {any} */ x) => x.c);
}

export const HAND = 6;
/** The hand of a round; the last one is filled up from the start. @param {Card[]} order @param {number} round */
export function hand(order, round) {
  if (order.length <= HAND) return order;
  const pages = Math.ceil(order.length / HAND), from = (round % pages) * HAND;
  return [...order, ...order].slice(from, from + HAND);
}

/** How many cards "Fill the rest for me" keeps: enough to be rich, never the maximum of a long list. */
const some = (/** @type {number} */ max) => (max >= 4 ? 3 : max >= 3 ? 2 : 1);
/** Answers every open question by chance, close to the genres. What is kept stays. @param {any} bp @param {any[]} acts @param {string[]} tags @param {() => number} [rnd] */
export function dealStory(bp, acts, tags, rnd = Math.random) {
  let next = bp;
  for (const d of acts.flatMap(a => a.decks)) if (!d.old && !keptOf(next, d.id).length) next = setKept(next, d.id, shuffled(d, tags, rnd).filter(c => fits(c, tags)).slice(0, some(d.max)));
  return next;
}

/** @param {any} bp @param {any} act */
export const progress = (bp, act) => ({ done: act.decks.filter((/** @type {any} */ d) => keptOf(bp, d.id).length).length, of: act.decks.length });

/** Title and text as one line. @param {Card} c */
export const sentence = c => `${c.title}${c.text ? `${/[.?!…"]$/.test(c.title) ? '' : '.'} ${c.text}` : ''}`;

/** The cards the AI made for this question, when that job is over and was about the open novel. @param {any} job @param {string} deck @param {string | undefined} root the open novel @returns {any[]} */
export const cardsMade = (job, deck, root) => (job?.kind !== 'cards' || job.status === 'running' || !ofNovel(job, root) ? [] : job.result?.deck === deck ? job.result.cards : !job.result && job.early?.deck === deck ? job.early.cards : []);   // stopped half way: what was there stays
/** The cards for this question that are there already while the AI writes the others (ADR 177). @param {any} job @param {string} deck @param {string} [root] @returns {any[]} */
export const cardsComing = (job, deck, root) => (job?.kind === 'cards' && job.status === 'running' && job.early?.deck === deck && ofNovel(job, root) ? job.early.cards : []);
