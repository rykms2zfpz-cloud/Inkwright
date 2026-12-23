// The universe for Studio (Builders M16a, ADR 062): the places of the offline map, turned from flat maps into space. No DOM here,
// so it can be tested alone. Each place says where its middle is and how big it is, both measured in the radius of the place
// around it, so numbers stay small from the whole universe down to one tower. Unreal's axes: z is up, y is right of x.
import { AU } from './worldMap.js';

/** @typedef {[number, number, number]} Vec */
const add = (/** @type {Vec} */ a, /** @type {Vec} */ b, k = 1) => /** @type {Vec} */ (a.map((v, i) => v + b[i] * k));
const long = (/** @type {Vec} */ a) => Math.hypot(...a);
const unit = (/** @type {Vec} */ a) => /** @type {Vec} */ (a.map(v => v / long(a)));
const tidy = (/** @type {number[]} */ a) => a.map(v => Number(v.toPrecision(12)));

/** Which way up, east and north are at a spot of a globe. @param {Vec} up */
function compass(up) {
  const flat = Math.hypot(up[0], up[1]), east = /** @type {Vec} */ (flat < 1e-9 ? [0, 1, 0] : [up[1] / flat, -up[0] / flat, 0]);   // unreal's y is right of x, so east runs against the longitude
  const north = add([0, 0, 1], up, -up[2]);
  return { up, east, north: long(north) < 1e-9 ? /** @type {Vec} */ ([-1, 0, 0]) : unit(north) };
}
/** A flat map seen from above: right is y, up the page is x. */
const FLAT = { up: /** @type {Vec} */ ([0, 0, 1]), east: /** @type {Vec} */ ([0, 1, 0]), north: /** @type {Vec} */ ([1, 0, 0]) };

/** From a planet's map (-1 to 1 across, half of that up and down) to a direction from its middle. @param {number} x @param {number} y @param {number} [spin] how far the planet has turned @returns {Vec} */
export function globe(x, y, spin = 0) {
  const lon = x * Math.PI - spin, lat = -y * Math.PI;
  return [Math.cos(lat) * Math.cos(lon), -Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}

/** Where the light comes from when a place has no sun; the same as in studio/Content/Python/universe.py. */
const NO_SUN = /** @type {Vec} */ ([-0.7, -0.5, 0.45]);
/** What time it is on a planet is anyone's guess, so it is late morning where the story happens. @param {any[]} places @param {number} i @param {Vec} at from its sun */
function morning(places, i, at) {
  const land = places.find(p => p.up === i && p.sure && p.scale === 'region') || places[i].names?.[0];   // or the first state
  if (!land) return 0;
  const there = globe(land.x, land.y), light = places[places[i].up]?.orbits ? at.map(v => -v) : NO_SUN;
  return Math.atan2(light[1], light[0]) - Math.atan2(there[1], there[0]) - 0.6;
}

/**
 * Where places stand in space. @param {any[]} places from `gather`, parents first
 * @returns {{ at: number[], size: number, km: number | null, up: number[], east: number[], north: number[], shape: 'globe' | 'disc' | 'tile' | 'ball' | 'spot', spin: number, spots: { name: string, at: number[], big: boolean }[] }[]}
 */
export function space(places) {
  /** @type {any[]} */
  const out = [];
  places.forEach((p, i) => {
    const over = places[p.up], around = out[p.up], ground = p.scale === 'body' && !!p.pics, shape = ground ? (p.round ? 'disc' : 'globe') : p.scale === 'region' ? 'tile' : p.scale === 'body' ? 'ball' : 'spot';
    let at = /** @type {Vec} */ ([0, 0, 0]), size = 1, way = FLAT;
    if (around) {
      size = p.r;
      if (around.shape === 'globe' && p.sure) { at = globe(p.x, p.y, around.spin); way = compass(at); size = p.r * Math.PI; }   // the map is half the way around wide
      else if (around.shape === 'globe') { at = globe(i * 0.13 % 2 - 1, -0.1); at = /** @type {Vec} */ (at.map(v => v * 1.4)); size = Math.min(0.05, p.r * Math.PI); }   // no map says where: it floats beside the planet
      else if (around.shape === 'tile' && around.onGlobe) { const s = onTile(around, p.x, p.y); at = s.at; way = s.way; }
      else if (over.scale === 'universe') at = [0, p.x, -p.y];   // heavens above, hells below
      else { at = add(add([0, 0, 0], around.way.east, p.x), around.way.north, -p.y); way = around.way; }
      if (shape === 'globe' && p.km && over.km) size /= Math.PI;
      if (!(size > 0)) size = 1e-3;
    }
    /** @type {any} */
    const me = { shape, size, way, spin: shape === 'globe' ? morning(places, i, at) : 0, onGlobe: around?.shape === 'globe' ? p.sure : !!around?.onGlobe };
    const spots = (p.names || []).map((/** @type {any} */ n) => ({ name: n.name, big: !!n.big || n.tier === 'city', at: tidy(shape === 'globe' ? globe(n.x, n.y, me.spin) : shape === 'tile' && me.onGlobe ? onTile(me, n.x, n.y).at : add(add([0, 0, 0], way.east, n.x), way.north, -n.y)) }));
    out.push({ ...me, at: tidy(at), km: p.km ? (shape === 'globe' ? p.km / Math.PI : p.km) : null, up: tidy(way.up), east: tidy(way.east), north: tidy(way.north), spots });
  });
  return out.map(({ way: _w, onGlobe: _g, ...rest }) => rest);
}

/** A spot of a region's map on the bent ground, measured from the region's middle. @param {any} tile @param {number} x @param {number} y */
function onTile(tile, x, y) {
  const { up, east, north } = tile.way, to = unit(add(add(up, east, x * tile.size), north, -y * tile.size));
  return { at: /** @type {Vec} */ (add(to, up, -1).map((/** @type {number} */ v) => v / tile.size)), way: compass(to) };
}

/** How big a sun is, in the radius of its star system: brighter suns are larger. @param {number} bright 1 is the Sun @param {number} km half the system's width */
export const sunSize = (bright, km) => 0.00465 * AU * Math.max(0.2, bright) ** 0.23 / km;

/** The file Studio reads. @param {string} title @param {{ places: any[], stops: number[] }} made */
export function studioWorld(title, { places, stops }) {
  const at = space(places);
  return { version: 1, title, stops, places: places.map((p, i) => ({
    id: p.id, over: p.up, name: p.name, what: p.what, scale: p.scale, ...at[i], tall: p.tall, colour: p.colour, laws: p.laws, ways: p.ways, story: p.canon || stops.includes(i),
    pics: Object.keys(p.pics || {}), ...(p.stars ? { stars: p.stars, clouds: p.clouds } : {}), ...(p.orbits ? { sun: { colour: p.sun, size: sunSize(p.bright ?? 1, p.km) }, orbits: p.orbits.map((/** @type {any} */ o) => ({ r: o.r, turn: o.turn, belt: !!o.belt, name: o.name || '', colour: o.colour || '' })) } : {}) })) };
}
