// One chapter of the stat history: the numbers before and after it, and beside them a "what if" (ADR 136).

/** @typedef {string | number | undefined} Value */
/** @typedef {{ name: string, stats: string[], rows: { chapter: number, values: Record<string, string | number>, changed: string[], note?: string }[] }} Person */

const diff = (/** @type {Value} */ a, /** @type {Value} */ b) => (typeof a === 'number' && typeof b === 'number' ? Math.round((b - a) * 100) / 100 : null);

/**
 * @param {Person[]} real @param {Person[] | null} alt the same people with the imagined changes @param {number} chapter 0 is the start
 * @param {boolean} [every] also numbers that did not change
 * @returns {{ name: string, rows: { stat: string, before: Value, after: Value, diff: number | null, changed: boolean, what?: Value }[] }[]}
 */
export function stepOf(real, alt, chapter, every = false) {
  return (alt || real).map(q => {
    const p = real.find(x => x.name === q.name) || q, i = p.rows.findIndex(r => r.chapter === chapter), now = p.rows[i], was = p.rows[i - 1], then = alt && q.rows.find(r => r.chapter === chapter);
    const rows = !now ? [] : q.stats.map(stat => {
      const before = was?.values[stat], after = now.values[stat], what = then ? then.values[stat] : after;
      return { stat, before, after, diff: diff(before, after), changed: now.changed.includes(stat), ...(what !== after ? { what } : {}) };
    }).filter(r => r.changed || 'what' in r || ((every || chapter === 0) && r.after !== undefined));
    return { name: q.name, rows };
  }).filter(p => p.rows.length);
}
