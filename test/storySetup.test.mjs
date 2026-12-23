// Story Setup Wizard library (ADR 057): the shipped files load, the hash is stable, and every kind of mistake in a
// library file gives one plain sentence that names the file and the id.
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const storySetup = require('../electron/core/storySetup.cjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iw-story-setup-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const links = {
  builders: { powerSystems: new Set(['litrpg-system']), lawPresets: new Set(['litrpg-world']), cosmologies: new Set(['multiverse-gates']) },
  modules: new Set(['M_system_ui', 'M_tier_ladder']),
};
const ai = { priority: 50, mode: 'relevant', snippet: 'x' };
const genre = (o = {}) => ({ id: 'genre.litrpg', kind: 'genre', version: 1, name: 'LitRPG', summary: 's', evidence: 'convention', ai,
  links: { modules: ['M_system_ui'], lawPreset: 'litrpg-world', powerSystems: ['litrpg-system'], cosmologies: ['multiverse-gates'] },
  seeds: [{ field: 'core.genre', text: 'LitRPG' }], listSeeds: [{ list: 'tiers', fields: [{ key: 'name', value: 'F' }, { key: 'limit', value: 'level 25' }] }],
  steps: ['step.system'], ...o });
const arc = (o = {}) => ({ id: 'arc.tutorial', kind: 'arc', version: 1, name: 'Tutorial', summary: 's', evidence: 'proposal', ai,
  words: { min: 100000, max: 250000, typical: 200000 }, placement: { from: 0, to: 0.1, typical: 0.02 }, ...o });
const step = { id: 'step.system', order: 2, title: 'Your System', intro: 'i', question: 'q', pick: ['system'], nextLabel: 'Continue',
  showIf: { fact: 'tags', op: 'containsAny', value: ['litrpg'] } };

let n = 0;
/** Writes a library folder from {file: content} and loads it. @param {Record<string, unknown>} files */
function loadWith(files) {
  const dir = path.join(tmp, `lib-${n++}`);
  fs.mkdirSync(dir);
  const all = { 'steps.json': { kind: 'step', libraryVersion: 1, items: [step] }, ...files };
  for (const [f, v] of Object.entries(all)) fs.writeFileSync(path.join(dir, f), typeof v === 'string' ? v : JSON.stringify(v));
  return storySetup.load(dir, links);
}
const file = (/** @type {string} */ kind, /** @type {any[]} */ items) => ({ kind, libraryVersion: 1, items });

test('the shipped library loads and links to real builder ids, modules and catalog fields', () => {
  const lib = storySetup.load();
  assert.equal(lib.byKind.length?.length, 8);
  assert.equal(lib.steps.length, 26);
  const decks = new Set(require('../electron/core/storyCards.cjs').load().flatMap(a => a.decks.map(d => d.id)));
  for (const s of lib.steps) for (const d of s.decks) assert.ok(decks.has(d), `${s.id}: there are no cards for "${d}"`);
  assert.deepEqual(lib.steps.map(s => s.order), [...lib.steps.map(s => s.order)].sort((a, b) => a - b));
  assert.ok(lib.byId.get('length.serial').deep);
  assert.match(lib.hash, /^[0-9a-f]{64}$/);
});

test('the hash is stable across runs and ignores key order', () => {
  assert.equal(storySetup.load().hash, storySetup.load().hash);
  assert.equal(storySetup.canonical({ b: 1, a: [{ d: 2, c: 3 }] }), storySetup.canonical({ a: [{ c: 3, d: 2 }], b: 1 }));
  const a = loadWith({ 'genres.json': file('genre', [genre()]) }).hash;
  const b = loadWith({ 'genres.json': file('genre', [genre({ summary: 'changed' })]) }).hash;
  assert.notEqual(a, b);
});

test('a valid fixture library loads with ids, kinds and steps', () => {
  const lib = loadWith({ 'genres.json': file('genre', [genre()]), 'arcs.json': file('arc', [arc()]) });
  assert.deepEqual([...lib.byId.keys()].sort(), ['arc.tutorial', 'genre.litrpg']);
  assert.equal(lib.byKind.genre[0].links.lawPreset, 'litrpg-world');
});

/** @param {Record<string, unknown>} files @param {RegExp} re */
const fails = (files, re) => assert.throws(() => loadWith(files), e => re.test(/** @type {Error} */ (e).message) || assert.fail(/** @type {Error} */ (e).message));

test('an invalid item names the file, the id and the field', () => {
  fails({ 'genres.json': file('genre', [genre({ evidence: 'rumour' })]) }, /genres\.json: genre\.litrpg: items\.0\.evidence/);
  fails({ 'genres.json': file('genre', [genre({ colour: 'red' })]) }, /genres\.json: genre\.litrpg: .*colour/);
  fails({ 'broken.json': '{ not json' }, /broken\.json: not valid JSON/);
  fails({ 'odd.json': file('spell', []) }, /odd\.json: unknown kind "spell"/);
  fails({ 'genres.json': file('genre', [arc()]) }, /genres\.json: arc\.tutorial: an arc does not belong in a "genre" file/);
});

test('a duplicate id names both files', () => {
  fails({ 'a.json': file('arc', [arc()]), 'b.json': file('arc', [arc()]) }, /b\.json: arc\.tutorial: id is already used in a\.json/);
});

test('unknown links: power system, law preset, cosmology, genre module', () => {
  const l = genre().links;
  fails({ 'g.json': file('genre', [genre({ links: { ...l, powerSystems: ['warp-drive'] } })]) }, /unknown power system "warp-drive"/);
  fails({ 'g.json': file('genre', [genre({ links: { ...l, lawPreset: 'no-such' } })]) }, /unknown law preset "no-such"/);
  fails({ 'g.json': file('genre', [genre({ links: { ...l, cosmologies: ['flat-earth'] } })]) }, /unknown cosmology "flat-earth"/);
  fails({ 'g.json': file('genre', [genre({ links: { ...l, modules: ['M_nothing'] } })]) }, /g\.json: genre\.litrpg: unknown genre module "M_nothing"/);
});

test('unknown catalog field, list or list field', () => {
  fails({ 'g.json': file('genre', [genre({ seeds: [{ field: 'core.flavour', text: 'x' }] })]) }, /unknown catalog field "core\.flavour"/);
  fails({ 'g.json': file('genre', [genre({ listSeeds: [{ list: 'spells', fields: [] }] })]) }, /unknown catalog list "spells"/);
  fails({ 'g.json': file('genre', [genre({ listSeeds: [{ list: 'tiers', fields: [{ key: 'colour', value: 'x' }] }] })]) }, /list "tiers" has no field "colour"/);
});

test('research without a source, bad ranges, unknown references', () => {
  fails({ 'a.json': file('arc', [arc({ evidence: 'research' })]) }, /a\.json: arc\.tutorial: marked "research" but has no source/);
  fails({ 'a.json': file('arc', [arc({ placement: { from: 0.2, to: 0.1, typical: 0.15 } })]) }, /placement must be from ≤ typical ≤ to/);
  fails({ 'a.json': file('arc', [arc({ words: { min: 300000, max: 100000 } })]) }, /words min is larger than max/);
  fails({ 'a.json': file('arc', [arc({ requires: ['id:genre.nope'] })]) }, /refers to unknown id "genre\.nope"/);
  fails({ 'a.json': file('arc', [arc({ excludes: ['litrpg'] })]) }, /must start with "tag:" or "id:"/);
  fails({ 'g.json': file('genre', [genre({ steps: ['step.nope'] })]) }, /unknown step "step\.nope"/);
  fails({ 'g.json': file('genre', [genre({ parent: 'genre.nope' })]) }, /unknown parent "genre\.nope"/);
});

test('rules: a suggestion must exist and a bad condition is rejected', () => {
  const rule = { id: 'rule.x', version: 1, evidence: 'proposal', severity: 'warn', message: 'm', why: 'w', when: { fact: 'length.words', op: 'gte', value: 1 } };
  fails({ 'rules.json': file('rule', [{ ...rule, suggest: ['universe.nope'] }]) }, /rules\.json: rule\.x: suggests unknown id "universe\.nope"/);
  fails({ 'rules.json': file('rule', [{ ...rule, when: { fact: 'x', op: 'roughly', value: 1 } }]) }, /rules\.json: rule\.x: items\.0\.when/);
  assert.equal(loadWith({ 'rules.json': file('rule', [{ ...rule, when: { all: [{ not: rule.when }] } }]) }).rules.length, 1);
});

test('slots: options, labels and defaults agree; a dotted step slot must name a Blueprint field', () => {
  const sel = (o = {}) => ({ key: 'crunch', label: 'Crunch', type: 'select', options: ['a', 'b'], ...o });
  const withSlots = (/** @type {any[]} */ slots) => ({ 'steps.json': { kind: 'step', libraryVersion: 1, items: [{ ...step, slots }] } });
  fails(withSlots([sel({ options: [] })]), /steps\.json: step\.system: slot "crunch" needs options/);
  fails(withSlots([sel({ labels: ['only one'] })]), /slot "crunch" needs one label per option/);
  fails(withSlots([sel({ default: 'c' })]), /slot "crunch" default "c" is not one of its options/);
  fails(withSlots([sel({ key: 'romance.spice' })]), /slot "romance\.spice" names no Blueprint field/);
  fails({ 'a.json': file('arc', [arc({ slots: [sel({ type: 'multiselect', default: ['a', 'z'] })] })]) }, /a\.json: arc\.tutorial: slot "crunch" default "z"/);
  assert.equal(loadWith(withSlots([sel({ key: 'romance.heat', labels: ['A', 'B'], default: 'a' })])).steps[0].slots.length, 1);
});
