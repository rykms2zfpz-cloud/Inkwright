// Drawing a generated planet as a flat map (M16, ADR 079): which cell each pixel shows, and its colour in each layer.
// No DOM here, so it can be tested alone.

/** What the map can show. */
export const LAYERS = [['biome', 'Landscapes'], ['height', 'Heights'], ['temperature', 'Warmth'], ['rain', 'Rain'], ['energy', 'Magic'], ['plate', 'Plates']];

/**
 * The cell nearest to a direction, walking from `from` towards it.
 * @param {any} p the planet @param {number} x @param {number} y @param {number} z @param {number} [from]
 */
export function nearest(p, x, y, z, from = 0) {
  const { points: q, start, next } = p, near = (/** @type {number} */ i) => q[i * 3] * x + q[i * 3 + 1] * y + q[i * 3 + 2] * z;
  let at = from, best = near(at);
  for (;;) {
    let to = at;
    for (let k = start[at]; k < start[at + 1]; k++) { const d = near(next[k]); if (d > best) { best = d; to = next[k]; } }
    if (to === at) return at;
    at = to;
  }
}

/** The direction of a place on the map: 0–1 from the left and from the top. A disc shows the north pole in the middle. @returns {[number, number, number] | null} null outside a disc */
export function direction(/** @type {number} */ u, /** @type {number} */ v, disc = false) {
  let lat = (0.5 - v) * Math.PI, lon = (u - 0.5) * 2 * Math.PI;
  if (disc) { const a = u * 2 - 1, b = v * 2 - 1, r = Math.hypot(a, b); if (r > 1) return null; lat = Math.PI / 2 - r * Math.PI; lon = Math.atan2(b, a); }
  return [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)];
}
/** Where a direction is on the map. @param {number} x @param {number} y @param {number} z @returns {[number, number]} */
export function place(x, y, z, disc = false) {
  const lat = Math.asin(Math.max(-1, Math.min(1, y))), lon = Math.atan2(z, x);
  if (disc) { const r = (Math.PI / 2 - lat) / Math.PI; return [(r * Math.cos(lon) + 1) / 2, (r * Math.sin(lon) + 1) / 2]; }
  return [lon / (2 * Math.PI) + 0.5, 0.5 - lat / Math.PI];
}

/** The cell of each pixel, -1 outside a disc. @param {any} p @param {number} w @param {number} h */
export function raster(p, w, h, disc = false) {
  const out = new Int32Array(w * h);
  let row = 0;
  for (let y = 0; y < h; y++) {
    let at = row;
    for (let x = 0; x < w; x++) {
      const d = direction((x + 0.5) / w, (y + 0.5) / h, disc);
      if (!d) { out[y * w + x] = -1; continue; }
      at = nearest(p, d[0], d[1], d[2], at);
      if (x === 0) row = at;
      out[y * w + x] = at;
    }
  }
  return out;
}

export const hex = (/** @type {string} */ c) => { const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const ramp = (/** @type {[number, string][]} */ stops) => {
  const s = stops.map(([v, c]) => ({ v, c: hex(c) }));
  return (/** @type {number} */ x) => {
    const i = Math.max(1, s.findIndex(k => k.v >= x)), hi = s[x >= s[s.length - 1].v ? s.length - 1 : i], lo = s[x >= s[s.length - 1].v ? s.length - 1 : i - 1];
    const t = hi === lo ? 0 : Math.max(0, Math.min(1, (x - lo.v) / (hi.v - lo.v)));
    return lo.c.map((a, k) => a + (hi.c[k] - a) * t);
  };
};
export const HEIGHT = ramp([[-1, '#0b2447'], [-0.02, '#3b7db3'], [0, '#5f8f4e'], [0.22, '#c2b36a'], [0.5, '#8a6a4a'], [1, '#ffffff']]);
const WARMTH = ramp([[-45, '#4b2e83'], [-10, '#5fa3d9'], [8, '#e8efd0'], [22, '#f0b04a'], [40, '#a4281c']]);
const RAIN = ramp([[0, '#d9b36c'], [0.3, '#d8dfa8'], [0.6, '#5fae7a'], [1, '#14506e']]);
const ENERGY = ramp([[0, '#17151f'], [1, '#3b3560'], [2, '#6d4fb0'], [4, '#c77dff'], [8, '#fff0b3']]);

/** The peoples or the states over the landscapes: each in its colour, darker where they meet. @param {any} p @param {Uint8ClampedArray} base from \`colours\` @param {Uint8Array} of one number per cell, 0 for nobody @param {(n: number) => string} paint */
export function tinted(p, base, of, paint) {
  const out = base.slice(), c = new Map([...new Set(of)].filter(Boolean).map(k => [k, hex(paint(k))]));
  for (let i = 0; i < p.count; i++) {
    const t = c.get(of[i]);
    if (!t) continue;
    let edge = false;
    for (let k = p.start[i]; k < p.start[i + 1]; k++) if (of[p.next[k]] < of[i]) edge = true;
    for (let j = 0; j < 3; j++) out[i * 3 + j] = edge ? t[j] * 0.45 : base[i * 3 + j] * 0.4 + t[j] * 0.6;
  }
  return out;
}

/** The colour of every cell in a layer, three numbers each. @param {any} p @param {string} layer @param {any[]} biomes */
export function colours(p, layer, biomes) {
  const out = new Uint8ClampedArray(p.count * 3), of = biomes.map(b => hex(b.colour));
  for (let i = 0; i < p.count; i++) {
    const h = p.elevation[i];
    let c = layer === 'height' ? HEIGHT(h) : layer === 'temperature' ? WARMTH(p.temperature[i]) : layer === 'rain' ? (h < 0 ? [40, 62, 88] : RAIN(p.rain[i])) : layer === 'energy' ? ENERGY(p.energy[i])
      : layer === 'plate' ? hex(`#${(((p.plate[i] * 2654435761) >>> 8) & 0x7f7f7f | 0x505050).toString(16)}`) : of[p.biome[i]];
    if (layer !== 'height' && layer !== 'biome' && h < 0 && layer !== 'rain') c = c.map(x => x * 0.72);
    if (layer === 'biome') { const s = h > 0 ? 1 - h * 0.35 : 1 + h * 0.3; c = p.lake[i] ? [63, 127, 192] : c.map(x => x * s); }
    out.set(c, i * 3);
  }
  return out;
}

/** The rivers as lines from cell to cell, wider with more water. @param {any} p @returns {{ from: number, to: number, width: number }[]} */
export function rivers(p) {
  const out = [];
  for (let i = 0; i < p.count; i++) if (p.elevation[i] >= 0 && p.flow[i] > p.river && p.down[i] >= 0) out.push({ from: i, to: p.down[i], width: Math.min(3, 0.6 + Math.sqrt(p.flow[i] / p.river) * 0.5) });
  return out;
}
