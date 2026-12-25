// Who is who: two people of one name, a new name, somebody deleted, and ranks that are gone.
import { test, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { createNovel } = require('../electron/core/novel.cjs');
const S = require('../electron/builders/sheets.cjs'), W = require('../electron/world/store.cjs'), K = require('../electron/world/canon.cjs'), F = require('../electron/world/factions.cjs'), P = require('../electron/builders/powers.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();
let n;
beforeEach(() => { n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-names-'))); });
const sheet = (id, name, more = {}) => ({ schemaVersion: 1, id, name, aliases: [], role: '', relations: [], sex: 'other', ancestry: [{ race: 'human', share: 1 }], look: {}, traits: [], handicaps: [], notes: '', ...more });
const codex = () => n.load('inkwright/codex.json', []);

test('two people of one name have an entry each, and stay who they are', () => {
  S.save(n, sheet('john', 'John', { age: 45, look: { description: 'Grey beard.' } }), lib);
  const id = S.newId(n, 'John');
  S.save(n, sheet(id, 'John', { age: 19, look: { description: 'Freckles.' } }), lib);
  const again = S.save(n, S.get(n, 'john'), lib);
  assert.deepEqual([again.sheet.age, again.sheet.look.description, again.conflicts], [45, 'Grey beard.', []]);
  assert.deepEqual(codex().map(e => [e.sheetId, e.age]), [['john', 45], [id, 19]]);
});

test('two who shared an entry before get their own at the next save', () => {
  S.save(n, sheet('john', 'John', { age: 45 }), lib);
  n.store('inkwright/cast/john-2.json', sheet('john-2', 'John', { age: 19, codexId: codex()[0].id }));
  S.save(n, S.get(n, 'john-2'), lib);
  assert.deepEqual(codex().map(e => [e.sheetId, e.age]), [['john', 45], ['john-2', 19]]);
});

test('a valley named like a man is not the man, and two harbours may share a name', () => {
  n.store('inkwright/codex.json', [{ id: 'vale', name: 'Vale', kind: 'place', aliases: [], activation: 'mention', priority: 5, tokenBudget: 300, text: 'A green valley.', progressions: [] }]);
  S.save(n, sheet('vale', 'Vale', { age: 20 }), lib);
  assert.deepEqual(codex().map(e => [e.id, e.kind, e.age]), [['vale', 'place', undefined], ['vale-2', 'character', 20]]);
  W.start(n, { cosmology: [...lib.cosmologies.keys()][0], preset: [...lib.lawPresets.keys()][0], world: 'Terra' }, lib);
  const body = W.list(n).nodes.find(x => x.scale === 'body');
  const add = notes => { const x = W.add(n, { parent: body.id, scale: 'region', name: 'Newport' }); W.save(n, { ...x, canon: true, notes }, lib); K.sync(n, lib); };
  add('In the north.'); add('In the south.');
  assert.deepEqual(codex().filter(e => e.name === 'Newport').map(e => e.text), ['In the north.', 'In the south.']);
});

test('a new name goes to the entry too, and the old one still finds the person', () => {
  n.store('ledger.json', { current: { Mara: { Strength: 18 } }, perChapter: [], items: [] });
  S.save(n, sheet('mara', 'Mara'), lib);
  const s = S.save(n, { ...S.get(n, 'mara'), name: 'Ilsa' }, lib).sheet;
  assert.deepEqual(s.aliases, ['Mara']);
  assert.deepEqual(codex().map(e => [e.name, e.aliases]), [['Ilsa', ['Mara']]]);
  assert.equal(S.resolve(n, 'mara', null, lib).stats.STR, 18);
  n.store('inkwright/codex.json', codex().map(e => ({ ...e, name: 'Lady Ilsa' })));   // the author's own title for the entry stays
  S.save(n, { ...S.get(n, 'mara'), name: 'Ilse' }, lib);
  assert.equal(codex()[0].name, 'Lady Ilsa');
});

test('a new person never steps into the ties of a deleted one', () => {
  for (const [id, name] of [['mara', 'Mara'], ['teo', 'Teo']]) S.save(n, sheet(id, name), lib);
  S.save(n, sheet('anna', 'Anna', { relations: [{ to: 'mara', type: 'enemy', strength: -5 }] }), lib);
  F.add(n, { name: 'Guild', members: [{ who: 'teo', role: 'spy' }] });
  S.remove(n, 'mara'); S.remove(n, 'teo');
  assert.equal(S.newId(n, 'Mara'), 'mara-2');
  assert.equal(S.newId(n, 'Teo'), 'teo-2');
  fs.rmSync(n.backupDir, { recursive: true, force: true });   // also when the backups are gone
  assert.deepEqual([S.newId(n, 'Mara'), S.newId(n, 'Teo')], ['mara-2', 'teo-2']);
});

test('a rank or affinity taken out of the power system is left out, never shown as a code', () => {
  let s = P.start(n, { ids: [[...lib.powerSystems.keys()][0]] }, lib);
  s = P.save(n, { ...s, ranks: [...s.ranks, { id: 'rank-mb1k2c0', name: 'Starborn', lifespanFactor: 1 }], affinities: [...s.affinities, { id: 'affinitie-mb1k2c1', name: 'Glass', opposes: [], combines: [] }] });
  S.save(n, sheet('mara', 'Mara', { rank: 'rank-mb1k2c0', affinities: ['affinitie-mb1k2c1'] }), lib);
  const all = () => S.resolve(n, 'mara', null, lib).block + JSON.stringify(require('../electron/builders/storyBible.cjs').render(n, lib));
  assert.match(all(), /Rank: Starborn[\s\S]*Glass/);
  P.save(n, { ...s, ranks: s.ranks.slice(0, -1), affinities: s.affinities.slice(0, -1) });
  assert.doesNotMatch(all(), /mb1k2c/);
  assert.equal(S.get(n, 'mara').rank, 'rank-mb1k2c0');   // the sheet keeps it, for an undo
});
