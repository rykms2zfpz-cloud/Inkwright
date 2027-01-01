// Star systems and galaxies from a seed (Builders M16 item 20, ADR 080). Pure, like the planets: the same seed gives the same
// sky. A star system is a row of orbits; the author's planets take their place on them, the rest are suggestions.
const { rng, childSeed } = require('./rng.cjs');

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
/** Radius in km by type, a little varied. */
const RADIUS = /** @type {Record<string, [number, number]>} */ ({ 'gas-giant': [45000, 78000], 'ice-giant': [20000, 30000], 'barren-rock': [1500, 4200], 'lava-world': [3000, 7500], 'low-gravity': [2800, 4200], 'high-gravity': [8500, 11500], 'ocean-world': [6000, 8500] });

/**
 * `system@1`. @param {{ seed: number, star: any }} o the star's entry in space.json
 * @returns {{ sun: number, warm: [number, number], orbits: { slot: number, au: number, type: string, radiusKm: number, days: number, turn: number, moons: number, name: string }[] }}
 *   sun: brightness (1 is the Sun's); warm: from and to where water stays liquid, in AU; turn: where on the orbit, 0–1; a belt has radius 0
 */
function system1({ seed, star }) {
  const r = rng(childSeed(seed, 'system@1')), mass = Math.min(20, Math.max(0.08, Number(star?.params?.massSun) || 1));
  const sun = star?.kind === 'remnant' ? 0.05 : star?.id === 'red-giant' ? 60 : Math.pow(mass, 3.5), reach = Math.sqrt(sun);
  const pick = (/** @type {string[]} */ xs) => xs[Math.floor(r() * xs.length)];
  const inner = 1 + Math.floor(r() * 3), outer = 3 + Math.floor(r() * 4), home = reach * (0.98 + r() * 0.2);
  /** @type {number[]} */
  const au = [home];
  for (let i = 0, a = home; i < inner; i++) { a /= 1.35 + r() * 0.35; au.unshift(a); }
  for (let i = 0, a = home; i < outer; i++) { a *= 1.45 + r() * 0.5; au.push(a); }
  let belt = false;
  const orbits = au.map((a, slot) => {
    const heat = a / reach;   // 1 is as warm as the Earth, more is colder
    let type = heat < 0.45 ? pick(['lava-world', 'barren-rock', 'barren-rock']) : heat < 0.85 ? pick(['barren-rock', 'desert-world', 'high-gravity', 'low-gravity']) : heat < 1.35 ? pick(['ocean-world', 'desert-world', 'earth-like', 'jungle-world', 'low-gravity'])
      : heat < 2.6 ? pick(['desert-world', 'ice-world', 'barren-rock', 'low-gravity']) : heat < 12 ? pick(['gas-giant', 'gas-giant', 'ice-giant', 'ice-world']) : pick(['ice-giant', 'ice-world', 'barren-rock']);
    if (!belt && heat > 1.7 && r() < 0.3) { belt = true; type = 'asteroid-belt'; }
    const [lo, hi] = RADIUS[type || ''] || [5000, 7200], size = lo + r() * (hi - lo), giant = size > 15000;
    return { slot, au: a, type: type || '', radiusKm: type === 'asteroid-belt' ? 0 : Math.round(size), days: 365.25 * Math.sqrt(a ** 3 / mass), turn: r(), moons: type === 'asteroid-belt' ? 0 : giant ? 4 + Math.floor(r() * 40) : Math.floor(r() * r() * 4), name: ROMAN[slot] || String(slot + 1) };
  });
  return { sun, warm: [reach * 0.85, reach * 1.35], orbits };
}

/**
 * The orbits with the author's planets on them. A planet that was kept from a suggestion has its `slot`; another takes the free
 * orbit nearest to where its type belongs. @param {ReturnType<typeof system1>} sys @param {any[]} bodies the planets in the system @param {any} lib
 * @returns {{ orbits: any[], extra: { id: string, name: string }[] }} an orbit with a planet of the author's has its id as `body`
 */
function settle(sys, bodies, lib) {
  /** @type {Map<number, any>} */
  const on = new Map();
  /** @type {any[]} */
  const extra = [];
  for (const b of bodies) if (Number.isInteger(b.slot) && b.slot >= 0 && b.slot < sys.orbits.length && !on.has(b.slot)) on.set(b.slot, b);
  const reach = Math.sqrt(sys.sun);
  for (const b of bodies) {
    if ([...on.values()].includes(b)) continue;
    const t = lib.celestial.get(b.template), best = !t || t.habitable ? 1.05 : b.template === 'lava-world' ? 0.3 : ['gas-giant', 'ice-giant'].includes(b.template) ? 5 : b.template === 'ice-world' ? 3 : 0.6;
    const free = sys.orbits.filter(o => !on.has(o.slot)).sort((x, y) => Math.abs(Math.log(x.au / reach / best)) - Math.abs(Math.log(y.au / reach / best)))[0];
    if (free) on.set(free.slot, b); else extra.push(b);
  }
  return { orbits: sys.orbits.map(o => { const b = on.get(o.slot); return b ? { ...o, body: b.id, name: b.name, type: b.template || o.type } : o; }), extra: extra.map(b => ({ id: b.id, name: b.name })) };
}

/**
 * `galaxy@1`: stars as points, seen from above, the middle at 0 and the rim at about 1. @param {{ seed: number, type: string }} o
 * @returns {{ count: number, at: Float32Array, tone: Uint8Array, clouds: { x: number, y: number, size: number, tone: number }[], places: [number, number][] }}
 *   at: x, y and height of each star; tone: 0 old and yellow, 1 white, 2 young and blue; places: spots for named systems, in order
 */
function galaxy1({ seed, type }) {
  const r = rng(childSeed(seed, 'galaxy@1')), round = () => { let s = 0; for (let i = 0; i < 4; i++) s += r(); return (s - 2) / 2; };   // a soft bell from -1 to 1
  const count = type === 'dwarf-galaxy' ? 3500 : 11000, at = new Float32Array(count * 3), tone = new Uint8Array(count), arms = 2 + Math.floor(r() * 3), wind = 2.6 + r() * 1.8, turn = r() * Math.PI * 2;
  /** A place in the disc: on an arm, on the ring, or in a ball. */
  const spot = () => {
    if (type === 'elliptical-galaxy' || type === 'dwarf-galaxy') { const d = Math.pow(r(), 1.7), a = r() * Math.PI * 2; return { x: d * Math.cos(a), y: d * Math.sin(a) * 0.75, z: round() * 0.35 * (1 - d * 0.6), young: type === 'dwarf-galaxy' ? 0.3 : 0.03 }; }
    if (type === 'ring-galaxy' && r() < 0.75) { const a = r() * Math.PI * 2, d = 0.78 + round() * 0.13; return { x: d * Math.cos(a), y: d * Math.sin(a), z: round() * 0.03, young: 0.7 }; }
    if (type === 'ring-galaxy' || r() < 0.24) { const d = Math.pow(r(), 1.5) * 0.24, a = r() * Math.PI * 2; return { x: d * Math.cos(a), y: d * Math.sin(a), z: round() * 0.12, young: 0.02 }; }
    const d = 0.1 + 0.9 * Math.pow(r(), 0.75), a = turn + Math.floor(r() * arms) * 2 * Math.PI / arms + wind * Math.log(d * 8 + 0.4) + round() * (0.5 + 0.25 / (d + 0.3));
    return { x: d * Math.cos(a), y: d * Math.sin(a), z: round() * 0.035, young: 0.45 };
  };
  for (let i = 0; i < count; i++) { const s = spot(); at.set([s.x, s.y, s.z], i * 3); const t = r(); tone[i] = t < s.young ? 2 : t < s.young + 0.3 ? 1 : 0; }
  const clouds = Array.from({ length: type === 'elliptical-galaxy' ? 0 : 16 }, () => { const s = spot(); return { x: s.x, y: s.y, size: 0.05 + r() * 0.08, tone: r() < 0.6 ? 2 : 0 }; });
  const places = Array.from({ length: 200 }, () => { const s = spot(); return /** @type {[number, number]} */ ([s.x * 0.92, s.y * 0.92]); });
  return { count, at, tone, clouds, places };
}

const GENERATORS = /** @type {Record<string, any>} */ ({ 'system@1': system1, 'galaxy@1': galaxy1 });
/** @param {string} generator @param {any} input */
function make(generator, input) {
  const g = GENERATORS[generator];
  if (!g) throw Object.assign(new Error('This place was made by a newer version of Inkwright, so it can\'t be shown here.'), { code: 'WORLD_GENERATOR' });
  return g(input);
}

module.exports = { make, settle };
