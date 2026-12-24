// The short messages at the bottom of the window. Ordinary ones leave by themselves. Errors (and the kind
// 'keep') stay until they are closed, so a second message can't take away the reason why something did not work.

export const MOST = 4;            // shown at once
export const SHOWN_FOR = 3500;    // an ordinary message, in milliseconds

/** @typedef {{ id: number, msg: string, kind: string, count: number, earlier: number }} Toast `earlier`: older ones that would have stayed and had to make room for this one */

export const stays = (/** @type {{ kind: string }} */ t) => t.kind === 'error' || t.kind === 'keep';

/**
 * The list with one more message, the newest last. The same message again only counts up.
 * When there are too many, the oldest ordinary one goes; one that stays only goes for another that stays, and is then counted.
 * @param {Toast[]} list @param {{ id: number, msg: unknown, kind?: string }} t @returns {Toast[]}
 */
export function add(list, { id, msg, kind = 'info' }) {
  const text = String(msg ?? '');
  if (list.some(t => t.msg === text && t.kind === kind)) return list.map(t => (t.msg === text && t.kind === kind ? { ...t, count: t.count + 1 } : t));
  const next = [...list, { id, msg: text, kind, count: 1, earlier: 0 }];
  while (next.length > MOST) {
    const ordinary = next.findIndex((t, i) => !stays(t) && i < next.length - 1);
    if (ordinary >= 0) { next.splice(ordinary, 1); continue; }
    if (!stays(next[next.length - 1])) break;   // all others stay, and this one leaves by itself in a moment
    const [gone, oldest] = next.splice(0, 2);
    next.unshift({ ...oldest, earlier: oldest.earlier + gone.earlier + 1 });
  }
  return next;
}

/** @param {Toast[]} list @param {number} id */
export const drop = (list, id) => list.filter(t => t.id !== id);

/** What a message says, with how often it came. @param {Toast} t */
export const textOf = t => `${t.msg}${t.count > 1 ? ` (${t.count})` : ''}`;
