// Makes planets and maps off the main thread, so the window never waits (M16, ADR 079 and 081).
const { parentPort, workerData } = require('worker_threads');
const { kind, input } = workerData;

/** @type {Record<string, () => any>} */
const KINDS = {
  planet: () => require('./planet.cjs').make(input.generator, input.input),
  people: () => require('./populate.cjs').populate(require('./planet.cjs').make(input.planet.generator, input.planet.input), { ...input.people, biomes: input.planet.input.biomes }),
  region: () => {
    const R = require('./region.cjs'), { rng, childSeed } = require('./rng.cjs'), planet = input.planet && { ...require('./planet.cjs').make(input.planet.generator, input.planet.input), bare: input.planet.input.dead || input.planet.input.hot };
    let at = input.at;
    if (!at && planet) {   // no spot chosen: a coast where people can live, picked by the seed
      const r = rng(childSeed(input.seed, 'spot')), lives = (/** @type {number} */ i) => input.biomes[planet.biome[i]].habitability, all = [...Array(planet.count).keys()].filter(i => planet.elevation[i] >= 0);
      const good = all.filter(i => lives(i) >= 0.7), from = good.length ? good : all, i = from[Math.floor(r() * from.length)] || 0, d = 180 / Math.PI;
      at = { lat: Math.asin(planet.points[i * 3 + 1]) * d, lon: Math.atan2(planet.points[i * 3 + 2], planet.points[i * 3]) * d, km: 1200 };
    }
    const map = R.make(input.generator, { ...input, at: at || { lat: 0, lon: 0, km: 1200 }, planet, water: input.planet?.input.water });
    const { from, ...rest } = map;
    if (!input.people || !at || planet?.bare) return { ...rest, at, ...R.places(map, input) };
    const people = require('./populate.cjs').populate(planet, { ...input.people, biomes: input.biomes });
    return { ...rest, at, ...R.settle(map, { ...input, at, planet, people, from }) };
  },
  azgaar: () => {
    const fs = require('fs'), A = require('./azgaar.cjs');
    if (fs.statSync(input.file).size > 400e6) throw new Error('This file is too large for a map.');
    let j;
    try { j = JSON.parse(fs.readFileSync(input.file, 'utf8')); } catch { throw new Error('This file is not JSON. In Azgaar\'s generator choose Export, then JSON, then "Full".'); }
    const m = A.read(j, input.biomes);
    return { name: m.name, map: A.pack(m, input.biomes) };
  },
};

const make = KINDS[kind];
if (!make) throw new Error(`Unknown work: ${kind}`);
parentPort?.postMessage(make());
