// The feel of a story (F6, ADR 174) for the page: where the bars stand, and which feels go together. The words belong to
// electron/core/feel.cjs and come with the library.
import { keptOf } from './storyCards.js';

const KEYS = ['pace', 'light', 'danger', 'humour'];
/** @param {any} a @param {any} b two cards of the feel question */
export const together = (a, b) => KEYS.every(k => Math.abs((a.mood?.[k] || 0) - (b.mood?.[k] || 0)) <= 2);

/** Where the bars stand: what the author moved, else the middle of the feels on the page. @param {any} bp @param {any[]} cards @returns {any} */
export function moodOf(bp, cards) {
  const feels = keptOf(bp, 'feel').map(c => cards.find(x => x.id === c.id)?.mood).filter(Boolean), own = bp.mood || {};
  const middle = (/** @type {string} */ k) => Math.round(feels.reduce((n, f) => n + (f[k] || 0), 0) / (feels.length || 1)) || 0;
  return { ...Object.fromEntries(KEYS.map(k => [k, own[k] ?? middle(k)])), first: own.first || feels.find(f => f.first)?.first || '' };
}

/** Moves a bar, or lets them follow the feels again (null). @param {any} bp @param {any} patch */
export function setMood(bp, patch) {
  const { mood, ...rest } = bp;
  return patch ? { ...rest, mood: { ...mood, ...patch } } : rest;
}
