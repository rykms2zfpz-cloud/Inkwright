// The story graph of a long book (ADR 142): chapters folded into their arcs, and what of it is on screen. Pure.

/** @typedef {{ id: string, kind: string, title: string, words?: number, [k: string]: any }} Node */
/** @typedef {{ from: string, to: string, kind: string, weight?: number, [k: string]: any }} Link */

/**
 * @param {Node[]} nodes @param {Link[]} links @param {{ arc: number, name: string, from: number, to: number }[]} arcs chapters count from 1 in the book's order
 * @param {Set<string>} open the arcs that show their chapters
 * @returns {{ nodes: Node[], links: Link[], at: (id: string | null) => string | null }} at: the point that stands for an entry now
 */
export function fold(nodes, links, arcs, open) {
  /** @type {Map<string, Node[]>} */
  const groups = new Map();
  /** @type {Map<string, string>} */
  const home = new Map();
  nodes.filter(n => n.kind === 'chapter').forEach((c, i) => {
    const a = arcs.find(x => i + 1 >= x.from && i + 1 <= x.to);
    if (!a) return;
    const id = `arc:${a.arc}`;
    groups.set(id, [...(groups.get(id) || []), c]); home.set(c.id, id);
  });
  for (const [id, list] of groups) if (list.length < 2) { groups.delete(id); home.delete(list[0].id); }
  const names = new Map(arcs.map(a => [`arc:${a.arc}`, a.name]));
  const at = (/** @type {string | null} */ id) => { const arc = home.get(id || ''); return arc && !open.has(arc) ? arc : id; };
  /** @type {Node[]} */
  const out = [];
  for (const n of nodes) {
    const arc = home.get(n.id), list = arc && groups.get(arc);
    if (!arc || !list) out.push(n);
    else if (open.has(arc)) out.push({ ...n, arc });
    else if (list[0] === n) out.push({ id: arc, kind: 'arc', title: names.get(arc) || arc, aliases: [], fields: {}, summary: '', words: list.reduce((s, c) => s + (c.words || 0), 0), chapters: list.map(c => c.id) });
  }
  /** @type {Map<string, Link>} */
  const one = new Map();
  /** @type {Link[]} */
  const lines = [];
  for (const l of links) {
    const from = /** @type {string} */ (at(l.from)), to = /** @type {string} */ (at(l.to));
    if (from === l.from && to === l.to) { lines.push(l); continue; }
    if (from === to) continue;   // inside the arc
    const key = `${from}\n${to}\n${l.kind}`, had = one.get(key);
    if (had) { if (l.weight) had.weight = (had.weight || 0) + l.weight; continue; }
    const line = { ...l, from, to };
    one.set(key, line); lines.push(line);
  }
  return { nodes: out, links: lines, at };
}

/**
 * The part of the map to draw, as [left, top, right, bottom]: the screen and a margin, in steps, so that a small move draws nothing anew.
 * @param {{ x: number, y: number, k: number }} view @param {{ w: number, h: number }} size
 */
export function area({ x, y, k }, { w, h }) {
  const step = 200 / k, down = (/** @type {number} */ v) => (Math.floor(v / step) - 1) * step + 0, up = (/** @type {number} */ v) => (Math.ceil(v / step) + 1) * step + 0;
  return [down((-w / 2 - x) / k), down((-h / 2 - y) / k), up((w / 2 - x) / k), up((h / 2 - y) / k)];
}

/** Whether a point is in it, or a line from `a` to `b` may cross it. @param {number[]} box @param {{ x: number, y: number } | undefined} a @param {{ x: number, y: number } | undefined} [b] */
export const inside = (box, a, b = a) => !!a && !!b && Math.max(a.x, b.x) >= box[0] && Math.min(a.x, b.x) <= box[2] && Math.max(a.y, b.y) >= box[1] && Math.min(a.y, b.y) <= box[3];
