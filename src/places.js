/**
 * Where the entry of an open form stands now. A form keeps the entry it was opened with (`was`), because its place in the
 * list can change while it is open: another entry removed, moved, or brought back by Undo. An entry that is gone, or a new
 * one (`was` is null), stands after the last: saving adds it and never overwrites another.
 * @param {any[]} list @param {any} was @param {number} i where it stood when the form opened
 */
export function placeOf(list, was, i) {
  if (!was) return list.length;
  const like = JSON.stringify(was), same = (/** @type {any} */ x) => JSON.stringify(x) === like;
  if (i < list.length && same(list[i])) return i;
  const at = list.findIndex(same);
  return at < 0 ? list.length : at;
}
