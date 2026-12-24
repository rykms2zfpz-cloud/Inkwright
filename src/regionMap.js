// Drawing a region's map (M16 item 22, ADR 081): the ground with light on the hills, and where the names go. No DOM here.
import { HEIGHT, hex } from './planetMap.js';

const WATER = [63, 127, 192];
/** The colour of a state that brings none of its own. @param {number} i */
export const stateColour = i => { const h = (i * 137.5) % 360, f = (/** @type {number} */ n) => { const k = (n + h / 30) % 12; return Math.round(255 * (0.55 - 0.3 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return `#${[f(0), f(8), f(4)].map(x => x.toString(16).padStart(2, '0')).join('')}`; };

/**
 * Paints the ground into RGBA pixels, `zoom` pixels per step of the grid. @param {any} m the map @param {any[]} biomes @param {'biome' | 'height'} layer @param {boolean} states tint the states and draw their borders
 * @param {Uint8ClampedArray} out @param {number} zoom
 */
export function paintRegion(m, biomes, layer, states, out, zoom) {
  const { w, h, elevation: e } = m, of = biomes.map(b => hex(b.colour)), tint = m.states?.map((/** @type {any} */ s, /** @type {number} */ i) => hex(s.colour || stateColour(s.k ?? i))), W = w * zoom;
  const deep = biomes.findIndex(b => b.id === 'deep-ocean'), shallow = biomes.findIndex(b => b.id === 'coastal-sea');
  for (let y = 0; y < h * zoom; y++) for (let x = 0; x < W; x++) {
    const gx = Math.max(0, Math.min(w - 1.001, (x + 0.5) / zoom - 0.5)), gy = Math.max(0, Math.min(h - 1.001, (y + 0.5) / zoom - 0.5)), X = Math.floor(gx), Y = Math.floor(gy), a = gx - X, b = gy - Y;
    const i = Y * w + X, [p, q, r, s] = [e[i], e[i + 1], e[i + w], e[i + w + 1]], v = (p * (1 - a) + q * a) * (1 - b) + (r * (1 - a) + s * a) * b;
    let n = Math.min(h - 1, Math.floor((y + 0.5) / zoom)) * w + Math.min(w - 1, Math.floor((x + 0.5) / zoom));
    if ((e[n] >= 0) !== (v >= 0)) { const side = [i, i + 1, i + w, i + w + 1].find(j => (e[j] >= 0) === (v >= 0)); if (side !== undefined) n = side; }   // the smooth coast decides, not the step
    let c = layer === 'height' ? HEIGHT(v) : m.lake?.[n] ? WATER : of[m.biome[n]];
    if (layer === 'biome' && v < 0 && (m.biome[n] === deep || m.biome[n] === shallow)) { const t = Math.min(1, -v * 4.5); c = of[shallow].map((k, j) => k + (of[deep][j] - k) * t); }
    const slope = (q - p) * (1 - b) + (s - r) * b + ((r - p) * (1 - a) + (s - q) * a), light = v < 0 || m.lake?.[n] ? 1 : Math.max(0.62, Math.min(1.35, 1 - slope * -8));
    if (states && v >= 0 && m.state?.[n]) {
      const t = tint[m.state[n] - 1], line = [n + 1, n - 1, n + w, n - w].some(j => j >= 0 && j < e.length && e[j] >= 0 && m.state[j] !== m.state[n]);
      c = c.map((k, j) => k * (line ? 0.15 : 0.62) + t[j] * (line ? 0.65 : 0.38));
    }
    const o = (y * W + x) * 4;
    out[o] = c[0] * light; out[o + 1] = c[1] * light; out[o + 2] = c[2] * light; out[o + 3] = 255;
  }
}

const SIZE = /** @type {Record<string, number>} */ ({ city: 7, town: 5.6, village: 4.4 });
/**
 * Which names fit on the map, the largest towns first: beside the town, right or left, never over another name.
 * @param {any[]} towns @param {number} w @param {number} h @returns {Map<number, { x: number, y: number, size: number, anchor: 'start' | 'end' }>} by the key of the town
 */
export function labels(towns, w, h) {
  /** @type {[number, number, number, number][]} */
  const full = towns.map(t => [t.x - 1.5, t.y - 1.5, t.x + 1.5, t.y + 1.5]), out = new Map();
  for (const t of [...towns].sort((a, b) => Number(!!b.id) - Number(!!a.id) || Number(!!b.capital) - Number(!!a.capital) || b.population - a.population)) {
    const size = SIZE[t.tier] || 5, long = t.name.length * size * 0.56;
    for (const anchor of /** @type {const} */ (['start', 'end'])) {
      const x = anchor === 'start' ? t.x + 3 : t.x - 3, box = /** @type {[number, number, number, number]} */ ([anchor === 'start' ? x : x - long, t.y - size * 0.6, anchor === 'start' ? x + long : x, t.y + size * 0.55]);
      if (box[0] < 0 || box[2] > w || box[1] < 0 || box[3] > h || full.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1] && !(b[0] === t.x - 1.5 && b[1] === t.y - 1.5))) continue;
      full.push(box); out.set(t.key, { x, y: t.y + size * 0.33, size, anchor });
      break;
    }
  }
  return out;
}

/**
 * The main character's path on a region, up to a chapter (null: all of it). A stop inside a town counts as the town; a line is
 * drawn only between two stops that follow each other here. @param {any} m the map @param {string} region @param {any[]} nodes @param {any[]} stops @param {number | null} upTo
 * @returns {{ towns: { key: number, name: string, x: number, y: number, when: number[] }[], lines: number[][][], last: number }} last: the last chapter the path names
 */
export function pathOn(m, region, nodes, stops, upTo) {
  const by = new Map(nodes.map(n => [n.id, n])), towns = new Map();
  /** @type {number[][][]} */
  const lines = [];
  const townOf = (/** @type {string} */ id) => { for (let n = by.get(id); n; n = by.get(n.parent)) if (n.parent === region) return m.towns.find((/** @type {any} */ t) => t.id === n.id); };
  let before = /** @type {any} */ (null);
  for (const s of stops) {
    if (upTo !== null && !(s.from && s.from <= upTo)) continue;
    const t = townOf(s.place);
    if (t) {
      if (!towns.has(t.key)) towns.set(t.key, { key: t.key, name: by.get(t.id).name, x: t.x, y: t.y, when: [] });
      if (s.from) towns.get(t.key).when.push(s.from);
      if (before && before !== t) lines.push([[before.x, before.y], [t.x, t.y]]);
    }
    before = t || null;
  }
  return { towns: [...towns.values()], lines, last: Math.max(0, ...stops.filter(s => townOf(s.place)).map(s => s.from || 0)) };
}

/** A length that is easy to read, about a fifth of the map. @param {number} km @returns {number} */
export function scaleBar(km) {
  const want = km / 5, ten = 10 ** Math.floor(Math.log10(want));
  return [5, 2, 1].map(k => k * ten).find(k => k <= want) || ten;
}
