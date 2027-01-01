// Peoples, states and realms of a novel's places (M16 item 23, ADR 082). Generated again each time; the author's choices are
// `edits` of the place: `races`, `states` (how many), `history` (another seed), `state.<n>.name`, `state.<n>.type`, `relation.<a>.<b>`.
const W = require('./store.cjs');
const P = require('./planet.cjs');
const Q = require('./populate.cjs');
const { work } = require('./planets.cjs');

const ANYWHERE = ['adventurer-guild', 'merchants-guild', 'knightly-order', 'holy-church', 'thieves-guild', 'mercenary-company', 'trading-company', 'monster-hunters-lodge', 'noble-house', 'cult'], MAGIC = ['mages-academy', 'alchemists-association', 'druid-circle'];
const edit = (/** @type {any} */ node, /** @type {string} */ path) => node.edits.find((/** @type {any} */ e) => e.path === path)?.value;

/** What the generator needs of the peoples at a place, or null while the author has chosen none. @param {any} node @param {any} lib @param {boolean} magic */
function inputOf(node, lib, magic) {
  const ids = edit(node, 'races'), races = [...new Set(Array.isArray(ids) ? ids : [])].filter(id => lib.races.has(id)).slice(0, 12).map(id => { const r = lib.races.get(id); return { id: r.id, name: r.name, family: r.family, habitats: r.habitats, society: r.society, distrusted: [...r.traits, ...r.handicaps].includes('distrusted') }; });
  if (!races.length) return null;
  const states = edit(node, 'states'), history = edit(node, 'history');
  return { seed: Number.isInteger(history) ? history : node.seed, races, states: Number.isInteger(states) ? Math.min(40, Math.max(1, states)) : undefined, organizations: [...ANYWHERE, ...(magic ? MAGIC : [])].filter(id => lib.organizations.has(id)) };
}

/** The author's names, forms and relations over the generated ones. @param {any} node @param {any[]} states @param {any} lib */
const renamed = (node, states, lib) => states.map((s, i) => { const k = s.k ?? i, name = edit(node, `state.${k}.name`), type = edit(node, `state.${k}.type`); return { ...s, k, ...(typeof name === 'string' && name.trim() ? { name: name.trim() } : {}), ...(lib.polities.has(type) ? { type } : {}) }; });

/** The peoples of a planet, a star system or a galaxy, and what can be chosen. @param {any} novel @param {string} id @param {any} lib @param {string[]} [cast] races in the Cast, offered first */
async function view(novel, id, lib, cast = []) {
  const { nodes } = W.list(novel), node = nodes.find(n => n.id === id);
  if (!node || !['body', 'system', 'galaxy'].includes(node.scale)) throw new Error('This place is no longer there.');
  const laws = W.lawsAt(nodes, id, lib).laws, magic = laws.some(l => lib.laws.get(l.id)?.category === 'magical'), input = inputOf(node, lib, magic);
  const scales = /** @type {Record<string, string[]>} */ ({ body: ['local', 'regional', 'continental', 'planetary'], system: ['planetary', 'system', 'regional'], galaxy: ['system', 'galactic', 'planetary', 'regional'] })[node.scale] || [];
  const base = { races: [...lib.races.values()].map(r => ({ id: r.id, name: r.name, family: r.family })), suggested: [...new Set([...cast, 'human', 'high-elf', 'dwarf', 'orc'])].filter(r => lib.races.has(r)).slice(0, 6), chosen: input?.races.map(r => ({ id: r.id, name: r.name })) || [],
    polities: [...lib.polities.values()].filter(p => scales.includes(p.scale)).map(p => ({ id: p.id, name: p.name, description: p.description, titles: p.titles, tensions: p.tensions })), relations: [...lib.relations.values()].filter(r => r.between !== 'people' && !['debt', 'betrayed', 'member'].includes(r.id)).map(r => ({ id: r.id, name: r.name })), organizations: Object.fromEntries([...lib.organizations.values()].map(o => [o.id, o.name])) };
  if (node.scale !== 'body') return { ...base, people: null, realms: input ? realms(node, input, nodes, lib) : null };
  const ground = P.inputOf(node, laws, lib);
  if (!ground || ground.dead || ground.hot) return { ...base, people: null, why: 'Nobody can live on the ground here. Peoples need a planet with air and food.' };
  if (!input) return { ...base, people: null };
  const people = await work('people', { planet: { generator: node.generator, input: ground }, people: input });
  return { ...base, people: { ...people, states: renamed(node, people.states, lib), relations: people.relations.map((/** @type {any} */ r) => { const type = edit(node, `relation.${r.a}.${r.b}`); return lib.relations.has(type) ? { ...r, type } : r; }) } };
}

/** @param {any} node @param {any} input @param {any[]} nodes @param {any} lib */
function realms(node, input, nodes, lib) {
  const S = require('./space.cjs'), star = lib.celestial.get(node.template) || lib.celestial.get(node.scale === 'system' ? 'yellow-dwarf' : 'spiral-galaxy');
  const o = { seed: input.seed, races: input.races, habitable: [...lib.celestial.values()].filter(c => c.habitable).map(c => c.id) };
  if (node.scale === 'galaxy') { const r = Q.realms({ ...o, galaxy: S.make(node.generator, { seed: node.seed, type: star.id }) }); return { ...r, realms: renamed(node, r.realms, lib) }; }
  const sys = S.make(node.generator, { seed: node.seed, star }), r = Q.realms({ ...o, orbits: S.settle(sys, nodes.filter(n => n.parent === node.id && n.scale === 'body'), lib).orbits });
  return { ...r, realms: renamed(node, r.realms, lib) };
}

module.exports = { view, inputOf, renamed };
