// How far two places are apart and how long the way takes (Builders M17 item 25, ADR 084). Distances come from the maps: towns
// on a region's map, regions on their planet, planets on their orbits, star systems in their galaxy. What the maps don't
// say is "unknown", never a guess.
const G = require('./regions.cjs');
const S = require('./space.cjs');
const W = require('./store.cjs');
const { read } = require('./path.cjs');
const { frame, W: WIDE, H: HIGH } = require('./region.cjs');

const EARTH = 6371;
/** Half the width of a galaxy in light-years. */
const RIM = (/** @type {string} */ type) => (type === 'dwarf-galaxy' ? 5000 : 50000);
/** Ways to travel, with what is usual in a day. `any`: works between worlds without a way of its own. */
const METHODS = /** @type {{ id: string, name: string, km?: number, au?: number, ly?: number, ftl?: boolean, any?: boolean }[]} */ ([
  { id: 'foot', name: 'on foot', km: 30 }, { id: 'horse', name: 'on horseback', km: 50 }, { id: 'wagon', name: 'by wagon', km: 25 },
  { id: 'river-boat', name: 'by river boat', km: 60 }, { id: 'ship', name: 'by sailing ship', km: 180 },
  { id: 'flying-mount', name: 'on a flying mount', km: 500 }, { id: 'airship', name: 'by airship', km: 1200 },
  { id: 'car', name: 'by car', km: 700 }, { id: 'train', name: 'by train', km: 1200 }, { id: 'plane', name: 'by plane', km: 15000 },
  { id: 'spaceship', name: 'by spaceship', km: 300000, au: 0.05 }, { id: 'starship', name: 'by starship, faster than light', km: 300000, au: 1000, ly: 50, ftl: true },
  { id: 'gate', name: 'through a gate or by teleport', any: true },
]);

/** From a place up to the universe. @param {Map<string, any>} by @param {string} id */
function line(by, id) {
  /** @type {any[]} */
  const out = [];
  for (let n = by.get(id); n && !out.includes(n); n = by.get(n.parent)) out.push(n);
  return out;
}

/** The planes to go through, by the ways between them, or null. @param {any[]} nodes @param {string} a @param {string} b @returns {{ to: string, via: string }[] | null} */
function wayBetween(nodes, a, b) {
  /** @type {Map<string, { to: string, via: string }[]>} */
  const seen = new Map([[a, []]]), todo = [a];
  for (let at = todo.shift(); at; at = todo.shift()) {
    if (at === b) return seen.get(at) || [];
    const here = at, next = nodes.flatMap(n => (n.links || []).flatMap((/** @type {any} */ l) => (n.id === here ? [{ to: l.to, via: l.via }] : l.to === here && l.twoWay !== false ? [{ to: n.id, via: l.via }] : [])));
    for (const s of next) if (!seen.has(s.to)) { seen.set(s.to, [...(seen.get(here) || []), s]); todo.push(s.to); }
  }
  return null;
}

/**
 * The distance between two places of the novel.
 * @param {any} novel @param {any[]} nodes @param {string} a @param {string} b @param {any} lib
 * @returns {Promise<{ kind: 'here' | 'ground' | 'orbit' | 'stars' | 'planes' | 'unknown', km?: number, au?: number, ly?: number, way?: { to: string, via: string }[] | null, why?: string }>}
 */
async function distance(novel, nodes, a, b, lib) {
  const by = new Map(nodes.map(n => [n.id, n])), la = line(by, a), lb = line(by, b), at = (/** @type {any[]} */ l, /** @type {string} */ s) => l.find(n => n.scale === s);
  if (a === b || la.some(n => n.id === b) || lb.some(n => n.id === a)) return { kind: 'here' };
  const pa = at(la, 'plane'), pb = at(lb, 'plane');
  if (pa && pb && pa !== pb) return { kind: 'planes', way: wayBetween(nodes, pa.id, pb.id) };
  const ra = at(la, 'region'), rb = at(lb, 'region'), ba = at(la, 'body'), bb = at(lb, 'body');
  const spot = async (/** @type {any[]} */ l, /** @type {any} */ region) => {
    if (!region) return null;
    const { map } = await G.view(novel, region.id, lib), town = at(l, 'settlement');
    if (!map) return null;
    const t = town ? map.towns.find((/** @type {any} */ x) => x.id === town.id) : { x: (map.w || WIDE) / 2, y: (map.h || HIGH) / 2 };
    return t ? { x: (t.x - (map.w || WIDE) / 2) / (map.w || WIDE) * map.km, y: ((map.h || HIGH) / 2 - t.y) / (map.w || WIDE) * map.km, at: map.at } : null;   // km right and up of the middle
  };
  if (ra && ra === rb) {
    const p = await spot(la, ra), q = await spot(lb, rb);
    return p && q ? { kind: 'ground', km: Math.hypot(p.x - q.x, p.y - q.y) } : { kind: 'unknown', why: 'one of them has no spot on the region’s map' };
  }
  if (ba && ba === bb) {
    const p = await spot(la, ra), q = await spot(lb, rb);
    if (!p?.at || !q?.at) return { kind: 'unknown', why: 'one of them is not on a region map of this planet' };
    const way = (/** @type {{ x: number, y: number, at: any }} */ s) => { const f = frame(s.at), d = f.c.map((v, i) => v + (f.e[i] || 0) * s.x / EARTH + (f.n[i] || 0) * s.y / EARTH), len = Math.hypot(...d); return d.map(v => v / len); };
    const u = way(p), v = way(q), dot = u.reduce((s, x, i) => s + x * (v[i] || 0), 0);
    return { kind: 'ground', km: Math.acos(Math.max(-1, Math.min(1, dot))) * EARTH };
  }
  const sa = at(la, 'system'), sb = at(lb, 'system');
  if (sa && sa === sb && ba && bb) {
    const sys = S.make(sa.generator, { seed: sa.seed, star: lib.celestial.get(sa.template) || lib.celestial.get('yellow-dwarf') });
    const { orbits } = S.settle(sys, nodes.filter(n => n.parent === sa.id && n.scale === 'body'), lib), of = (/** @type {any} */ x) => orbits.find(o => o.body === x.id)?.au;
    const p = of(ba), q = of(bb);
    return p && q ? { kind: 'orbit', au: Math.abs(p - q) } : { kind: 'unknown', why: 'one of them has no orbit' };   // at their closest, so nothing is called impossible that isn't
  }
  const ga = at(la, 'galaxy');
  if (sa && sb && sa !== sb && ga && ga === at(lb, 'galaxy')) {
    const g = S.make(ga.generator, { seed: ga.seed, type: (lib.celestial.get(ga.template) || lib.celestial.get('spiral-galaxy')).id }), kids = nodes.filter(n => n.parent === ga.id);
    const on = require('./store.cjs').spots(kids), of = (/** @type {any[]} */ l) => g.places[on.get(kids.find(k => l.includes(k))?.id) ?? -1], p = of(la), q = of(lb);
    if (p && q && p !== q) return { kind: 'stars', ly: Math.hypot(p[0] - q[0], p[1] - q[1]) * RIM(ga.template) };
  }
  return { kind: 'unknown', why: 'the maps don’t say how far apart they are' };
}

const round = (/** @type {number} */ n) => (n >= 100 ? Number(n.toPrecision(2)) : n >= 10 ? Math.round(n) : Math.round(n * 10) / 10).toLocaleString('en');
/** "12 days", "3 months", "5 hours". @param {number} d */
function long(d) {
  const [n, unit] = d < 0.9 ? [Math.max(1, Math.round(d * 24)), 'hour'] : d < 60 ? [Math.round(d), 'day'] : d < 700 ? [Math.round(d / 30), 'month'] : [Math.round(d / 365), 'year'];
  return `${n.toLocaleString('en')} ${unit}${n === 1 ? '' : 's'}`;
}

/**
 * The way from one stop to the next: what it is, how long it takes, and what can't be. A step inside a place takes no time.
 * @param {{ d: Awaited<ReturnType<typeof distance>>, method: string, days: number | undefined, gap: number, laws: string[], name: (id: string) => string }} o
 *   days: what the story gives; gap: whole chapters between the two stops
 * @returns {{ text: string, days: number | null, warn: string | null }}
 */
function leg({ d, method, days, gap, laws, name }) {
  const m = METHODS.find(x => x.id === method);
  if (d.kind === 'here') return { text: 'In the same place.', days: 0, warn: null };
  if (d.kind === 'unknown') return { text: `Distance unknown: ${d.why}.`, days: null, warn: null };
  if (d.kind === 'planes') {
    if (!d.way) return { text: 'Another plane.', days: null, warn: m?.any ? null : 'No way leads from the one plane to the other. Add a way out on the Universe page, or travel through a gate.' };
    return { text: `Another plane, by way of ${d.way.map(s => `${s.via} to ${name(s.to)}`).join(', then ')}.`, days: null, warn: null };
  }
  const far = d.km != null ? `About ${round(d.km)} km` : d.au != null ? `At least ${round(d.au)} times the way from the Earth to the Sun` : `About ${round(d.ly || 0)} light-years`;
  if (!m) return { text: `${far}.`, days: null, warn: null };
  if (m.any) return { text: `${far}, ${m.name}: at once.`, days: 0, warn: null };
  const per = d.km != null ? m.km : d.au != null ? m.au : m.ly, size = d.km ?? d.au ?? d.ly ?? 0;
  if (!per) return { text: `${far}.`, days: null, warn: `Nobody gets there ${m.name}: ${d.km != null ? 'it can’t land' : d.au != null ? 'it is another planet' : 'it is another star'}.` };
  if (m.ftl && d.km == null && laws.includes('speed-of-light-limit')) return { text: `${far}.`, days: null, warn: 'Nothing travels faster than light here: the law “Speed of light limit” holds. Use a gate, or switch the law off.' };
  const need = size / per, text = `${far}, ${m.name}: about ${long(need)}.`;
  if (days != null && need > 1 && days < need * 0.8) return { text, days: need, warn: `The way takes about ${long(need)} ${m.name}, and the story gives it ${long(days)}.` };
  if (days == null && gap <= 0 && need > 3) return { text, days: need, warn: `No chapter lies between, but the way takes about ${long(need)} ${m.name}. Say how many days pass, or pick a faster way.` };
  return { text, days: need, warn: null };
}

/** The ids of the laws that hold at a place. @param {any[]} nodes @param {string} id @param {any} lib */
const lawIds = (nodes, id, lib) => W.lawsAt(nodes, id, lib).laws.map(l => l.id);

/** The last chapter of a stop. @param {any} s */
const end = s => Math.max(s.from ?? 0, s.to ?? s.from ?? 0);

/**
 * The path with what the maps and the roadmap say about it: `legs[i]` is the way to stop i, `notes[i]` what doesn't fit there.
 * @param {any} novel @param {any} lib
 */
async function pathView(novel, lib) {
  const { who, stops, problem } = read(novel), { nodes } = W.list(novel), by = new Map(nodes.map(n => [n.id, n]));
  const chapters = novel.chapters().map((/** @type {any} */ c) => c.path), map = novel.load('roadmap.json', null) || {};
  const events = (map.nodes || []).filter((/** @type {any} */ n) => n?.kind === 'event' && !n.proposed && n.title).map((/** @type {any} */ n) => ({ id: String(n.id), title: String(n.title), chapter: n.chapter ? chapters.indexOf(n.chapter) + 1 : 0 }));
  const legs = [], notes = [];
  for (const [i, s] of stops.entries()) {
    const before = stops[i - 1], here = by.get(s.place), was = by.get(before?.place);
    /** @type {string[]} */
    const says = [];
    if (s.place && !here) says.push('This place is no longer on the Universe page.');
    if (s.from && s.to && s.to < s.from) says.push('The last chapter comes before the first.');
    if (before && s.from && end(before) > s.from) says.push(`Stop ${i} ends in chapter ${end(before)}, after this one begins.`);
    for (const id of s.events) { const e = events.find((/** @type {any} */ x) => x.id === id); if (e?.chapter && s.from && (e.chapter < s.from || e.chapter > end(s))) says.push(`“${e.title}” happens in chapter ${e.chapter}, outside this stop.`); }
    notes.push(says);
    if (!here || !was) { legs.push(null); continue; }
    const d = await distance(novel, nodes, was.id, here.id, lib);
    legs.push(leg({ d, method: s.method, days: s.days, gap: s.from && end(before) ? s.from - end(before) - 1 : 1, laws: lawIds(nodes, was.id, lib), name: id => by.get(id)?.name || id }));
  }
  return { who, stops, legs, notes, problem, events, chapters: chapters.length, methods: METHODS.map(m => ({ id: m.id, name: m.name })) };
}

module.exports = { METHODS, RIM, distance, leg, pathView };
