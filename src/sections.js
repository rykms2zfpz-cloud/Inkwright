// Long forms (Settings, the Cast sheet, the power system, laws): which parts are folded, and which part the author is
// reading. Pure; components/Sections.jsx draws it.

/** @typedef {Record<string, string[]>} Folds the folded parts of each page; an open part is not listed */

/** What was kept, or nothing when it cannot be read. @param {string | null} text @returns {Folds} */
export function readFolds(text) {
  try {
    const v = JSON.parse(text || '{}');
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter(([, ids]) => Array.isArray(ids)).map(([page, ids]) => [page, ids.filter((/** @type {any} */ x) => typeof x === 'string')]));
  } catch { return {}; }   // a damaged list only means that every part is open
}

/** @param {Folds} folds @param {string} page @param {string[]} ids @param {boolean} folded @returns {Folds} */
export function withFolds(folds, page, ids, folded) {
  const rest = (folds[page] || []).filter(x => !ids.includes(x)), next = folded ? [...rest, ...ids] : rest;
  const { [page]: _old, ...others } = folds;
  return next.length ? { ...others, [page]: next } : others;
}

/**
 * The height in the window at which the author reads: just under the top. On the last screenful it moves down to the
 * bottom, so that short last parts, which can never reach the top, are marked too.
 * @param {number} scrolled how far down the page is @param {number} room how far it can go @param {number} height of the window @param {number} top where a part stands after a jump
 */
export function readingLine(scrolled, room, height, top) {
  const last = Math.min(room, height), left = room - scrolled;
  if (last <= 0 || left >= last) return top;
  return top + (1 - Math.max(0, left) / last) * Math.max(0, height - top);
}

/** The part at that line: the last one that has begun. @param {{ id: string, top: number }[]} places in page order @param {number} line */
export function partAt(places, line) {
  let at = places[0]?.id ?? '';
  for (const p of places) if (p.top <= line + 1) at = p.id;
  return at;
}
