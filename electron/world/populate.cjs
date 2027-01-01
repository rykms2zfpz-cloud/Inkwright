// Who lives where (Builders M16 item 23, ADR 082): peoples spread from their homelands, states grow from capitals, towns
// stand where they can feed themselves, and neighbours like each other or don't. Pure, like the planet it runs on.
const { rng, childSeed } = require('./rng.cjs');
const { Heap } = require('./planet.cjs');
const { placeName } = require('./names.cjs');

/** Where a people lives when the planet's climate makes no such land: caves lie under mountains. */
const NEAR = /** @type {Record<string, string[]>} */ ({ caverns: ['mountains', 'hills', 'alpine'], underdark: ['mountains', 'badlands', 'hills'], 'ancient-forest': ['temperate-forest', 'boreal-forest'], 'spirit-realm-edge': ['ancient-forest', 'temperate-forest'], 'floating-isles': ['alpine', 'mountains'], volcanic: ['badlands', 'mountains'], 'mana-wastes': ['badlands', 'desert'],
  urban: ['grassland', 'river-valley', 'coast'], 'city-ruins': ['badlands', 'swamp'], swamp: ['river-valley', 'rainforest'], steppe: ['grassland', 'cold-desert'], hills: ['temperate-forest', 'grassland', 'mountains'], 'river-valley': ['grassland', 'coast'], savanna: ['grassland'] });
const STYLE = /** @type {Record<string, string>} */ ({ elven: 'flowing', fey: 'flowing', celestial: 'flowing', plant: 'flowing', dwarven: 'hard', giant: 'hard', draconic: 'hard', 'hybrid-body': 'hard', orcish: 'harsh', goblinoid: 'harsh', fiendish: 'harsh', reptilian: 'hissing', aquatic: 'hissing', insectoid: 'hissing', beastkin: 'bright', avian: 'bright', spirit: 'hissing' });
const OWN = /** @type {Record<string, string>} */ ({ draconic: 'dragon-dominion', spirit: 'undead-kingdom', fey: 'fey-court', insectoid: 'hive' });
const CALL = /** @type {Record<string, (n: string, capital: string) => string>} */ ({ tribe: n => `${n} Tribe`, 'clan-confederation': n => `Clans of ${n}`, 'city-state': (_, c) => `Free City of ${c}`, 'feudal-kingdom': n => `Kingdom of ${n}`, 'absolute-monarchy': n => `Crown of ${n}`, empire: n => `${n} Empire`, theocracy: n => `Holy Land of ${n}`, magocracy: n => `Magocracy of ${n}`,
  'merchant-republic': n => `Republic of ${n}`, 'elective-monarchy': n => `Electorate of ${n}`, 'dragon-dominion': n => `Dominion of ${n}`, 'undead-kingdom': n => `Silent Realm of ${n}`, 'fey-court': n => `Court of ${n}`, hive: n => `Hive of ${n}`, 'planetary-union': n => `${n} Union`, 'system-empire': n => `${n} Dominion`, 'corporate-state': n => `${n} Company`, 'frontier-zone': n => `${n} Frontier`, 'galactic-empire': n => `${n} Empire`, 'galactic-council': n => `Council of ${n}` });
const called = (/** @type {string} */ type, /** @type {string} */ n, capital = n) => (CALL[type] || (x => x))(n, capital);
const aquatic = (/** @type {any} */ race) => race.habitats.includes('coastal-sea');

/**
 * `populate@1`: a planet's peoples. @param {any} p the planet @param {{ seed: number, races: any[], states?: number | undefined, biomes: any[], organizations?: string[] }} o races: from the library, at least one; states: how many, or as many as fit
 * @returns culture and state: one number per cell, 0 for nobody, else the place in `races` or `states` + 1; relations: what `a` is to `b`, a < b, both places in `states`
 */
function populate1(p, { seed, races, states: want, biomes, organizations = [] }) {
  const n = p.count, s = (/** @type {string} */ k) => childSeed(seed, `populate@1:${k}`), sea = (/** @type {number} */ i) => p.elevation[i] < 0, food = (/** @type {number} */ i) => biomes[p.biome[i]].habitability;
  const each = (/** @type {number} */ i, /** @type {(j: number) => void} */ f) => { for (let k = p.start[i]; k < p.start[i + 1]; k++) f(p.next[k]); };
  const apart = (/** @type {number} */ a, /** @type {number} */ b) => Math.hypot(p.points[a * 3] - p.points[b * 3], p.points[a * 3 + 1] - p.points[b * 3 + 1], p.points[a * 3 + 2] - p.points[b * 3 + 2]) / Math.sqrt(4 * Math.PI / n);   // in cells

  // 1. how well each people does on each kind of land, and from its homelands outwards who gets there first
  const likes = races.map(race => biomes.map(b => { const fit = race.habitats.includes(b.id) ? 1 : race.habitats.some((/** @type {string} */ h) => NEAR[h]?.includes(b.id)) ? 0.7 : 0; return fit * (0.4 + 0.6 * b.habitability) + (1 - fit) * 0.35 * b.habitability; }));
  const well = (/** @type {number} */ r, /** @type {number} */ i) => (sea(i) !== aquatic(races[r]) || p.lake[i] ? 0 : aquatic(races[r]) ? (biomes[p.biome[i]].id === 'coastal-sea' ? 0.8 : 0) : likes[r][p.biome[i]]);
  const culture = new Uint8Array(n), r1 = rng(s('homes')), cost = new Float64Array(n).fill(Infinity), owner = new Uint8Array(n);
  const spread = new Heap();
  /** @type {number[]} */
  const homes = [];
  const rounds = Math.max(1, Math.min(3, Math.round(7 / races.length)));
  for (let k = 0; k < rounds; k++) for (let r = 0; r < races.length; r++) {
    let best = -1, top = 0;
    for (let t = 0; t < 400; t++) { const i = Math.floor(r1() * n), v = well(r, i) * (0.7 + 0.3 * r1()) * Math.min(1, homes.reduce((m, h) => Math.min(m, apart(h, i)), 99) / 14); if (v > top) { top = v; best = i; } }
    if (best < 0) for (let i = 0; i < n && best < 0; i++) if (well(r, i) > 0) best = i;
    if (best >= 0 && cost[best] > 0) { homes.push(best); cost[best] = 0; owner[best] = r + 1; spread.push(0, best); }
  }
  while (spread.size) {
    const i = spread.pop(), r = owner[i] - 1, wet = aquatic(races[r]), from = cost[i];
    each(i, j => { if (sea(j) !== sea(i) && wet) return; const v = well(r, j), c = from + (sea(j) && !wet ? 7 : 0.25 + 0.6 / (v + 0.07)); if (c < cost[j] - 1e-9) { cost[j] = c; owner[j] = r + 1; spread.push(c, j); } });
  }
  let peopled = 0;
  for (let i = 0; i < n; i++) if (owner[i] && well(owner[i] - 1, i) > 0.12) { culture[i] = owner[i]; peopled++; }

  // 2. where towns do well; the best places far enough apart become capitals, every people gets one
  const r2 = rng(s('towns')), worth = new Float32Array(n), good = [];
  for (let i = 0; i < n; i++) {
    if (!culture[i]) continue;
    let coast = false;
    each(i, j => { if (sea(j) !== sea(i)) coast = true; });
    worth[i] = well(culture[i] - 1, i) * (coast ? 1.3 : 1) * (1 + Math.min(0.5, p.flow[i] / p.river / 3)) * (0.75 + 0.5 * r2());
    good.push(i);
  }
  good.sort((a, b) => worth[b] - worth[a] || a - b);
  const count = Math.min(200, peopled, Math.max(1, want || Math.min(26, Math.max(Math.min(4, races.length), Math.round(peopled / 420)))));
  /** @type {number[]} */
  const seats = [];
  for (let r = 1; r <= races.length && seats.length < count; r++) { const i = good.find(c => culture[c] === r); if (i !== undefined) seats.push(i); }
  for (let gap = Math.sqrt(peopled / count) * 0.95; seats.length < count && gap > 0.5; gap *= 0.75) for (const i of good) { if (seats.length >= count) break; if (seats.every(c => apart(c, i) > gap)) seats.push(i); }

  // 3. states grow until they meet or the land gets too hard
  const state = new Uint8Array(n), far = new Float64Array(n).fill(Infinity), grow = new Heap(), r3 = rng(s('states')), power = seats.map(() => 0.6 + r3() * r3() * 1.5 + r3() * 0.3), limit = Math.sqrt(peopled / count) * 2.1;
  seats.forEach((c, k) => { far[c] = 0; state[c] = k + 1; grow.push(0, c); });
  while (grow.size) {
    const i = grow.pop(), k = state[i], seat = seats[k - 1], wet = sea(seat), from = far[i];
    each(i, j => {
      if (wet && !sea(j)) return;
      const step = sea(j) && !wet ? 3.2 : 0.55 + (1 - food(j)) * 1.6 + (culture[j] !== culture[seat] ? (culture[j] ? 1.4 : 0.8) : 0) + Math.max(0, p.elevation[j] - 0.45) * 4 + (p.flow[j] > p.river ? 0.3 : 0), c = from + step / power[k - 1];
      if (c < far[j] - 1e-9 && c < limit) { far[j] = c; state[j] = k; grow.push(c, j); }
    });
  }
  for (let i = 0; i < n; i++) if (sea(i) !== (state[i] ? sea(seats[state[i] - 1]) : false) || (!culture[i] && food(i) < 0.06)) state[i] = 0;   // the way over the sea belongs to nobody

  // 4. people, towns, and what each state is
  const km2 = 4 * Math.PI * 6371 * 6371 / n, live = new Float64Array(seats.length + 1), size = new Uint32Array(seats.length + 1), used = new Set(), names = rng(s('names'));
  for (let i = 0; i < n; i++) if (culture[i]) { live[state[i]] += well(culture[i] - 1, i) * km2 * 14; size[state[i]]++; }
  const style = (/** @type {number} */ i) => STYLE[races[(culture[i] || 1) - 1].family] || 'plain';
  /** @type {any[]} */
  const towns = [];
  const rank = new Uint16Array(seats.length + 1);
  const town = (/** @type {number} */ i, capital = false) => {
    const k = state[i], people = Math.min(1.2e6, Math.max(700, live[k] * (k ? 0.01 : 0.001) / (++rank[k]) ** 0.9 * (0.6 + names() * 0.8)));
    let port = false;
    each(i, j => { if (sea(j) !== sea(i)) port = true; });
    const tier = people >= 10000 ? 'city' : people >= 1000 ? 'town' : 'village', orgs = organizations.length && tier !== 'village' ? [...new Set(Array.from({ length: tier === 'city' ? 3 : 1 }, () => organizations[Math.floor(names() * organizations.length)]))] : [];
    towns.push({ cell: i, name: placeName(names, style(i), used), population: Math.round(people / 100) * 100, tier, capital, port, state: k, race: culture[i], orgs });
  };
  seats.forEach(c => town(c, true));
  for (const i of good) { if (towns.length >= Math.min(260, count * 11)) break; if (worth[i] < 0.42) break; if (towns.every(t => apart(t.cell, i) > 2.3)) town(i); }
  const mean = size.slice(1).reduce((a, b) => a + b, 0) / seats.length;
  const states = seats.map((c, k) => {
    const race = races[culture[c] - 1], x = r3(), share = size[k + 1] / (mean || 1), clans = /tribe|clan|herd|pack|warren/i.test(race.society);
    const type = OWN[race.family] || (size[k + 1] < 14 ? (clans ? 'tribe' : 'city-state') : share > 1.9 ? 'empire' : clans && x < 0.75 ? 'clan-confederation' : p.energy[c] > 1.6 && x < 0.5 ? 'magocracy' : towns[k].port && x < 0.35 ? 'merchant-republic' : x < 0.5 ? 'theocracy' : x < 0.62 ? 'elective-monarchy' : x < 0.75 ? 'absolute-monarchy' : 'feudal-kingdom');
    return { name: called(type, placeName(r3, style(c), used), towns[k].name), type, race: culture[c], capital: k, cells: size[k + 1], population: Math.round(live[k + 1] / 1000) * 1000 };
  });

  // 5. neighbours
  const touch = new Map();
  for (let i = 0; i < n; i++) if (state[i]) each(i, j => { if (state[j] > state[i]) { const k = state[i] * 1000 + state[j]; touch.set(k, (touch.get(k) || 0) + 1); } });
  const r5 = rng(s('relations')), relations = [];
  for (const k of [...touch.keys()].sort((a, b) => a - b)) {
    const a = Math.floor(k / 1000) - 1, b = k % 1000 - 1, A = states[a], B = states[b], other = A.race !== B.race, wary = other && (races[A.race - 1].distrusted || races[B.race - 1].distrusted);
    const heat = r5() + (other ? 0.1 : 0) + (wary ? 0.28 : 0) + Math.min(0.1, touch.get(k) / 400), small = A.population < B.population ? A : B, large = small === A ? B : A;
    const type = large.population > small.population * 6 && r5() < 0.4 ? (small === A ? 'vassal' : 'overlord') : heat > 1.12 ? 'at-war' : heat > 0.95 ? 'cold-war' : heat > 0.72 ? 'rival' : heat > 0.5 ? 'neutral' : heat > 0.27 ? 'trade-partner' : 'ally';
    relations.push({ a, b, type });
  }
  return { culture, state, towns, states, relations, races: races.map(r => r.name), families: races.map(r => r.family) };
}

/**
 * `realms@1`: who holds what among the stars. @param {{ seed: number, races: any[], galaxy?: any, orbits?: any[], habitable?: string[] }} o a galaxy from space.cjs, or the orbits of a star system and the types of planets that can be lived on
 */
function realms1({ seed, races, galaxy, orbits, habitable = [] }) {
  const r = rng(childSeed(seed, 'realms@1')), used = new Set(), pick = (/** @type {any[]} */ xs) => xs[Math.floor(r() * xs.length)], name = (/** @type {any} */ race) => placeName(r, STYLE[race.family] || 'plain', used).replace(/^./, c => c.toUpperCase());
  if (galaxy) {
    const count = Math.min(9, 4 + races.length);
  /** @type {number[][]} */
  const spots = [];
    for (let k = 0; k < galaxy.places.length && spots.length < count; k++) { const [x, y] = galaxy.places[galaxy.places.length - 1 - k]; if (Math.hypot(x, y) > 0.2 && spots.every(q => Math.hypot(q[0] - x, q[1] - y) > 0.36)) spots.push([x, y]); }
    const types = ['galactic-empire', 'system-empire', 'planetary-union', 'corporate-state', 'galactic-council'], power = spots.map(() => 0.65 + r() * 0.75);
    const realms = spots.map((at, k) => { const race = races[k % races.length], type = types[k] && k < 2 ? types[k] : pick(types.slice(1)); return { name: called(type, name(race)), type, race: races.indexOf(race) + 1, at }; });
    const realm = new Uint8Array(galaxy.count);
    for (let i = 0; i < galaxy.count; i++) { let best = 0.24, k = 0; spots.forEach((q, j) => { const d = Math.hypot(galaxy.at[i * 3] - q[0], galaxy.at[i * 3 + 1] - q[1]) / power[j]; if (d < best) { best = d; k = j + 1; } }); realm[i] = k; }
    return { realms, realm };
  }
  const one = r() < 0.6;
  /** @type {any[]} */
  const realms = [];
  /** @type {any[]} */
  const worlds = [];
  for (const o of orbits || []) {
    const green = habitable.includes(o.type), chance = r(), race = pick(races), people = r();
    if (o.type === 'asteroid-belt' ? chance > 0.35 : green ? chance > 0.85 && !o.body : chance > 0.3) continue;
    if (!realms.length || (!one && green)) { const type = one ? pick(['system-empire', 'planetary-union', 'corporate-state']) : pick(['planetary-union', 'corporate-state', 'frontier-zone']); realms.push({ name: called(type, name(race)), type, race: races.indexOf(race) + 1 }); }
    worlds.push({ slot: o.slot, race: races.indexOf(race) + 1, realm: realms.length - 1, population: Math.round((green ? 10 ** (6 + people * 3.6) : 10 ** (2.5 + people * 3)) / 100) * 100, kind: green ? 'world' : 'outpost' });
  }
  return { realms, worlds };
}

const GENERATORS = /** @type {Record<string, any>} */ ({ 'populate@1': populate1 });
module.exports = { populate: GENERATORS['populate@1'], realms: realms1, STYLE, called, GENERATORS };
