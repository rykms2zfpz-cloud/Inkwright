// How characters and factions stand with each other, over the chapters (ADR 083). Pure.

const WARM = ['ally', 'family', 'parent', 'child', 'sibling', 'friend', 'romance', 'mentor', 'student', 'at-peace', 'trade-partner', 'contract-partner', 'member'];
const COLD = ['enemy', 'rival', 'at-war', 'cold-war', 'betrayed'];

/** Whether a kind of relation is friendly, hostile, or neither; it picks the line's look. @param {string | undefined} type */
export const mood = type => (WARM.includes(String(type)) ? 'warm' : COLD.includes(String(type)) ? 'cold' : 'plain');

/**
 * The links that hold in a chapter. Between the same two, the ones that began last count: friends from the start and
 * enemies from chapter 40 are enemies in chapter 41. Without a chapter (0), everything is shown.
 * @template {{ from: string, to: string, kind: string, fromChapter?: number, untilChapter?: number }} L
 * @param {L[]} links @param {number} chapter @returns {L[]}
 */
export function linksAt(links, chapter) {
  if (!chapter) return links;
  const began = (/** @type {L} */ l) => (l.fromChapter ?? 0), of = (/** @type {L} */ l) => `${l.from} ${l.to} ${l.kind}`;
  /** @type {Map<string, number>} */
  const last = new Map();
  for (const l of links) if (l.kind === 'relation' && began(l) <= chapter) last.set(of(l), Math.max(last.get(of(l)) ?? 0, began(l)));
  return links.filter(l => (l.kind === 'relation' ? began(l) <= chapter && began(l) === last.get(of(l)) : began(l) <= chapter) && !(l.untilChapter && l.untilChapter < chapter));
}

/** "from chapter 3", "chapters 3 to 9", "until chapter 9" or nothing. @param {{ fromChapter?: number, untilChapter?: number }} l */
export const during = l => (l.fromChapter && l.untilChapter ? `chapters ${l.fromChapter} to ${l.untilChapter}` : l.fromChapter ? `from chapter ${l.fromChapter}` : l.untilChapter ? `until chapter ${l.untilChapter}` : '');
