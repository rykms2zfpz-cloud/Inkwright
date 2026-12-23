// The factions of the story (Builders M17 item 24, ADR 083): realms, guilds, sects and clans, who belongs to them and how
// they stand with each other, from which chapter on. One file, `.margin/inkwright/factions.json`. A generated state
// (ADR 082) becomes a faction when the author adds it to the story; from then on it is the author's and never changes by itself.
const { Factions, Id, SCHEMA_VERSION } = require('../builders/schemas.cjs');

const FILE = 'inkwright/factions.json';
const err = (/** @type {string} */ m, code = 'FACTION') => Object.assign(new Error(m), { code });

/** @param {any} novel @returns {{ factions: any[], problem: boolean }} a file that can't be read is left alone and never written over */
function read(novel) {
  const raw = novel.load(FILE, null);
  if (raw == null) return { factions: [], problem: false };
  const r = Factions.safeParse(raw);
  return r.success ? { factions: r.data.factions, problem: false } : { factions: [], problem: true };
}
/** @param {any} novel @returns {any[]} */
const list = novel => read(novel).factions;

/** @param {any} novel @param {any[]} factions */
function store(novel, factions) {
  if (read(novel).problem) throw err('The file with your factions can’t be read, so nothing was changed. Is it from a newer version of Inkwright?', 'FACTION_FILE');
  const r = Factions.safeParse({ ...(novel.load(FILE, null) || {}), schemaVersion: SCHEMA_VERSION, factions });
  if (!r.success) { const i = r.error.issues[0]; throw err(`This faction can't be saved: ${i?.path.slice(2).join('.') || 'it'}: ${i?.message}.`); }
  novel.store(FILE, r.data);
  return r.data.factions;
}

/** @param {any} novel @param {{ name: string, [k: string]: any }} o */
function add(novel, { name, ...rest }) {
  const clean = String(name || '').trim(), have = list(novel);
  if (!clean) throw err('Give the faction a name first.');
  if (have.some(f => f.name.toLowerCase() === clean.toLowerCase())) throw err(`There is already a faction called ${clean}.`, 'FACTION_EXISTS');
  const base = clean.toLowerCase().normalize('NFKD').replace(/\p{M}+/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-$/, '') || 'faction';
  let id = base;
  for (let i = 2; have.some(f => f.id === id); i++) id = `${base}-${i}`;
  store(novel, [...have, { ...rest, id, name: clean }]);
  return id;
}

/** @param {any} novel @param {any} input */
function save(novel, input) {
  const have = list(novel), old = have.find(f => f.id === input?.id);
  if (!old) throw err('This faction is no longer there.', 'FACTION_GONE');
  const name = String(input.name ?? '').trim() || old.name;
  return store(novel, have.map(f => (f === old ? { ...old, ...input, name, id: old.id } : f)));
}

/** @param {any} novel @param {string} id */
function remove(novel, id) {
  return store(novel, list(novel).filter(f => f.id !== id).map(f => ({ ...f, relations: f.relations.filter((/** @type {any} */ r) => r.to !== id) })));
}

/**
 * Puts a generated state into the story: its name and form, and how it stands with the states that are in the story already.
 * @param {any} novel @param {any} view peoples.view of the place @param {string} place @param {number} n
 */
function adopt(novel, view, place, n) {
  if (!Id.safeParse(place).success) throw err('Pick a place first.');
  const s = (view.people?.states || view.realms?.realms)?.[n], have = list(novel);
  if (!s) throw err('This state is no longer there.', 'FACTION_GONE');
  const of = (/** @type {number} */ k) => have.find(f => f.state?.place === place && f.state.n === k);
  if (of(n)) throw err(`${of(n).name} is in the story already.`, 'FACTION_EXISTS');
  const turn = (/** @type {string} */ t) => /** @type {Record<string, string>} */ ({ vassal: 'overlord', overlord: 'vassal' })[t] || t;
  const relations = (view.people?.relations || []).flatMap((/** @type {any} */ r) => {
    const other = r.a === n ? of(r.b) : r.b === n ? of(r.a) : null;
    return other ? [{ to: other.id, type: r.a === n ? r.type : turn(r.type), strength: 0 }] : [];
  });
  const capital = view.people?.towns?.[s.capital]?.name;
  return add(novel, { name: s.name, kind: s.type, place, state: { place, n }, seat: capital || '', relations });
}

module.exports = { FILE, list, read, add, save, remove, adopt };
