// A region's map from the seed (Builders M16 item 22, ADR 081): the planet's ground seen closer, with finer coasts, hills and
// rivers, then towns where people would settle and the roads between them. Pure, like the planet it is cut from.
const { rng, childSeed } = require('./rng.cjs');
const { noise, layered, lookup, Heap, tempClass, rainClass } = require('./planet.cjs');
const { placeName } = require('./names.cjs');

const W = 360, H = 240, EARTH = 6371;
const STEPS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

/** The cell nearest to a direction, walking from `at`. @param {any} p @param {number} x @param {number} y @param {number} z @param {number} at */
function near(p, x, y, z, at) {
  const { points: q, start, next } = p, d = (/** @type {number} */ i) => q[i * 3] * x + q[i * 3 + 1] * y + q[i * 3 + 2] * z;
  for (let best = d(at); ;) { let to = at; for (let k = start[at]; k < start[at + 1]; k++) { const v = d(next[k]); if (v > best) { best = v; to = next[k]; } } if (to === at) return at; at = to; }
}
/** The directions right and up on the map around its middle. @param {{ lat: number, lon: number }} at in degrees */
function frame(at) {
  const a = at.lat * Math.PI / 180, o = at.lon * Math.PI / 180;
  return { c: [Math.cos(a) * Math.cos(o), Math.sin(a), Math.cos(a) * Math.sin(o)], e: [-Math.sin(o), 0, Math.cos(o)], n: [-Math.sin(a) * Math.cos(o), Math.cos(a), -Math.sin(a) * Math.sin(o)] };
}
/** Where a direction is on the region's map, in grid steps; null behind the planet. @param {number[]} d @param {{ lat: number, lon: number, km: number }} at @returns {[number, number] | null} */
function onMap(d, at) {
  const { c, e, n } = frame(at), dot = (/** @type {number[]} */ a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2], f = dot(c);
  if (f < 0.2) return null;
  return [W / 2 + dot(e) / f * EARTH / at.km * W, H / 2 - dot(n) / f * EARTH / at.km * W];
}

/**
 * `region@1`: the ground. @param {{ seed: number, at: { lat: number, lon: number, km: number }, planet: any, water?: number, biomes: any[], warmth?: number, rain?: number }} o
 *   planet: from planet.cjs, or null for a region that is not on a planet (a hell, a floating realm); `warmth` and `rain` then set its climate
 */
function region1({ seed, at, planet: p, water = 70, biomes, warmth = 14, rain: wet = 0.45 }) {
  const count = W * H, s = (/** @type {string} */ k) => childSeed(seed, `region@1:${k}`), step = at.km / W;
  const elevation = new Float32Array(count), temperature = new Float32Array(count), rain = new Float32Array(count), biome = new Uint8Array(count), from = new Int32Array(count).fill(-1);
  const fine = noise(s('fine')), bend = noise(s('bend')), bend2 = noise(s('bend2')), odd = noise(s('odd'));
  const plain = 0.3 * (1 - Math.min(1, water / 70)), tall = (/** @type {number} */ h) => Math.max(0, h - plain) / (1 - plain);
  if (p) {
    const { c, e, n } = frame(at), gap = Math.sqrt(4 * Math.PI / p.count) * 1.07, reach = gap * 1.35;
    let row = near(p, c[0], c[1], c[2], 0);
    for (let y = 0; y < H; y++) for (let x = 0, k = row; x < W; x++) {
      const i = y * W + x, a = (x + 0.5 - W / 2) * step / EARTH, b = (H / 2 - y - 0.5) * step / EARTH, u = a / gap, v = b / gap;
      // the way into the planet's cells is bent a little, so that their edges don't show
      const a2 = a + layered(bend, u * 1.3, v * 1.3, 1, 4) * gap * 0.75, b2 = b + layered(bend2, u * 1.3, v * 1.3, 5, 4) * gap * 0.75;
      const d = [0, 1, 2].map(q => c[q] + e[q] * a2 + n[q] * b2), l = Math.hypot(d[0], d[1], d[2]);
      k = near(p, d[0] / l, d[1] / l, d[2] / l, k);
      if (x === 0) row = k;
      let all = 0, eh = 0, et = 0, er = 0;
      const take = (/** @type {number} */ j) => { const q = Math.hypot(p.points[j * 3] - d[0] / l, p.points[j * 3 + 1] - d[1] / l, p.points[j * 3 + 2] - d[2] / l) / reach; if (q >= 1) return; const w = (1 - q * q) ** 2; all += w; eh += w * p.elevation[j]; et += w * p.temperature[j]; er += w * p.rain[j]; };
      take(k); for (let t = p.start[k]; t < p.start[k + 1]; t++) take(p.next[t]);
      const h = eh / all, grain = layered(fine, u * 4, v * 4, 9, 6);
      from[i] = k; rain[i] = er / all;
      elevation[i] = h + grain * (0.035 + Math.min(0.3, Math.abs(h) * 0.55));
      temperature[i] = et / all - (tall(elevation[i]) - tall(h)) * 38;
    }
  } else for (let i = 0; i < count; i++) {
    const x = (i % W) / 110, y = Math.floor(i / W) / 110;
    elevation[i] = 0.12 + layered(fine, x, y, 9, 7) * 0.75;
    temperature[i] = warmth + layered(bend, x, y, 1, 3) * 6 - Math.max(0, elevation[i]) * 30;
    rain[i] = Math.max(0, Math.min(1, wet + layered(bend2, x, y, 5, 4) * 0.5));
  }

  tidy(elevation);
  const around = (/** @type {number} */ i, /** @type {(j: number, diagonal: boolean) => void} */ f) => { const x = i % W, y = (i - x) / W; for (const [a, b] of STEPS) { const u = x + a, v = y + b; if (u >= 0 && v >= 0 && u < W && v < H) f(v * W + u, a !== 0 && b !== 0); } };
  // the planet's great rivers cut a valley for the region's to follow, and bring their water from outside
  const unit = step * step / (4 * Math.PI * EARTH * EARTH / 40962) / 4, flow = new Float32Array(count);
  if (p && !p.none) {
    const spots = new Map(), cells = new Set(from), into = new Set();
    for (const j of cells) if (j >= 0 && p.elevation[j] >= 0 && p.flow[j] > p.river) { const m = onMap([p.points[j * 3], p.points[j * 3 + 1], p.points[j * 3 + 2]], at); if (m && m[0] >= 0 && m[1] >= 0 && m[0] < W && m[1] < H) spots.set(j, m); }
    for (const [j, m] of spots) {
      const to = p.down[j] < 0 ? null : onMap([0, 1, 2].map(q => p.points[p.down[j] * 3 + q]), at);
      into.add(p.down[j]);
      if (!to) continue;
      const long = Math.hypot(to[0] - m[0], to[1] - m[1]) || 1;
      for (let t = 0; t <= long; t += 0.7) {
        const f = t / long, wave = layered(bend, (m[0] + (to[0] - m[0]) * f) / 22, (m[1] + (to[1] - m[1]) * f) / 22, 3, 3) * 14 * Math.sin(f * Math.PI);
        const x = Math.round(m[0] + (to[0] - m[0]) * f - (to[1] - m[1]) / long * wave), y = Math.round(m[1] + (to[1] - m[1]) * f + (to[0] - m[0]) / long * wave);
        for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const u = x + a, v = y + b; if (u < 0 || v < 0 || u >= W || v >= H) continue; const i = v * W + u; if (elevation[i] > 0.002) elevation[i] = Math.max(0.002, elevation[i] - 0.012 * Math.exp(-(a * a + b * b) / 4)); }
      }
    }
    for (const [j, m] of spots) if (!into.has(j)) flow[Math.floor(m[1]) * W + Math.floor(m[0])] += p.flow[j];
  }

  // rivers: filled from the sea and the edges of the map uphill, like on the planet
  const down = new Int32Array(count).fill(-1), lake = new Uint8Array(count), done = new Uint8Array(count), full = new Float32Array(count), heap = new Heap();
  /** @type {number[]} */
  const line = [];
  for (let i = 0; i < count; i++) { if (elevation[i] < 0) { done[i] = 1; around(i, j => { if (elevation[j] >= 0 && !done[j]) { done[j] = 1; down[j] = i; full[j] = elevation[j]; heap.push(elevation[j], j); } }); } }
  for (let i = 0; i < count; i++) { const x = i % W, y = (i - x) / W; if (!done[i] && (x === 0 || y === 0 || x === W - 1 || y === H - 1)) { done[i] = 1; full[i] = elevation[i]; heap.push(elevation[i] + 0.02, i); } }
  while (heap.size) { const i = heap.pop(); line.push(i); around(i, j => { if (done[j]) return; done[j] = 1; down[j] = i; full[j] = Math.max(elevation[j], full[i]); heap.push(full[j], j); }); }
  for (let k = line.length - 1; k >= 0; k--) { const i = line[k]; flow[i] += rain[i] * unit * (temperature[i] < -10 ? 0.1 : 1); if (down[i] >= 0 && elevation[down[i]] >= 0) flow[down[i]] += flow[i]; }
  const river = 70 * unit;
  for (let i = 0; i < count; i++) if (elevation[i] >= 0 && full[i] - elevation[i] > 0.014 && flow[i] > river * 0.6 && temperature[i] > -8) lake[i] = 1;
  for (let i = 0; i < count; i++) if (lake[i] === 1) {   // a wide spot in a river is not a lake
    const part = [i];
    lake[i] = 2;
    for (let k = 0; k < part.length; k++) around(part[k], j => { if (lake[j] === 1) { lake[j] = 2; part.push(j); } });
    if (part.length < 25) for (const c of part) lake[c] = 0;
  }
  for (let i = 0; i < count; i++) lake[i] = lake[i] ? 1 : 0;

  const id = (/** @type {string} */ k) => biomes.findIndex(b => b.id === k), fit = lookup(biomes);
  const B = { deep: id('deep-ocean'), shallow: id('coastal-sea'), ice: id('ice-sheet'), coast: id('coast'), valley: id('river-valley'), grass: id('grassland'), wood: id('temperate-forest') };
  for (let i = 0; i < count; i++) {
    const h = elevation[i], t = temperature[i], x = i % W, y = (i - x) / W, spot = odd(x / 16, y / 16, 0);
    if (h < 0) { biome[i] = t < -13 ? B.ice : h > -0.13 ? B.shallow : B.deep; continue; }
    const own = p ? p.biome[from[i]] : -1;
    if (own >= 0 && (p.bare || biomes[own].magical)) { biome[i] = own; continue; }   // no life here, or magic made this land
    const high = tall(h) < 0.22 ? 0 : tall(h) < 0.5 ? 1 : 2, c = tempClass(t + spot * 1.5), m = rainClass(rain[i] + spot * 0.04);
    let beach = false;
    around(i, j => { if (elevation[j] < 0) beach = true; });
    biome[i] = beach && c >= 1 && high === 0 ? B.coast : flow[i] > river * 6 && high === 0 && c >= 1 ? B.valley : fit(c, m, high);
    if (biome[i] === B.grass && rain[i] + spot * 0.12 > 0.34) biome[i] = B.wood;
  }
  return { from, w: W, h: H, km: at.km, elevation, temperature, rain, flow, down, lake, biome, river, rivers: riverLines({ elevation, flow, down, river }) };
}

/** Fills pools of the sea far from any coast and sinks specks of land: too small to mean anything on the map. @param {Float32Array} elevation */
function tidy(elevation) {
  const seen = new Uint8Array(W * H);
  for (let i = 0; i < seen.length; i++) {
    if (seen[i]) continue;
    const wet = elevation[i] < 0, part = [i];
    let edge = false;
    seen[i] = 1;
    for (let k = 0; k < part.length; k++) {
      const c = part[k], x = c % W, y = (c - x) / W;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) edge = true;
      for (const [a, b] of STEPS) { if (a && b) continue; const u = x + a, v = y + b, j = v * W + u; if (u >= 0 && v >= 0 && u < W && v < H && !seen[j] && (elevation[j] < 0) === wet) { seen[j] = 1; part.push(j); } }
    }
    if (!edge && part.length < (wet ? 260 : 5)) for (const c of part) elevation[c] = wet ? 0.004 + Math.min(0.01, -elevation[c] * 0.1) : -0.01;
  }
}

/** The rivers as lines from their springs to the sea, a larger river or the edge. @param {any} g @returns {{ points: [number, number][], width: number }[]} */
function riverLines({ elevation, flow, down, river }) {
  const is = (/** @type {number} */ i) => elevation[i] >= 0 && flow[i] > river, fed = new Uint8Array(flow.length), seen = new Uint8Array(flow.length), out = [];
  for (let i = 0; i < flow.length; i++) if (is(i) && down[i] >= 0) fed[down[i]] = 1;
  const springs = [];
  for (let i = 0; i < flow.length; i++) if (is(i) && !fed[i]) springs.push(i);
  for (const s of springs) {
    /** @type {[number, number][]} */
    const raw = [];
    let end = s;
    for (let i = s; i >= 0; i = down[i]) { raw.push([i % W + 0.5, Math.floor(i / W) + 0.5]); if (seen[i] || elevation[i] < 0) break; seen[i] = 1; end = i; }
    if (raw.length < 7) continue;
    const points = raw.map((q, k) => { const a = raw[k - 1] || q, b = raw[k + 1] || q; return /** @type {[number, number]} */ ([(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4]); });
    out.push({ points, width: Math.min(4, 0.5 + Math.sqrt(flow[end] / river) * 0.16) });
  }
  return out;
}

const TIERS = /** @type {const} */ ([['city', 2, 95, 0.55], ['town', 8, 44, 0.42], ['village', 24, 20, 0.3]]);
/**
 * `places@1`: towns where people would settle, by food, water and harbours, and roads. @param {any} g a region @param {{ seed: number, biomes: any[], sizes: Record<string, { min: number, max: number }>, given?: any[], style?: (i: number) => string, state?: Uint8Array }} o
 *   given: towns that stand already (from the planet's peoples); no other cities are added then. style: of the names at a step; state: of each step
 */
function places1(g, { seed, biomes, sizes, given, style, state }) {
  const r = rng(childSeed(seed, 'places@1')), used = new Set(), score = new Float32Array(W * H), water = (/** @type {number} */ i) => g.elevation[i] < 0;
  /** @type {number[]} */
  const good = [];
  for (let y = 6; y < H - 6; y++) for (let x = 6; x < W - 6; x++) {
    const i = y * W + x;
    if (water(i) || g.lake[i]) continue;
    let sea = false;
    for (const [a, b] of STEPS) if (water(i + b * 2 * W + a * 2)) sea = true;
    score[i] = biomes[g.biome[i]].habitability * (sea ? 1.25 : 1) * (1 + Math.min(0.5, g.flow[i] / g.river / 14)) * (0.8 + 0.4 * r()) - Math.max(0, g.elevation[i] - 0.4) * 0.5;
    if (score[i] > 0.3) good.push(i);
  }
  good.sort((a, b) => score[b] - score[a] || a - b);
  /** @type {any[]} */
  const towns = [];
  const add = (/** @type {number} */ x, /** @type {number} */ y, /** @type {string} */ tier, /** @type {string} */ name, /** @type {number} */ population, /** @type {any} */ more = {}) => { let port = false; for (const [a, b] of STEPS) if (water((y + b * 2) * W + x + a * 2)) port = true; towns.push({ key: towns.length, name, x: x + 0.5, y: y + 0.5, tier, population, port, ...(state ? { state: state[y * W + x] } : {}), ...more }); };
  for (const t of given || []) add(Math.max(3, Math.min(W - 4, Math.floor(t.x))), Math.max(3, Math.min(H - 4, Math.floor(t.y))), t.tier, t.name, t.population, t.more);
  for (const [tier, most, gap, least] of TIERS) {
    if (given?.length && tier === 'city') continue;
    let left = most;
    for (const i of good) {
      if (!left || score[i] < least) break;
      const x = i % W, y = (i - x) / W;
      if (towns.some(t => Math.hypot(t.x - x, t.y - y) < gap)) continue;
      const { min, max } = sizes[tier], f = r();
      add(x, y, tier, placeName(r, style?.(i) || 'plain', used), Math.round(min * (max / min) ** (0.1 + f * f * 0.75) / 10) * 10); left--;
    }
  }
  return { towns, roads: roads(g, towns, biomes) };
}

/**
 * The region's part of the planet's peoples: its larger towns and the states with their borders; villages between them are the region's own.
 * @param {any} g a region @param {any} o the same as for `places`, with the planet, `at`, the peoples and `from`, the planet's cell under each step
 */
function settle(g, o) {
  const { people: q, planet: p, from, at } = o, state = new Uint8Array(W * H), wet = (/** @type {number} */ i) => g.elevation[i] < 0;
  for (let i = 0; i < state.length; i++) if (!wet(i) && p.elevation[from[i]] >= 0) state[i] = q.state[from[i]];
  // capes and islands finer than the planet's cells belong to the land beside them
  for (let t = 0; t < 12; t++) { const was = state.slice(); for (let i = 0; i < state.length; i++) if (!was[i] && !wet(i) && p.elevation[from[i]] < 0) { const x = i % W; state[i] = (x ? was[i - 1] : 0) || (x < W - 1 ? was[i + 1] : 0) || (i >= W ? was[i - W] : 0) || (i < W * (H - 1) ? was[i + W] : 0); } }
  const here = [...new Set(state)].filter(Boolean).sort((a, b) => a - b);
  /** @type {any[]} */
  const given = [];
  q.towns.forEach((/** @type {any} */ t, /** @type {number} */ k) => {
    const m = onMap([0, 1, 2].map(j => p.points[t.cell * 3 + j]), at), sea = p.elevation[t.cell] < 0;
    if (!m || m[0] < 4 || m[1] < 4 || m[0] > W - 5 || m[1] > H - 5) return;
    // the nearest fitting step. The fine coast may run elsewhere, now and then so far that only the wider circle finds land
    let best = -1;
    for (const reach of [16, 48]) {
      if (best >= 0) break;
      let far = reach;
      for (let y = Math.max(3, Math.floor(m[1]) - reach + 1); y < Math.min(H - 3, m[1] + reach - 1); y++) for (let x = Math.max(3, Math.floor(m[0]) - reach + 1); x < Math.min(W - 3, m[0] + reach - 1); x++) { const d = Math.hypot(x - m[0], y - m[1]), i = y * W + x; if (d < far && wet(i) === sea && !g.lake[i]) { far = d; best = i; } }
    }
    if (best < 0) return;
    if (t.state && !here.includes(t.state)) here.push(t.state);
    given.push({ x: best % W, y: Math.floor(best / W), tier: t.tier, name: t.name, population: t.population, more: { key: 1000 + k, capital: t.capital, state: here.indexOf(t.state) + 1, race: q.races[t.race - 1], orgs: t.orgs } });
  });
  for (let i = 0; i < state.length; i++) if (state[i]) state[i] = here.indexOf(state[i]) + 1;
  const { STYLE } = require('./populate.cjs'), style = (/** @type {number} */ i) => STYLE[q.families[q.culture[from[i]] - 1]] || 'plain';
  return { state, states: here.map(k => ({ id: k, k: k - 1, ...q.states[k - 1] })), ...places1(g, { ...o, given, state, style }) };
}

/** Each town, the largest first, takes the easiest way to the roads there are. @param {any} g @param {any[]} towns @param {any[]} biomes */
function roads(g, towns, biomes) {
  const on = new Uint8Array(W * H), out = [], cell = (/** @type {any} */ t) => Math.floor(t.y) * W + Math.floor(t.x);
  const hard = biomes.map(b => 1 + (1 - b.habitability) * 2.5);
  const line = [...towns].sort((a, b) => b.population - a.population || a.key - b.key), cost = new Float32Array(W * H), back = new Int32Array(W * H);
  for (const t of line) {
    const s = cell(t);
    if (on[s] || t === line[0]) { on[s] = 1; continue; }
    cost.fill(Infinity); back.fill(-1); cost[s] = 0;
    const heap = new Heap();
    heap.push(0, s);
    let end = -1;
    for (let left = 45000; heap.size && left; left--) {
      const i = heap.pop();
      if (on[i]) { end = i; break; }
      const x = i % W, y = (i - x) / W, c0 = cost[i];
      for (const [a, b] of STEPS) {
        const u = x + a, v = y + b, j = v * W + u;
        if (u < 0 || v < 0 || u >= W || v >= H || g.elevation[j] < 0 || g.lake[j]) continue;
        const c = c0 + (a && b ? 1.414 : 1) * (hard[g.biome[j]] + Math.abs(g.elevation[j] - g.elevation[i]) * 90 + (g.flow[j] > g.river * 4 ? 3 : 0));
        if (c < cost[j] - 1e-6) { cost[j] = c; back[j] = i; heap.push(c, j); }
      }
    }
    if (end < 0) { on[s] = 1; continue; }   // an island: its own roads start here
    /** @type {[number, number][]} */
    const points = [];
    for (let i = end; i >= 0; i = back[i]) { points.push([i % W + 0.5, Math.floor(i / W) + 0.5]); on[i] = 1; }
    out.push({ points, kind: t.tier === 'village' ? 'path' : 'road' });
  }
  return out;
}

const GENERATORS = /** @type {Record<string, typeof region1>} */ ({ 'region@1': region1 });
/** @param {string} generator @param {any} input */
function make(generator, input) {
  const g = GENERATORS[generator];
  if (!g) throw new Error('This map was made by a newer version of Inkwright, so it can\'t be shown here.');
  return g(input);
}

module.exports = { make, places: places1, settle, roads, onMap, frame, W, H };
