// The planet generator (Builders M16 item 21, ADR 079, docs/UNIVERSE-GENERATOR.md): plates → heights → climate → rivers →
// magic → biomes, for every cell of a sphere. Pure: the same input gives the same planet on every machine.
//
// `planet@1` must never change what it makes, or saved worlds would shift. For a better one, add `planet@2` beside it.
const { rng, childSeed } = require('./rng.cjs');
const { sphere } = require('./sphere.cjs');

/** Smooth 3D noise from -1 to 1. @param {number} seed @returns {(x: number, y: number, z: number) => number} */
function noise(seed) {
  const r = rng(seed), p = new Uint8Array(512), v = new Float64Array(256);
  for (let i = 0; i < 256; i++) { p[i] = i; v[i] = r() * 2 - 1; }
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)), k = p[i]; p[i] = p[j]; p[j] = k; }
  p.copyWithin(256, 0, 256);
  const s = (/** @type {number} */ t) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y, z) => {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), u = s(x - X), w = s(y - Y), q = s(z - Z);
    const at = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ c) => v[p[p[p[(X + a) & 255] + ((Y + b) & 255)] + ((Z + c) & 255)]];
    const mix = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ t) => a + (b - a) * t;
    return mix(mix(mix(at(0, 0, 0), at(1, 0, 0), u), mix(at(0, 1, 0), at(1, 1, 0), u), w), mix(mix(at(0, 0, 1), at(1, 0, 1), u), mix(at(0, 1, 1), at(1, 1, 1), u), w), q);
  };
}
/** Layers of noise, each finer and weaker. @param {(x: number, y: number, z: number) => number} f @param {number} x @param {number} y @param {number} z @param {number} octaves */
function layered(f, x, y, z, octaves) {
  let sum = 0, amp = 1, all = 0;
  for (let i = 0; i < octaves; i++) { sum += f(x, y, z) * amp; all += amp; amp *= 0.5; x *= 2.03; y *= 2.03; z *= 2.03; }
  return sum / all;
}

/** A queue that gives the smallest key first; equal keys in the order they came. */
class Heap {
  constructor() {
    /** @type {number[]} */
    this.k = [];
    /** @type {number[]} */
    this.v = [];
    /** @type {number[]} */
    this.o = [];
    this.n = 0;
  }
  get size() { return this.k.length; }
  less(/** @type {number} */ a, /** @type {number} */ b) { return this.k[a] < this.k[b] || (this.k[a] === this.k[b] && this.o[a] < this.o[b]); }
  swap(/** @type {number} */ a, /** @type {number} */ b) { for (const x of [this.k, this.v, this.o]) { const t = x[a]; x[a] = x[b]; x[b] = t; } }
  push(/** @type {number} */ key, /** @type {number} */ value) {
    let i = this.k.length;
    this.k.push(key); this.v.push(value); this.o.push(this.n++);
    while (i > 0) { const p = (i - 1) >> 1; if (!this.less(i, p)) break; this.swap(i, p); i = p; }
  }
  pop() {
    const top = this.v[0], last = this.k.length - 1;
    this.swap(0, last); this.k.pop(); this.v.pop(); this.o.pop();
    for (let i = 0; ;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < last && this.less(c, m)) m = c; if (m === i) break; this.swap(i, m); i = m; }
    return top;
  }
}

const T = ['frozen', 'cold', 'temperate', 'warm', 'hot'], M = ['arid', 'dry', 'moderate', 'wet', 'saturated'];
const tempClass = (/** @type {number} */ c) => (c < -8 ? 0 : c < 5 ? 1 : c < 17 ? 2 : c < 23 ? 3 : 4);
const rainClass = (/** @type {number} */ r) => (r < 0.12 ? 0 : r < 0.27 ? 1 : r < 0.5 ? 2 : r < 0.75 ? 3 : 4);
/** Cities, ruins, caves and the void are not made by climate. */
const NOT_CLIMATE = new Set(['urban', 'city-ruins', 'void', 'caverns', 'underdark', 'river-valley', 'coast']);

/** The ordinary biome that fits best, for every temperature × rain × height. @param {any[]} biomes @returns {(t: number, m: number, high: number) => number} */
function lookup(biomes) {
  const HIGH = ['lowland', 'upland', 'mountain'], table = new Uint8Array(75);
  for (let t = 0; t < 5; t++) for (let m = 0; m < 5; m++) for (let h = 0; h < 3; h++) {
    let best = Infinity;
    biomes.forEach((b, i) => {
      if (b.magical || NOT_CLIMATE.has(b.id) || b.elevation.endsWith('water') || b.elevation === 'underground') return;
      const dt = b.temperature === 'any' ? 0.5 : Math.abs(T.indexOf(b.temperature) - t), dm = b.moisture === 'any' ? 0.5 : Math.abs(M.indexOf(b.moisture) - m), dh = b.elevation === 'any' ? 0.5 : Math.abs(HIGH.indexOf(b.elevation) - h);
      const far = dt * dt * 2 + dm * dm + dh * dh * 2.5;
      if (far < best) { best = far; table[t * 15 + m * 3 + h] = i; }
    });
  }
  return (t, m, h) => table[t * 15 + m * 3 + h];
}

/**
 * @typedef {{ seed: number, detail?: number, water: number, plates: number, warmth: number, rain: number, tilt: number, locked?: boolean, dead?: boolean, hot?: boolean, energy: number, leyLines?: boolean, deadZones?: boolean, biomes: any[] }} PlanetInput
 *   water: share of the surface, 0–100; warmth: °C added to an Earth-like climate; rain: more or less of it, -50 to 50; tilt: of the axis, in degrees; locked: one side always
 *   faces the star; dead: no air or life; hot: molten; energy: the ambient magic (1 is normal); biomes: the library's, in its order
 */
/**
 * @param {PlanetInput} o
 * @returns every array has one value per cell. elevation: above 0 is land (1 = the highest peak), below is sea; temperature in °C; rain
 *   0–1; energy as in the library's energyDensity; plate; biome: place in `biomes`; flow: water through the cell; down: the cell it
 *   flows to (-1: sea or none); lake: 1 where water stands
 */
function planet1(o) {
  const n = o.detail || 32, { count, points, tris, start, next } = sphere(n);
  const seed = (/** @type {string} */ k) => childSeed(o.seed, `planet@1:${k}`);
  const each = (/** @type {number} */ i, /** @type {(j: number) => void} */ f) => { for (let k = start[i]; k < start[i + 1]; k++) f(next[k]); };
  const X = (/** @type {number} */ i) => points[i * 3], Y = (/** @type {number} */ i) => points[i * 3 + 1], Z = (/** @type {number} */ i) => points[i * 3 + 2];

  // 1. plates: grown from random cells, a random edge cell at a time, so their borders are ragged
  const r = rng(seed('plates')), P = Math.max(2, Math.min(60, Math.round(o.plates))), plate = new Uint8Array(count).fill(255);
  /** @type {number[]} */
  const edge = [];
  for (let p = 0; p < P; p++) { let c = Math.floor(r() * count); while (plate[c] !== 255) c = (c + 1) % count; plate[c] = p; edge.push(c); }
  while (edge.length) {
    const k = Math.floor(r() * edge.length), c = edge[k];
    /** @type {number[]} */
    const free = [];
    each(c, j => { if (plate[j] === 255) free.push(j); });
    if (free.length) { const j = free[Math.floor(r() * free.length)]; plate[j] = plate[c]; edge.push(j); }
    if (free.length <= 1) { edge[k] = edge[edge.length - 1]; edge.pop(); }
  }
  const size = new Float64Array(P);
  for (let i = 0; i < count; i++) size[plate[i]]++;
  // each plate turns around its own axis; enough of them carry continents
  const turn = Array.from({ length: P }, () => { const z = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - z * z), w = 0.3 + r() * 0.7; return [Math.cos(a) * s * w, z * w, Math.sin(a) * s * w]; });
  const land = new Uint8Array(P), wanted = count * Math.min(0.9, Math.max(0.1, (100 - o.water) / 100 + 0.08));
  for (let p = 0, sum = 0; p < P && sum < wanted; p++) if (sum === 0 || sum + size[p] * 0.6 < wanted) { land[p] = 1; sum += size[p]; }

  // 2. where plates meet: mountains, trenches and rifts, fading with distance
  const push = new Float64Array(count), move = (/** @type {number} */ i) => { const [a, b, c] = turn[plate[i]]; return [b * Z(i) - c * Y(i), c * X(i) - a * Z(i), a * Y(i) - b * X(i)]; };
  const border = new Uint8Array(count);
  for (let i = 0; i < count; i++) each(i, j => {
    if (plate[j] === plate[i]) return;
    const a = move(i), b = move(j), d = [X(j) - X(i), Y(j) - Y(i), Z(j) - Z(i)], len = Math.hypot(d[0], d[1], d[2]) || 1;
    push[i] += ((a[0] - b[0]) * d[0] + (a[1] - b[1]) * d[1] + (a[2] - b[2]) * d[2]) / len;   // above 0: they press together
    border[i] |= land[plate[j]] ? 2 : 1;
  });
  /** Distance in cells (at n = 32) from the marked cells, and which one is nearest. */
  const from = (/** @type {(i: number) => boolean} */ mark) => {
    const dist = new Float64Array(count).fill(1e9), src = new Int32Array(count).fill(-1);
    /** @type {number[]} */
    let line = [];
    for (let i = 0; i < count; i++) if (mark(i)) { dist[i] = 0; src[i] = i; line.push(i); }
    for (let d = 1; line.length; d++) {
      /** @type {number[]} */
      const more = [];
      for (const i of line) each(i, j => { if (dist[j] > 1e8) { dist[j] = d * 32 / n; src[j] = src[i]; more.push(j); } });
      line = more;
    }
    return { dist, src };
  };
  const press = from(i => push[i] > 0.25), rift = from(i => push[i] < -0.35), shore = from(i => border[i] > 0 && [...Array(start[i + 1] - start[i]).keys()].some(k => land[plate[next[start[i] + k]]] !== land[plate[i]]));
  const mix = (/** @type {Float64Array} */ f, /** @type {number} */ times) => {   // each cell takes half from the cells beside it
    for (let k = 0; k < times; k++) { const was = f.slice(); for (let i = 0; i < count; i++) { let sum = 0; each(i, j => { sum += was[j]; }); f[i] = 0.5 * was[i] + 0.5 * sum / (start[i + 1] - start[i]); } }
    return f;
  };
  const rise = mix(Float64Array.from({ length: count }, (_, i) => (press.src[i] < 0 ? 0 : Math.min(1.6, push[press.src[i]]) * Math.exp(-press.dist[i] / (land[plate[i]] ? 2.6 : 1.5)))), Math.round(3 * n / 32));
  const rough = noise(seed('rough')), wide = noise(seed('wide')), ridge = noise(seed('ridge')), height = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const x = X(i), y = Y(i), z = Z(i), on = land[plate[i]] === 1, inward = Math.min(1, shore.dist[i] / 5);
    let h = (on ? 0.32 : -0.5) * (0.25 + 0.75 * inward);
    h += layered(wide, x * 1.7 + 9, y * 1.7, z * 1.7, 4) * 0.55 + layered(rough, x * 5, y * 5 + 7, z * 5, 5) * 0.3;
    if (press.src[i] >= 0) {
      const other = border[press.src[i]] & 2;
      const crest = 0.55 + 0.9 * (1 - Math.abs(layered(ridge, x * 7, y * 7, z * 7 + 3, 3)));
      h += (on ? 0.62 : other ? -0.35 : 0.5 * crest) * rise[i] * (on ? crest : 1);   // land folds up; the sea floor dives under land, or lifts island arcs
    }
    if (rift.src[i] >= 0) h += (on ? -0.18 : 0.12) * Math.exp(-rift.dist[i] / 1.8);
    height[i] = h;
  }
  // the sea is filled until the wanted share is under water
  const order = Float64Array.from(height).sort(), level = o.water <= 0 ? order[0] - 0.01 : o.water >= 100 ? order[count - 1] + 0.01 : order[Math.min(count - 1, Math.floor(count * o.water / 100))];
  const top = Math.max(1e-6, order[count - 1] - level), deep = Math.max(1e-6, level - order[0]);
  const elevation = new Float32Array(count);
  for (let i = 0; i < count; i++) { const h = height[i] - level; elevation[i] = h >= 0 ? Math.max(1e-4, Math.pow(h / top, 1.35)) : Math.min(-1e-4, h / deep); }
  const sea = (/** @type {number} */ i) => elevation[i] < 0;
  // With little water the plains lie far above the sea, so what counts as high there starts higher
  const plain = 0.3 * (1 - Math.min(1, Math.max(0, o.water) / 70)), tall = (/** @type {number} */ i) => Math.max(0, elevation[i] - plain) / (1 - plain);

  // 3. climate: warmth from the star and the height; rain carried inland by the wind and dropped at the mountains
  const temperature = new Float32Array(count), warm = noise(seed('warm')), tilt = Math.min(90, Math.max(0, o.tilt)) / 90;
  for (let i = 0; i < count; i++) {
    const y = Math.abs(Y(i)), sun = o.locked ? Math.max(-0.35, X(i)) : 1 - Math.pow(y, 3.2) * (1 - 0.55 * tilt);
    const base = o.locked ? -45 + 85 * (sun + 0.35) / 1.35 : -27 + 55 * sun;
    temperature[i] = base + o.warmth + layered(warm, X(i) * 2, Y(i) * 2, Z(i) * 2, 3) * 7 - tall(i) * 38;
  }
  const rain = new Float32Array(count);
  if (!o.dead && o.water > 0) {
    // wind blows along the circles of latitude: west near the equator and the poles, east between them
    const wet = new Float64Array(count), up = new Int32Array(count).fill(-1);
    for (let i = 0; i < count; i++) {
      const y = Y(i), lat = Math.asin(Math.max(-1, Math.min(1, y))) * 180 / Math.PI, band = Math.abs(lat), dir = band < 30 || band > 60 ? 1 : -1, turnIn = band < 30 ? -0.45 : 0.35;
      // the cell the wind comes from: `dir` around the axis, a little towards or away from the equator
      const e = [Z(i) * dir, 0, -X(i) * dir], s = (y > 0 ? 1 : -1) * -turnIn, north = [-X(i) * y, 1 - y * y, -Z(i) * y];
      const w = [e[0] + north[0] * s, north[1] * s, e[2] + north[2] * s];
      let best = -Infinity;
      each(i, j => { const v = (X(j) - X(i)) * w[0] + (Y(j) - Y(i)) * w[1] + (Z(j) - Z(i)) * w[2]; if (v > best) { best = v; up[i] = j; } });
      wet[i] = sea(i) ? 1 : 0;
    }
    const steps = Math.round(26 * n / 32), keep = Math.pow(0.965, 32 / n);
    for (let s = 0; s < steps; s++) for (let i = 0; i < count; i++) if (!sea(i)) { const u = up[i], climb = Math.max(0, elevation[i] - Math.max(0, elevation[u])) * n / 32; wet[i] = Math.max(wet[i] * 0.5, wet[u] * keep * Math.max(0.15, 1 - climb * 2.2)); }
    const cloud = noise(seed('cloud')), fall = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      const lat = Math.abs(Math.asin(Math.max(-1, Math.min(1, Y(i)))) * 180 / Math.PI), belt = o.locked ? 0.8 : 0.66 + 0.42 * Math.exp(-(lat * lat) / 200) - 0.36 * Math.exp(-((lat - 25) ** 2) / 70) + 0.16 * Math.exp(-((lat - 50) ** 2) / 220);
      const cold = Math.max(0.25, Math.min(1, (temperature[i] + 25) / 30));   // cold air holds little water
      fall[i] = (0.06 + 0.94 * wet[i]) * belt * cold * (1 + 0.6 * layered(cloud, X(i) * 3, Y(i) * 3, Z(i) * 3, 3)) * Math.min(1.1, 0.35 + 0.65 * Math.sqrt(o.water / 70)) + o.rain / 100;
    }
    mix(fall, Math.round(2 * n / 32));   // weather mixes with what is beside it
    for (let i = 0; i < count; i++) rain[i] = Math.max(0, Math.min(1, fall[i]));
  }

  // 4. rivers: from the coast uphill, so every cell knows its way down and hollows become lakes
  const down = new Int32Array(count).fill(-1), lake = new Uint8Array(count), flow = new Float32Array(count);
  if (!o.dead && o.water > 0) {
    const heap = new Heap(), level2 = new Float64Array(count).fill(-1), done = new Uint8Array(count);
    /** @type {number[]} */
    const line = [];
    for (let i = 0; i < count; i++) if (sea(i)) { done[i] = 1; each(i, j => { if (!sea(j) && !done[j]) { done[j] = 1; down[j] = i; level2[j] = elevation[j]; heap.push(elevation[j], j); } }); }
    while (heap.size) {
      const c = heap.pop(); line.push(c);
      each(c, j => { if (done[j]) return; done[j] = 1; down[j] = c; level2[j] = Math.max(elevation[j], level2[c]); if (level2[j] - elevation[j] > 0.035) lake[j] = 1; heap.push(level2[j], j); });
    }
    for (let k = line.length - 1; k >= 0; k--) { const c = line[k]; flow[c] += rain[c] * (temperature[c] < -10 ? 0.1 : 1) * (32 / n) ** 2; if (!sea(down[c])) flow[down[c]] += flow[c]; }
    for (let i = 0; i < count; i++) if (lake[i] && (flow[i] < 2.5 || temperature[i] < -8)) lake[i] = 0;   // too little water for a lake, or ice
  }

  // 5. magic: a general level, stronger along ley lines and where they cross, gone in dead zones
  const energy = new Float32Array(count).fill(o.energy);
  if (o.energy > 0) {
    const q = rng(seed('energy')), spot = () => Math.floor(q() * count), field = noise(seed('field'));
    /** @type {number[][]} */
    const lines = [];
    if (o.leyLines) { const nodes = Array.from({ length: 9 }, spot); for (let k = 0; k < 12; k++) { const a = nodes[Math.floor(q() * 9)], b = nodes[Math.floor(q() * 9)]; if (a !== b) lines.push([a, b]); } }
    const near = new Float64Array(count);
    for (const [a, b] of lines) {
      const c = [Y(a) * Z(b) - Z(a) * Y(b), Z(a) * X(b) - X(a) * Z(b), X(a) * Y(b) - Y(a) * X(b)], len = Math.hypot(c[0], c[1], c[2]);
      if (len < 0.05) continue;
      const span = X(a) * X(b) + Y(a) * Y(b) + Z(a) * Z(b);
      for (let i = 0; i < count; i++) {   // the short arc between the two: near its circle, and nearer to both ends than they are to each other
        const off = Math.abs(X(i) * c[0] + Y(i) * c[1] + Z(i) * c[2]) / len;
        if (off < 0.16 && X(i) * X(a) + Y(i) * Y(a) + Z(i) * Z(a) > span - 0.02 && X(i) * X(b) + Y(i) * Y(b) + Z(i) * Z(b) > span - 0.02) near[i] += Math.exp(-((off / 0.05) ** 2));
      }
    }
    const holes = o.deadZones ? Array.from({ length: 5 }, spot) : [];
    for (let i = 0; i < count; i++) {
      let e = o.energy * (1 + 0.35 * layered(field, X(i) * 2.5, Y(i) * 2.5, Z(i) * 2.5, 3) + 1.5 * Math.min(4, near[i]));
      for (const c of holes) { const d = X(i) * X(c) + Y(i) * Y(c) + Z(i) * Z(c); if (d > 0.975) e = 0; else if (d > 0.955) e *= (0.975 - d) / 0.02; }
      energy[i] = Math.max(0, e);
    }
  }

  // 6. biomes
  const biome = new Uint8Array(count), fit = lookup(o.biomes), id = (/** @type {string} */ k) => o.biomes.findIndex(b => b.id === k), odd = noise(seed('odd'));
  const B = { deep: id('deep-ocean'), shallow: id('coastal-sea'), ice: id('ice-sheet'), coast: id('coast'), valley: id('river-valley'), volcanic: id('volcanic'), rock: id('badlands'), grass: id('grassland'), wood: id('temperate-forest'), mountains: id('mountains'), forest: id('ancient-forest'), crystal: id('crystal-fields'), waste: id('mana-wastes'), isles: id('floating-isles'), spirit: id('spirit-realm-edge') };
  const river = 9;
  for (let i = 0; i < count; i++) {
    const h = elevation[i], t = temperature[i], high = tall(i) < 0.22 ? 0 : tall(i) < 0.5 ? 1 : 2;
    if (o.hot) { biome[i] = B.volcanic; continue; }
    if (sea(i)) { let by = h > -0.16; each(i, j => { if (!sea(j)) by = true; }); biome[i] = t < -13 ? B.ice : by ? B.shallow : B.deep; continue; }
    if (o.dead) { biome[i] = t < -60 ? B.ice : high === 2 ? B.mountains : B.rock; continue; }
    const m = rainClass(rain[i]), c = tempClass(t);
    let beach = false;
    each(i, j => { if (sea(j)) beach = true; });
    biome[i] = beach && high === 0 && c >= 1 && m >= 1 && odd(X(i) * 9, Y(i) * 9, Z(i) * 9) > -0.1 ? B.coast : flow[i] > river && high === 0 && c >= 1 ? B.valley : fit(c, m, high);
    if (biome[i] === B.grass && rain[i] + odd(X(i) * 5, Y(i) * 5 + 40, Z(i) * 5) * 0.12 > 0.34) biome[i] = B.wood;   // the two fit the same climate; the wetter side grows trees
    const e = energy[i], o1 = odd(X(i) * 6 + 20, Y(i) * 6, Z(i) * 6);
    if (e > 5.5 && o1 > -0.2) biome[i] = B.waste;
    else if (e > 3 && high === 2) biome[i] = B.isles;
    else if (e > 2.6 && high === 1) biome[i] = B.crystal;
    else if (e > 2.6 && m >= 2 && c >= 2 && c < 4 && o1 > 0) biome[i] = o1 > 0.45 ? B.spirit : B.forest;
  }
  return { count, points, tris, start, next, plate, elevation, temperature, rain, flow, down, lake, energy, biome, river };
}

const GENERATORS = /** @type {Record<string, typeof planet1>} */ ({ 'planet@1': planet1 });
const range = (/** @type {any} */ v, /** @type {number} */ lo, /** @type {number} */ hi, /** @type {number} */ other) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : other);

/**
 * What the generator gets for a planet or moon: its type, the laws that hold there, and what the author set (`edits` with the paths
 * `water`, `plates`, `warmth`, `rain`). Null when the place has no ground to make. @param {any} node @param {{ id: string, params: any }[]} laws @param {any} lib @returns {PlanetInput | null}
 */
function inputOf(node, laws, lib) {
  const type = lib.celestial.get(node.template || 'earth-like'), p = type?.params || {};
  if (!type || !['planet', 'moon'].includes(type.kind) || ['gas-giant', 'ice-giant'].includes(type.id)) return null;
  const law = new Map(laws.map(l => [l.id, l])), set = Object.fromEntries((node.edits || []).map((/** @type {any} */ e) => [e.path, e.value]));
  const magic = [...law.keys()].some(k => lib.laws.get(k)?.category === 'magical'), r = rng(childSeed(node.seed, 'planet@1:shape'));
  const plates = 9 + Math.floor(r() * 14), water = 58 + Math.floor(r() * 18);
  return {
    seed: node.seed, detail: 64, water: range(set.water, 0, 100, p.waterPct ?? (type.habitable ? water : type.id === 'ice-world' ? 45 : 0)), plates: range(set.plates, 2, 60, plates),
    warmth: range(set.warmth, -60, 60, p.tempC !== undefined ? Math.max(-60, Math.min(60, p.tempC - 14)) : type.id === 'desert-world' ? 6 : 0), tilt: range(law.get('seasons')?.params.tiltDeg, 0, 90, 0),
    rain: range(set.rain, -50, 50, type.id === 'jungle-world' ? 40 : type.id === 'desert-world' ? -12 : 0),
    locked: type.id === 'tidally-locked', dead: !type.habitable && type.id !== 'ice-world', hot: type.id === 'lava-world',
    energy: magic ? 1 : 0, leyLines: law.has('ley-lines'), deadZones: law.has('dead-zones'), biomes: [...lib.biomes.values()],
  };
}

/** @param {string} generator @param {PlanetInput} input */
function make(generator, input) {
  const g = GENERATORS[generator];
  if (!g) throw Object.assign(new Error('This planet was made by a newer version of Inkwright, so it can\'t be shown here.'), { code: 'WORLD_GENERATOR' });
  return g(input);
}

/** Shares of the surface, for the page: water, and each biome with at least one cell, largest first. @param {ReturnType<typeof planet1>} p @param {any[]} biomes */
function summary(p, biomes) {
  const n = new Map();
  let water = 0;
  for (let i = 0; i < p.count; i++) { n.set(p.biome[i], (n.get(p.biome[i]) || 0) + 1); if (p.elevation[i] < 0) water++; }
  return { water: water / p.count, biomes: [...n].sort((a, b) => b[1] - a[1]).map(([i, k]) => ({ id: biomes[i].id, share: k / p.count })) };
}

module.exports = { make, inputOf, summary, lookup, noise, layered, Heap, tempClass, rainClass, GENERATORS };
