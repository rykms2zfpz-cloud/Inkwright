// What the Universe page (M16, ADR 078) needs besides the stored places: names for the scales, and where the planes
// stand in the picture. No DOM here, so it can be tested alone.

/** The scales, largest first, with a name and what a place of that size usually holds. */
export const SCALES = [
  { id: 'universe', name: 'Universe', next: 'plane' }, { id: 'plane', name: 'Plane or realm', next: 'system' },
  { id: 'galaxy', name: 'Galaxy', next: 'sector' }, { id: 'sector', name: 'Sector', next: 'system' },
  { id: 'system', name: 'Star system', next: 'body' }, { id: 'body', name: 'Planet or moon', next: 'region' },
  { id: 'region', name: 'Region', next: 'settlement' }, { id: 'settlement', name: 'Town or settlement', next: 'site' },
  { id: 'site', name: 'Single place', next: '' },
];
export const scaleName = (/** @type {string} */ id) => SCALES.find(s => s.id === id)?.name || id;
/** The scales that fit inside a place. @param {string} scale */
export const inside = scale => SCALES.slice(SCALES.findIndex(s => s.id === scale) + 1);
/** Which celestial types a place can be, by scale. */
export const TYPES = /** @type {Record<string, string[]>} */ ({ galaxy: ['galaxy'], system: ['star', 'remnant'], body: ['planet', 'moon', 'station', 'anomaly'] });

/** The places as rows with their depth, for the list on the left. Children of a closed place are left out. @param {any[]} nodes parents first @param {Set<string>} closed */
export function rows(nodes, closed) {
  /** @type {Map<string, { depth: number, hidden: boolean }>} */
  const at = new Map();
  const kids = new Set(nodes.map(n => n.parent));
  return nodes.flatMap(n => {
    const up = at.get(n.parent), depth = up ? up.depth + 1 : 0, hidden = !!up && (up.hidden || closed.has(n.parent));
    at.set(n.id, { depth, hidden });
    return hidden ? [] : [{ node: n, depth, more: kids.has(n.id) }];
  });
}

const ABOVE = ['heaven'], BELOW = ['hell', 'underworld'];
/**
 * The planes of a universe in rows: heavens above, hells and underworlds below, the rest between in their order.
 * @param {any[]} nodes @param {string} universe @returns {{ nodes: { id: string, name: string, kind: string, inside: number, x: number, y: number }[], edges: { id: string, from: string, to: string, via: string, twoWay: boolean, out: string, in: string }[] }} `out` and `in`: the sides of the boxes a way leaves and enters
 */
export function planeLayout(nodes, universe) {
  const planes = nodes.filter(n => n.parent === universe && n.scale === 'plane');
  const count = (/** @type {string} */ id) => nodes.reduce((k, n) => k + (n.parent === id ? 1 + count(n.id) : 0), 0);
  const row = (/** @type {any} */ p) => (ABOVE.includes(p.kind) ? 0 : BELOW.includes(p.kind) ? 2 : 1);
  const PER = 3, W = 300, H = 190;
  /** @type {any[][]} */
  const lines = [];
  for (const r of [0, 1, 2]) { const all = planes.filter(p => row(p) === r); for (let i = 0; i < all.length; i += PER) lines.push(all.slice(i, i + PER)); }
  const boxes = lines.flatMap((l, y) => l.map((p, x) => ({ id: p.id, name: p.name, kind: p.kind || 'plane', inside: count(p.id), x: (x - (l.length - 1) / 2) * W + (y % 2 ? 40 : 0), y: y * H })));
  const has = new Map(boxes.map(b => [b.id, b]));
  const sides = (/** @type {any} */ a, /** @type {any} */ b) => (a.y < b.y ? ['bottom', 'top'] : a.y > b.y ? ['top', 'bottom'] : a.x < b.x ? ['right', 'left'] : ['left', 'right']);
  return {
    nodes: boxes,
    edges: planes.flatMap(p => p.links.filter((/** @type {any} */ l) => has.has(l.to)).map((/** @type {any} */ l, /** @type {number} */ i) => { const [out = '', into = ''] = sides(has.get(p.id), has.get(l.to)); return { id: `${p.id} ${l.to} ${i}`, from: p.id, to: l.to, via: l.via, twoWay: l.twoWay !== false, out, in: into }; })),
  };
}
