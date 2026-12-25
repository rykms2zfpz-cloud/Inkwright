// The novel's universe as a tree (Builders M16 item 19, ADR 078): one file per place in `.margin/inkwright/world/<id>.json`,
// from the whole universe down to a single tower. A place has a seed, so what is generated for it can always be made
// again, and it keeps only what the author changed. Laws come down the tree: a place has its parent's laws unless it
// switches one off or sets another.
const fs = require('fs');
const path = require('path');
const { WorldNode, Id, SCHEMA_VERSION } = require('../builders/schemas.cjs');
const { childSeed } = require('./rng.cjs');

const DIR = 'inkwright/world';
/** From the largest to the smallest. A place can only stand inside a larger one. */
const SCALES = /** @type {const} */ (['universe', 'plane', 'galaxy', 'sector', 'system', 'body', 'region', 'settlement', 'site']);
/** What makes a place of each scale. A new version gets a new number and the old one stays, so saved worlds never shift. */
const GENERATOR = /** @type {Record<string, string>} */ ({ galaxy: 'galaxy@1', system: 'system@1', body: 'planet@1', region: 'region@1' });
/** Laws that can't both hold. Setting one replaces the other. */
const EITHER = [['standard-gravity', 'low-gravity', 'high-gravity'], ['resurrection-is-possible', 'resurrection-is-impossible']];
const err = (/** @type {string} */ m, code = 'WORLD') => Object.assign(new Error(m), { code });
const rank = (/** @type {string} */ scale) => SCALES.indexOf(/** @type {any} */ (scale));

/** @param {string} id */
function fileOf(id) {
  if (!Id.safeParse(id).success) throw err(`"${id}" is not the id of a place.`, 'WORLD_ID');
  return `${DIR}/${id}.json`;
}

/**
 * Every place, each parent before its children. A file that can't be read is named in `problems` and left alone; a
 * place whose parent is missing stands at the top, so it is never hidden. @param {any} novel @returns {{ nodes: any[], problems: string[] }}
 */
function list(novel) {
  const dir = path.join(novel.dir, ...DIR.split('/'));
  /** @type {any[]} */
  const all = [];
  /** @type {string[]} */
  const problems = [];
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []) {
    const id = f.slice(0, -5);
    if (!f.endsWith('.json') || !Id.safeParse(id).success) continue;
    const r = WorldNode.safeParse(novel.load(`${DIR}/${f}`, null));
    if (r.success && r.data.id === id) all.push(r.data); else problems.push(id);
  }
  const has = new Set(all.map(n => n.id));
  /** @type {any[]} */
  const nodes = [];
  const seen = new Set();
  const walk = (/** @type {any} */ n) => {
    if (seen.has(n.id)) return;
    seen.add(n.id); nodes.push(n);
    all.filter(c => c.parent === n.id).sort((a, b) => rank(a.scale) - rank(b.scale) || (a.order ?? 0) - (b.order ?? 0) || String(a.name).localeCompare(String(b.name))).forEach(walk);
  };
  all.filter(n => !has.has(n.parent)).sort((a, b) => rank(a.scale) - rank(b.scale)).forEach(walk);
  all.forEach(walk);   // two places that name each other as parent (a file edited by hand)
  return { nodes, problems };
}

/** @param {any} novel @param {string} id */
function get(novel, id) {
  const r = WorldNode.safeParse(novel.load(fileOf(id), null));
  if (!r.success) throw err('This place is no longer there.', 'WORLD_GONE');
  return /** @type {any} */ (r.data);
}

/**
 * The laws that hold at a place, each with the place it comes from; `off` are the parent's laws switched off here.
 * @param {any[]} nodes @param {string} id @param {any} lib
 * @returns {{ laws: { id: string, from: string, params: Record<string, any> }[], off: string[] }}
 */
function lawsAt(nodes, id, lib) {
  const by = new Map(nodes.map(n => [n.id, n]));
  /** @type {any[]} */
  const line = [];
  for (let n = by.get(id); n && !line.includes(n); n = by.get(n.parent)) line.unshift(n);
  /** @type {Map<string, { id: string, from: string, params: Record<string, any> }>} */
  const held = new Map();
  for (const n of line) {
    for (const l of n.without || []) held.delete(l);
    for (const l of n.laws) {
      if (!lib.laws.has(l)) continue;
      for (const g of EITHER) if (g.includes(l)) g.forEach(x => { if (x !== l) held.delete(x); });
      held.set(l, { id: l, from: n.id, params: { ...lib.laws.get(l).params } });
    }
    for (const [key, value] of Object.entries(n.params || {})) {   // "seasons.tiltDeg": 40
      const at = key.indexOf('.'), law = held.get(key.slice(0, at));
      if (law) { law.params[key.slice(at + 1)] = value; law.from = n.id; }
    }
  }
  const own = by.get(id);
  return { laws: [...held.values()], off: (own?.without || []).filter((/** @type {string} */ l) => lib.laws.has(l) && !held.has(l)) };
}

/** @param {any} novel @param {string} name */
function freeId(novel, name) {
  const base = String(name).toLowerCase().normalize('NFKD').replace(/\p{M}+/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-$/, '') || 'place';
  let id = base;
  for (let i = 2; fs.existsSync(path.join(novel.dir, ...fileOf(id).split('/'))); i++) id = `${base}-${i}`;
  return id;
}

/**
 * Where the places right inside a galaxy stand: the number of a spot from `galaxy@1` for each id (ADR 170). Each has its own in
 * `slot`. One from before that has the spot of its place in the list, as it always did. @param {any[]} kids in the order of `list` @returns {Map<string, number>}
 */
function spots(kids) {
  const on = new Map(), taken = new Set();
  const put = (/** @type {any} */ k, /** @type {number} */ i) => { on.set(k.id, i); taken.add(i); };
  for (const k of kids) if (Number.isInteger(k.slot) && k.slot >= 0 && !taken.has(k.slot)) put(k, k.slot);
  kids.forEach((k, i) => { if (!on.has(k.id) && !taken.has(i)) put(k, i); });
  for (const k of kids) if (!on.has(k.id)) put(k, free(taken));
  return on;
}
/** @param {Set<number>} taken */
function free(taken) { let i = 0; while (taken.has(i)) i++; return i; }
/** Writes down where everything in a galaxy stands, before a place is added or removed, so nothing moves. @param {any} novel @param {string} id @returns {Set<number>} the spots that are taken */
function pin(novel, id) {
  const kids = list(novel).nodes.filter(n => n.parent === id), on = spots(kids);
  for (const k of kids) if (k.slot !== on.get(k.id)) store(novel, { ...k, slot: on.get(k.id) });
  return new Set(on.values());
}

/** @param {any} novel @param {any} input */
function store(novel, input) {
  const r = WorldNode.safeParse({ ...input, schemaVersion: SCHEMA_VERSION });
  if (!r.success) { const i = r.error.issues[0]; throw err(`This place can't be saved: ${i?.path.join('.') || 'it'}: ${i?.message}.`); }
  const n = /** @type {any} */ (r.data);
  n.updatedAt = new Date().toISOString();
  novel.store(fileOf(n.id), n);
  return n;
}

/**
 * A new place inside another. @param {any} novel @param {{ parent: string | null, scale: string, name: string, template?: string | undefined, seed?: number | undefined, [k: string]: any }} o
 */
function add(novel, { parent, scale, name, ...rest }) {
  const clean = String(name || '').trim();
  if (!clean) throw err('Give the place a name first.');
  if (rank(scale) < 0) throw err('Pick what kind of place it is.');
  const up = parent ? get(novel, parent) : null;
  if (up && rank(scale) <= rank(up.scale)) throw err('A place can only stand inside a larger one.');
  const order = up ? list(novel).nodes.filter(n => n.parent === up.id).reduce((m, n) => Math.max(m, (n.order ?? 0) + 1), 0) : 0;
  const spot = up?.scale === 'galaxy' ? { slot: free(pin(novel, up.id)) } : {};
  return store(novel, { seed: childSeed(up?.seed ?? 0, `${scale}:${order}`), generator: GENERATOR[scale] || 'none@1', order, ...spot, ...rest, id: freeId(novel, clean), parent, scale, name: clean });
}

/** Saves what the author changed. Where a place stands, its scale and what made it are not changed here. @param {any} novel @param {any} input @param {any} lib */
function save(novel, input, lib) {
  const have = get(novel, String(input?.id));
  const known = (/** @type {any} */ xs) => [...new Set(Array.isArray(xs) ? xs.map(String) : [])].filter(l => lib.laws.has(l) || have.laws.includes(l) || (have.without || []).includes(l));
  const laws = known(input.laws);
  const name = String(input.name ?? '').trim() || have.name;
  return store(novel, { ...have, ...input, name, laws, without: known(input.without).filter(l => !laws.includes(l)), id: have.id, parent: have.parent, scale: have.scale, generator: have.generator, order: have.order ?? 0 });
}

/** Removes a place and everything in it; copies go to the novel's backups. @param {any} novel @param {string} id */
function remove(novel, id) {
  const up = get(novel, id).parent;
  if (list(novel).nodes.some(n => n.id === up && n.scale === 'galaxy')) pin(novel, up);
  const { nodes } = list(novel), gone = new Set([id]);
  for (let more = true; more;) { more = false; for (const n of nodes) if (gone.has(n.parent) && !gone.has(n.id)) { gone.add(n.id); more = true; } }
  const to = path.join(novel.backupDir, `world-removed-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  fs.mkdirSync(to, { recursive: true });
  const abs = (/** @type {string} */ x) => path.join(novel.dir, ...fileOf(x).split('/'));
  for (const x of gone) fs.copyFileSync(abs(x), path.join(to, `${x}.json`));
  const map = (/** @type {string} */ x) => path.join(novel.dir, ...DIR.split('/'), 'maps', `${x}.json`);   // an imported map (ADR 081)
  for (const x of gone) if (fs.existsSync(map(x))) { fs.copyFileSync(map(x), path.join(to, `${x}.map.json`)); fs.rmSync(map(x)); }
  for (const x of [...gone].reverse()) fs.rmSync(abs(x), { force: true });   // the place itself last: an interrupted removal leaves no orphans at the top
  for (const n of nodes) if (!gone.has(n.id) && n.links?.some((/** @type {any} */ l) => gone.has(l.to))) store(novel, { ...n, links: n.links.filter((/** @type {any} */ l) => !gone.has(l.to)) });
  return { removed: gone.size };
}

/**
 * Starts the universe from a cosmology and a set of laws: the universe, its planes and how they connect, and in the
 * plane of the story one star system with the first world (D12: one star system).
 * @param {any} novel @param {{ cosmology: string, preset: string, name?: string | undefined, world?: string | undefined, seed?: number | undefined }} o @param {any} lib
 */
function start(novel, { cosmology, preset, name, world, seed }, lib) {
  const c = lib.cosmologies.get(cosmology), p = lib.lawPresets.get(preset);
  if (!c || !p) throw err('Pick how the universe is built and which laws hold in it.');
  const have = list(novel);
  if (have.nodes.length || have.problems.length) throw err('This novel already has a universe.', 'WORLD_EXISTS');
  const top = add(novel, { parent: null, scale: 'universe', name: String(name || '').trim() || 'The universe', template: c.id, laws: p.laws, seed: Number.isInteger(seed) ? /** @type {number} */ (seed) & 0x7fffffff : childSeed(0, novel.title()), notes: c.description });
  /** @type {Map<string, any>} */
  const planes = new Map();
  for (const l of c.layers) planes.set(l.id, add(novel, { parent: top.id, scale: 'plane', name: l.name, kind: l.kind, laws: l.laws, inhabitants: l.inhabitants, notes: l.description }));
  for (const l of c.layers) {
    const links = c.connections.filter((/** @type {any} */ k) => k.from === l.id).map((/** @type {any} */ k) => ({ to: planes.get(k.to).id, via: k.via, twoWay: k.twoWay }));
    if (links.length) store(novel, { ...planes.get(l.id), links });
  }
  const home = planes.get((c.layers.find((/** @type {any} */ l) => l.kind === 'material') || c.layers.find((/** @type {any} */ l) => ['realm', 'floor'].includes(l.kind)) || c.layers[0]).id);
  const system = add(novel, { parent: home.id, scale: 'system', name: 'Home system', template: 'yellow-dwarf' });
  add(novel, { parent: system.id, scale: 'body', name: String(world || '').trim() || 'The first world', template: c.id === 'flat-world' ? 'flat-world' : 'earth-like' });
  return list(novel);
}

module.exports = { DIR, SCALES, GENERATOR, list, get, lawsAt, spots, add, save, remove, start };
