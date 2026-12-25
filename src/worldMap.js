// The offline map (Builders M18 item 29, ADR 086): where every place stands inside the place around it, and the one HTML file
// it all goes into. No DOM here, so it can be tested alone; `worldMapFile.js` draws the pictures.
import { place } from './planetMap.js';
import { planeLayout, scaleName } from './world.js';

export const AU = 149597871, LY = 9.4607e12, EARTH = 6371;
const TOWN = /** @type {Record<string, number>} */ ({ city: 6, town: 3, village: 1.5 });
const r4 = (/** @type {number} */ n) => Number(n.toPrecision(7));

/**
 * Every place with its spot in the place around it. A place reaches from -1 to 1 from left to right, and from -tall to tall from
 * top to bottom; `r` is how wide it is, measured in the place around it. `km`: half its width, null where distances mean nothing.
 * `sure`: false if no map says where it is, so it stands beside the map or in a free spot.
 * @param {any[]} nodes parents first @param {Map<string, any>} seen what the maps say, by place: `{ system?, galaxy?, places?, rim?, region?, disc?, ground? }`
 * @returns {{ id: string, up: number, x: number, y: number, r: number, km: number | null, tall: number, round: boolean, sure: boolean }[]}
 */
export function layout(nodes, seen) {
  const at = new Map(nodes.map((n, i) => [n.id, i])), kids = new Map(nodes.map(n => [n.id, nodes.filter(k => k.parent === n.id)]));
  const orbit = (/** @type {any} */ n) => seen.get(n.parent)?.system?.orbits.find((/** @type {any} */ o) => o.body === n.id);
  const town = (/** @type {any} */ n) => seen.get(n.parent)?.region?.towns.find((/** @type {any} */ t) => t.id === n.id);
  const km = (/** @type {any} */ n) => {
    const s = seen.get(n.id) || {};
    if (n.scale === 'galaxy') return (s.rim || 50000) * LY;
    if (n.scale === 'sector') return 1500 * LY;
    if (n.scale === 'system') return (s.system?.orbits.at(-1)?.au || 30) * 1.15 * AU;
    if (n.scale === 'body') return s.ground ? EARTH * Math.PI : orbit(n)?.radiusKm || EARTH;   // a map shows the way around, not across
    if (n.scale === 'region') return (s.region?.km || 600) / 2;
    return n.scale === 'settlement' ? TOWN[town(n)?.tier] || 2 : n.scale === 'site' ? 0.15 : null;
  };
  const tall = (/** @type {any} */ n) => { const s = seen.get(n.id) || {}; return s.region ? s.region.h / s.region.w : s.ground && !s.disc ? 0.5 : 1; };
  /** @type {Map<string, { x: number, y: number, sure: boolean, r?: number }>} */
  const spots = new Map();
  for (const n of nodes) {
    const inside = kids.get(n.id) || [], s = seen.get(n.id) || {}, own = km(n);
    /** @type {any[]} */
    const free = [];
    const planes = n.scale === 'universe' ? planeLayout(nodes, n.id).nodes : [], wide = Math.max(1, ...planes.map(p => Math.abs(p.x)), ...planes.map(p => Math.abs(p.y)));
    const mid = planes.length ? (Math.min(...planes.map(p => p.y)) + Math.max(...planes.map(p => p.y))) / 2 : 0;
    inside.forEach(k => {
      const o = orbit(k), t = town(k), g = s.places?.find((/** @type {any} */ x) => x.id === k.id)?.at, a = seen.get(k.id)?.region?.at, p = planes.find(x => x.id === k.id);
      if (o && own) spots.set(k.id, { x: Math.cos(o.turn * 2 * Math.PI) * o.au * AU / own, y: Math.sin(o.turn * 2 * Math.PI) * o.au * AU / own, sure: true });
      else if (g) spots.set(k.id, { x: g[0], y: -g[1], sure: true });
      else if (t) spots.set(k.id, { x: t.x / s.region.w * 2 - 1, y: (t.y / s.region.h * 2 - 1) * tall(n), sure: true });
      else if (a && s.ground) {
        const lat = a.lat * Math.PI / 180, lon = a.lon * Math.PI / 180, [u, v] = place(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon), s.disc);
        spots.set(k.id, { x: u * 2 - 1, y: (v * 2 - 1) * tall(n), sure: true });
      } else if (p) spots.set(k.id, { x: p.x / wide * 0.75, y: (p.y - mid) / wide * 0.75, r: Math.min(0.3, 95 / wide * 0.75), sure: true });
      else free.push(k);
    });
    const map = s.system || s.galaxy || s.ground || s.region, cols = map ? 8 : Math.ceil(Math.sqrt(free.length)), cell = (planes.length ? 0.5 : 1.5) / cols;
    free.forEach((k, i) => spots.set(k.id, map ? { x: -0.9 + (i % cols) * 0.25, y: tall(n) + 0.15 + Math.floor(i / cols) * 0.25, sure: false }
      : { x: (i % cols - (cols - 1) / 2) * cell, y: (Math.floor(i / cols) - (Math.ceil(free.length / cols) - 1) / 2) * cell, r: cell * 0.36, sure: own === null }));
  }
  return nodes.map(n => {
    const p = spots.get(n.id) || { x: 0, y: 0, sure: true }, mine = km(n), around = nodes[at.get(n.parent) ?? -1], out = around ? km(around) : null;
    const r = mine && out ? Math.min(p.sure ? 0.6 : 0.1, mine / out) : p.r ?? 0.1;
    return { id: n.id, up: at.get(n.parent) ?? -1, x: r4(p.x), y: r4(p.y), r: r4(r), km: mine, tall: tall(n), round: !seen.get(n.id)?.region && !(seen.get(n.id)?.ground && !seen.get(n.id)?.disc), sure: p.sure };
  });
}

/** In words, when the story is somewhere. @param {number} [from] @param {number} [to] */
export const whenOf = (from, to) => (from ? (to && to > from ? `Chapters ${from} to ${to}` : `Chapter ${from}`) : 'On the path');

/** What the panel says about a place. @param {any} n @param {any} o `{ type, laws, lives, stops }` */
export function facts(n, { type, laws, lives, stops }) {
  const chapters = stops.map((/** @type {any} */ s) => ({ when: whenOf(s.from, s.to), goal: s.goal || '' }));
  return { name: n.name, what: [scaleName(n.scale), type || n.kind].filter(Boolean).join(' · '), canon: n.canon, notes: n.notes, laws, lives, chapters, ideas: (n.hooks || []).map((/** @type {any} */ h) => ({ title: h.title, text: h.text })) };
}

/**
 * The map for readers (ADR 138): the places they know, and what is around them without its name. Only what is written down here
 * goes along: no notes, ideas, laws, peoples, roads or ways, and nothing a later version of the map may add.
 * @param {{ places: any[] }} data everything, from `gather` @param {Set<string>} keep ids @param {{ place: string, from?: number, to?: number }[]} path @param {number} upTo
 */
export function forReaders({ places }, keep, path, upTo) {
  const on = new Set();
  places.forEach((p, i) => { if (keep.has(p.id)) for (let k = i; k >= 0; k = places[k].up) on.add(k); });
  if (!on.size) throw new Error('Readers know no place of your universe yet, so there is nothing to show.');
  const old = [...on].sort((a, b) => a - b), at = new Map(old.map((i, k) => [i, k])), stops = path.filter(s => s.from && s.from <= upTo && keep.has(s.place));
  const spot = (/** @type {string} */ id) => at.get(places.findIndex(p => p.id === id));
  return {
    places: old.map(i => {
      const p = places[i], kids = old.filter(k => places[k].up === i).map(k => Math.hypot(places[k].x, places[k].y));
      return { up: at.get(p.up) ?? -1, x: p.x, y: p.y, r: p.r, km: p.km, tall: p.tall, round: p.round, sure: p.sure, scale: p.scale, colour: p.colour, name: keep.has(p.id) ? p.name : scaleName(p.scale), what: scaleName(p.scale),
        canon: false, notes: '', laws: [], lives: [], ideas: [], ways: [], names: [], chapters: stops.filter(s => s.place === p.id).map(s => ({ when: whenOf(s.from, Math.min(s.to || 0, upTo)), goal: '' })),
        ...(p.pics?.land ? { pics: { land: p.pics.land } } : {}), ...(p.lines ? { lines: p.lines.filter((/** @type {any} */ l) => l.kind === 'river').map((/** @type {any} */ l) => ({ kind: l.kind, w: l.w, at: l.at })) } : {}),
        ...(p.orbits ? { sun: p.sun, warm: p.warm, orbits: p.orbits.filter((/** @type {any} */ o) => !o.belt && kids.some(d => Math.abs(d - o.r) < 1e-3)).map((/** @type {any} */ o) => ({ r: o.r, turn: o.turn, belt: false })) } : {}) };
    }),
    stops: stops.map(s => spot(s.place)), when: stops.map(s => s.from),
  };
}

const esc = (/** @type {string} */ t) => t.replace(/[&<>"]/g, c => /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] || c);
/** One file that needs nothing else: its own rule forbids every request. @param {{ title: string, data: any, viewer: string, css: string }} o */
export function mapFile({ title, data, viewer, css }) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width"><title>${esc(title)}</title><style>${css}</style></head>
<body><canvas id="map" tabindex="0" role="img" aria-label="Map. The list of places on the left leads to each of them."></canvas>
<script type="application/json" id="data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
<script>${viewer}</script></body></html>`;
}
