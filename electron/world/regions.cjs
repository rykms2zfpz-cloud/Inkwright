// The region maps of a novel (M16 item 22, ADR 081): cut from the planet they are on, or imported. What is generated is made
// again each time; an imported map has its own file beside the places, `.margin/inkwright/world/maps/<id>.json`.
const W = require('./store.cjs');
const P = require('./planet.cjs');
const A = require('./azgaar.cjs');
const N = require('./peoples.cjs');
const { work } = require('./planets.cjs');

const MAP = (/** @type {string} */ id) => `${W.DIR}/maps/${id}.json`;
const gone = () => new Error('This place is no longer there.');
/** A plane without a planet around the region has its own weather. */
const CLIMATE = /** @type {Record<string, { warmth: number, rain: number }>} */ ({ hell: { warmth: 45, rain: 0.05 }, underworld: { warmth: 2, rain: 0.35 }, heaven: { warmth: 20, rain: 0.55 } });

/** What the worker needs to make a region's map. @param {any[]} nodes @param {any} node @param {any} lib */
function inputOf(nodes, node, lib) {
  let up = node;
  while (up && !['body', 'plane'].includes(up.scale)) up = nodes.find(n => n.id === up.parent);
  const planet = up?.scale === 'body' ? P.inputOf(up, W.lawsAt(nodes, up.id, lib).laws, lib) : null;
  if (up?.scale === 'body' && !planet) return null;
  const people = planet && !planet.dead && !planet.hot ? N.inputOf(up, lib, planet.energy > 0) : null;
  return { generator: node.generator, seed: node.seed, at: node.at || null, people, planet: planet && { generator: up.generator, input: planet }, ...(planet ? {} : CLIMATE[up?.kind] || {}),
    biomes: [...lib.biomes.values()], sizes: Object.fromEntries([...lib.settlements.values()].map((/** @type {any} */ s) => [s.id, s.population])) };
}

/** A region's map with the author's towns on it. @param {any} novel @param {string} id @param {any} lib */
async function view(novel, id, lib) {
  const { nodes } = W.list(novel), node = nodes.find(n => n.id === id), biomes = [...lib.biomes.values()];
  if (node?.scale !== 'region') throw gone();
  const imported = node.generator === 'azgaar@1', input = imported ? null : inputOf(nodes, node, lib);
  if (!imported && !input) return { map: null, why: 'The place this region is on has no ground to make a map of.' };
  const map = imported ? A.unpack(novel.load(MAP(id), null), biomes) : { ...await work('region', input) };
  if (!imported && map.states) { let up = node; while (up.scale !== 'body') up = nodes.find(n => n.id === up.parent); map.states = N.renamed(up, map.states, lib); }
  const kids = nodes.filter(n => n.parent === id && n.scale === 'settlement'), taken = new Map(kids.filter(k => Number.isInteger(k.slot)).map(k => [k.slot, k])), rest = kids.filter(k => !Number.isInteger(k.slot));
  const towns = map.towns.map((/** @type {any} */ t) => { const k = taken.get(t.key) || (imported ? undefined : rest.shift()); return k ? { ...t, id: k.id, name: k.name } : t; });
  return { map: { ...map, towns }, imported, organizations: Object.fromEntries([...lib.organizations.values()].map(o => [o.id, o.name])), biomes: biomes.map(b => ({ id: b.id, name: b.name, description: b.description, colour: b.colour })) };
}

/** A town of the map becomes a place of the author's. @param {any} novel @param {string} id @param {number} key @param {any} lib */
async function keep(novel, id, key, lib) {
  const { map } = await view(novel, id, lib), t = map?.towns.find((/** @type {any} */ x) => x.key === key);
  if (!t || t.id) throw new Error('This town is a place of yours already.');
  const size = lib.settlements.get(t.tier), state = map.states?.[t.state - 1]?.name;
  const node = W.add(novel, { parent: id, scale: 'settlement', name: t.name, slot: key, kind: size?.name.toLowerCase() || t.tier, notes: `${size?.name || 'Town'}${t.capital ? ' and capital' : ''}${state ? ` of ${state}` : ''}, about ${t.population.toLocaleString('en')} people.${t.race ? ` Mostly ${t.race.toLowerCase()}.` : ''}${t.port ? ' It has a harbour.' : ''}${t.orgs?.length ? ` Here: ${t.orgs.map((/** @type {string} */ o) => lib.organizations.get(o).name).join(', ')}.` : ''}` });
  return { node, ...W.list(novel) };
}

/** Reads an exported map and puts it into a place as a region. @param {any} novel @param {string} parent @param {string} file @param {any} lib */
async function importMap(novel, parent, file, lib) {
  W.get(novel, parent);
  const m = await work('azgaar', { file, biomes: [...lib.biomes.values()].map(b => ({ id: b.id })) });
  const node = W.add(novel, { parent, scale: 'region', name: m.name, generator: 'azgaar@1', notes: `Imported from Azgaar's Fantasy Map Generator: ${m.map.towns.length} towns, ${m.map.states.length} states.` });
  try { novel.store(MAP(node.id), m.map); } catch (e) { W.remove(novel, node.id); throw e; }
  return { node, ...W.list(novel) };
}

module.exports = { view, keep, importMap, inputOf };
