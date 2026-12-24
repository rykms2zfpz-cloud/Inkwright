// Two sides of the cast next to each other: two characters, or one at two chapters (ADR 135).

/** The skills someone can use in a chapter. @param {any} sheet @param {number} chapter @returns {string[]} skill ids */
export function skillsAt(sheet, chapter) {
  // "lost" with a last chapter: until then they had it
  return (sheet.skills || []).filter((/** @type {any} */ s) => (s.status === 'known' || (s.status === 'lost' && s.untilChapter != null)) && (s.fromChapter ?? 0) <= chapter && (s.untilChapter ?? Infinity) >= chapter)
    .map((/** @type {any} */ s) => s.skill);
}

/**
 * @param {{ stats: Record<string, number>, skills: string[] }} a @param {{ stats: Record<string, number>, skills: string[] }} b
 * @returns {{ stats: { id: string, a: number, b: number, diff: number }[], onlyA: string[], onlyB: string[], both: string[] }}
 */
export function sideBySide(a, b) {
  const round = (/** @type {number} */ n) => Math.round(n * 10) / 10;
  return {
    stats: Object.keys(a.stats).map(id => ({ id, a: a.stats[id] ?? 0, b: b.stats[id] ?? 0, diff: round((b.stats[id] ?? 0) - (a.stats[id] ?? 0)) })),
    onlyA: a.skills.filter(x => !b.skills.includes(x)), onlyB: b.skills.filter(x => !a.skills.includes(x)), both: a.skills.filter(x => b.skills.includes(x)),
  };
}
