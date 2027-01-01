// Reads a map from Azgaar's Fantasy Map Generator (M16 item 22, ADR 081): Tools → Export → JSON → Full. The format changes
// between versions, so everything but the cells may be missing, and what is not known here is ignored.
const { W, H } = require('./region.cjs');

const err = (/** @type {string} */ m) => Object.assign(new Error(m), { code: 'WORLD_IMPORT' });
/** Its biomes by name, since a map's author can change the list. The first match counts. @type {[RegExp, string][]} */
const BIOMES = [[/glacier|ice|snow/i, 'ice-sheet'], [/cold desert/i, 'cold-desert'], [/desert|dune/i, 'desert'], [/savann?a/i, 'savanna'], [/steppe/i, 'steppe'], [/tropical|jungle/i, 'rainforest'], [/taiga|boreal|conif/i, 'boreal-forest'], [/forest|wood/i, 'temperate-forest'],
  [/tundra/i, 'tundra'], [/wetland|swamp|marsh|bog/i, 'swamp'], [/volcan|lava/i, 'volcanic'], [/mountain|alpine/i, 'mountains'], [/grass|meadow|prairie|plain/i, 'grassland']];
const num = (/** @type {any} */ v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const text = (/** @type {any} */ v, /** @type {string} */ d) => (typeof v === 'string' && v.trim() ? v.replace(/<[^>]*>/g, '').trim().slice(0, 120) : d);
const list = (/** @type {any} */ v) => /** @type {any[]} */ (Array.isArray(v) ? v : []);
const live = (/** @type {any} */ o) => o && typeof o === 'object' && !o.removed;

/** @param {any} j the parsed file @param {any[]} biomes the library's @returns the map as a region: a grid, towns, roads, rivers and states */
function read(j, biomes) {
  const pack = j?.pack || j?.cells, cells = list(pack?.cells).filter(c => c && Array.isArray(c.p) && Number.isFinite(c.p[0]) && Number.isFinite(c.p[1]) && Number.isFinite(c.h));
  if (!pack || typeof pack !== 'object' || (!cells.length && !list(pack.burgs).length)) throw err('This file is not a map from Azgaar\'s Fantasy Map Generator. Export it there as JSON, with "Full".');
  if (cells.length < 20) throw err('This export has no land in it. In Azgaar\'s generator choose the JSON export "Full", not "Minimal".');
  const reach = (/** @type {number} */ k) => cells.reduce((m, c) => Math.max(m, c.p[k]), 1);
  const width = num(j.info?.width) || reach(0), height = num(j.info?.height) || reach(1), k = Math.max(width / W, height / H);   // map points per step; the map keeps its shape
  const w = Math.max(8, Math.min(W, Math.round(width / k))), h = Math.max(8, Math.min(H, Math.round(height / k)));
  const mile = /^(mi|mile)/i.test(String(j.settings?.distanceUnit || '')) ? 1.609 : 1, km = Math.round(width * (num(j.settings?.distanceScale) || 3) * mile);

  const names = Array.isArray(pack.biomes) ? pack.biomes.map((/** @type {any} */ b) => b?.name) : list((pack.biomes || j.biomesData || j.biomes)?.name), id = (/** @type {string} */ x) => biomes.findIndex(b => b.id === x);
  const known = new Map(names.map((/** @type {any} */ n, /** @type {number} */ i) => [i, id(BIOMES.find(([re]) => re.test(String(n)))?.[1] || 'grassland')]));

  // which cell is nearest to each step: cells in boxes, looked up ring by ring
  const box = Math.max(2, Math.sqrt(width * height / cells.length) * 1.2), bw = Math.ceil(width / box) + 1, bh = Math.ceil(height / box) + 1;
  /** @type {number[][]} */
  const boxes = Array.from({ length: bw * bh }, () => []);
  cells.forEach((c, i) => boxes[Math.min(bh - 1, Math.max(0, Math.floor(c.p[1] / box))) * bw + Math.min(bw - 1, Math.max(0, Math.floor(c.p[0] / box)))]?.push(i));
  const at = (/** @type {number} */ x, /** @type {number} */ y) => {
    const a = Math.floor(x / box), b = Math.floor(y / box);
    let best = 0, far = Infinity;
    for (let r = 0; r < Math.max(bw, bh) && far > ((r - 1) * box) ** 2; r++) for (let v = b - r; v <= b + r; v++) for (let u = a - r; u <= a + r; u++) {
      if (u < 0 || v < 0 || u >= bw || v >= bh || Math.max(Math.abs(u - a), Math.abs(v - b)) !== r) continue;
      for (const i of boxes[v * bw + u] || []) { const d = (cells[i].p[0] - x) ** 2 + (cells[i].p[1] - y) ** 2; if (d < far) { far = d; best = i; } }
    }
    return best;
  };
  const states = list(pack.states).flatMap((s, i) => (i && live(s) ? [{ id: num(s.i, i), name: text(s.fullName || s.name, `State ${i}`), colour: /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : '', form: text(s.formName || s.form, '') }] : [])).slice(0, 250);
  const place = new Map(states.map((s, i) => [s.id, i + 1]));
  let elevation = new Float32Array(w * h);
  const biome = new Uint8Array(w * h), state = new Uint8Array(w * h), deep = id('deep-ocean'), shallow = id('coastal-sea');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, c = cells[at((x + 0.5) * k, (y + 0.5) * k)], up = Math.min(100, Math.max(0, c.h));   // 20 is the first land
    elevation[i] = up >= 20 ? 0.02 + (up - 20) / 80 : (up - 20) / 20.5 - 0.02;
    biome[i] = up < 20 ? (up > 12 ? shallow : deep) : known.get(num(c.biome, -1)) ?? id('grassland');
    if (up >= 20) state[i] = place.get(num(c.state)) || 0;
  }
  // the heights of whole cells are stairs: smooth them, but let land stay land
  for (let t = 0; t < 3; t++) { const was = elevation, of = (/** @type {number} */ i) => /** @type {number} */ (was[i]); elevation = was.map((v, i) => { const x = i % w, s = (of(x ? i - 1 : i) + of(x < w - 1 ? i + 1 : i) + of(i >= w ? i - w : i) + of(i < w * (h - 1) ? i + w : i) + 2 * v) / 6; return v >= 0 ? Math.max(0.004, s) : Math.min(-0.004, s); }); }

  const spot = (/** @type {any} */ x, /** @type {any} */ y) => /** @type {[number, number]} */ ([Math.round(Math.min(w, Math.max(0, x / k)) * 10) / 10, Math.round(Math.min(h, Math.max(0, y / k)) * 10) / 10]);
  const byId = new Map(cells.map(c => [c.i, c])), line = (/** @type {any[]} */ pts) => pts.filter(q => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])).map(q => spot(q[0], q[1]));
  const rate = (num(j.settings?.populationRate) || 1000) * (num(j.settings?.urbanization) || 1);
  const towns = list(pack.burgs).filter(b => live(b) && Number.isFinite(b.x) && Number.isFinite(b.y)).map((b, i) => {
    const [x, y] = spot(b.x, b.y), population = Math.round(num(b.population) * rate);
    return { key: num(b.i, i + 1), name: text(b.name, `Town ${i + 1}`), x, y, tier: population >= 10000 ? 'city' : population >= 1000 ? 'town' : 'village', population, port: !!b.port, capital: !!b.capital, state: place.get(num(b.state)) || 0 };
  }).sort((a, b) => Number(b.capital) - Number(a.capital) || b.population - a.population).slice(0, 2000);
  const rivers = list(pack.rivers).filter(live).map(r => ({ points: line(list(r.points).length ? r.points : list(r.cells).map(c => byId.get(c)?.p)), width: Math.min(4, 0.6 + num(r.width, 1) * 0.35), ...(r.name ? { name: text(r.name, '') } : {}) })).filter(r => r.points.length > 1);
  const roads = list(pack.routes).filter(r => live(r) && !/sea/i.test(String(r.group))).map(r => ({ points: line(list(r.points)), kind: /trail|path/i.test(String(r.group)) ? 'path' : 'road' })).filter(r => r.points.length > 1);
  return { name: text(j.info?.mapName || j.settings?.mapName, 'Imported map'), w, h, km, elevation, biome, state, states, towns, rivers, roads };
}

const b64 = (/** @type {Uint8Array} */ a) => Buffer.from(a).toString('base64');
/** The map for its file: heights in 255 steps, biomes by their id so that a longer library doesn't shift them. @param {ReturnType<typeof read>} m @param {any[]} biomes */
function pack(m, biomes) {
  return { schemaVersion: 1, source: 'azgaar', w: m.w, h: m.h, km: m.km, biomes: biomes.map(b => b.id), elevation: b64(Uint8Array.from(m.elevation, v => Math.round(Math.max(-1, Math.min(1, v)) * 127) + 128 + (v < 0 && v > -0.004 ? -1 : 0))), biome: b64(m.biome), state: b64(m.state), states: m.states, towns: m.towns, rivers: m.rivers, roads: m.roads };
}
/** @param {any} f a stored map @param {any[]} biomes */
function unpack(f, biomes) {
  const bytes = (/** @type {any} */ s) => new Uint8Array(Buffer.from(String(s || ''), 'base64')), size = f?.w * f?.h, high = bytes(f?.elevation), kinds = bytes(f?.biome), state = bytes(f?.state);
  if (f?.schemaVersion !== 1 || !(size > 0) || high.length !== size || kinds.length !== size || state.length !== size) throw err('The file of this map is damaged or from a newer version of Inkwright.');
  const grass = biomes.findIndex(b => b.id === 'grassland'), of = list(f.biomes).map(id => { const i = biomes.findIndex(b => b.id === id); return i < 0 ? grass : i; });
  const n = size;
  return { w: f.w, h: f.h, km: f.km, elevation: Float32Array.from(high, v => (v - 128) / 127 + (v === 128 ? 0.002 : 0)), biome: Uint8Array.from(kinds, v => of[v] ?? grass), state, lake: new Uint8Array(n), states: list(f.states), towns: list(f.towns), rivers: list(f.rivers), roads: list(f.roads) };
}

module.exports = { read, pack, unpack };
