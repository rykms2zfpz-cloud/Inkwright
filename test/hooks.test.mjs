// Story ideas for a place, and places that are in the story (M17 item 26, ADR 085).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const H = require('../electron/world/hooks.cjs');
const C = require('../electron/world/canon.cjs');
const W = require('../electron/world/store.cjs');
const F = require('../electron/world/factions.cjs');
const { Novel } = require('../electron/core/novel.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();

function world(preset = 'classic-high-fantasy', cosmology = 'single-world') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-hooks-')); fs.mkdirSync(path.join(root, 'Chapters')); fs.writeFileSync(path.join(root, 'Chapters', '01.md'), '# One\n');
  const n = new Novel(root), { nodes } = W.start(n, { cosmology, preset, world: 'Saltmere', seed: 11 }, lib), body = nodes.find(x => x.scale === 'body');
  return { n, body, town: W.add(n, { parent: body.id, scale: 'settlement', name: 'Aldgate' }), save: (id, patch) => { const r = W.save(n, { ...W.get(n, id), ...patch }, lib); C.sync(n, lib); return r; } };
}

test('every need of every pattern has a rule, so none is dropped or allowed by accident', () => {
  assert.deepEqual([...new Set([...lib.hooks.values()].flatMap(h => h.needs))].filter(n => !H.NEEDS[n]), []);
});

test('eight ideas for every place, never one that can’t happen, the same ones each time, others in another round', async () => {
  const { n, body, town } = world();
  for (const id of [body.id, town.id, W.list(n).nodes[0].id]) {
    const a = await H.ideas(n, id, 0, lib), b = await H.ideas(n, id, 0, lib), c = await H.ideas(n, id, 1, lib);
    assert.equal(new Set(a.map(x => x.hook)).size, 8);
    assert.deepEqual(a, b);
    assert.notDeepEqual(a.map(x => x.hook), c.map(x => x.hook));
  }
  const scale = async id => (await H.ideas(n, id, 0, lib)).map(x => lib.hooks.get(x.hook).scale);
  assert.ok((await scale(town.id)).filter(s => ['local', 'personal'].includes(s)).length >= 5);
  assert.ok((await scale(body.id)).filter(s => ['world', 'regional'].includes(s)).length >= 5);

  const plain = world([...lib.lawPresets.values()].find(p => !p.laws.some(l => lib.laws.get(l).category === 'magical')).id), seen = new Set();
  for (let r = 0; r < 12; r++) for (const x of await H.ideas(plain.n, plain.body.id, r, lib)) seen.add(x.hook);
  for (const id of seen) assert.ok(!lib.hooks.get(id).needs.some(x => ['magical world', 'curses exist', 'high energy density zone', 'rich energy zone', 'layered cosmology'].includes(x)), id);
});

test('an AI only words them: other ids, doubles and sexual lines are dropped, what it leaves out keeps its plain words', async () => {
  const { n, body, save } = world();
  save(body.id, { edits: [{ path: 'races', value: ['human', 'orc'] }], notes: 'Storms never end here.' });
  F.add(n, { name: 'Tide Guild', kind: 'thieves-guild' });
  const cards = await H.ideas(n, body.id, 0, lib);
  let asked = '';
  const ask = answer => async q => { asked = q.prompt; assert.equal(q.purpose, 'place-ideas'); return { cards: answer }; };
  const out = await H.worded(n, body.id, 0, lib, { by: 'claude', ask: ask([{ hook: cards[0].hook, title: ' The  Tide Guild pays ', text: 'They want her map.' }, { hook: cards[0].hook, title: 'again', text: 'x' }, { hook: 'made-up', title: 'x', text: 'x' }, 'nonsense']) });
  assert.deepEqual([out.length, out[0].title, out[0].text, out[0].own, out[1].title], [8, 'The Tide Guild pays', 'They want her map.', true, cards[1].title]);
  for (const s of ['Saltmere (body', 'Storms never end', 'Tide Guild (Thieves', 'States:', 'Laws:', cards[7].hook]) assert.ok(asked.includes(s), s);
  await assert.rejects(H.worded(n, body.id, 0, lib, { by: 'claude', ask: ask([]) }), /no idea that can be used/);
  save(body.id, { notes: 'They have sex in the temple.' });
  await H.worded(n, body.id, 0, lib, { by: 'claude', ask: ask([{ hook: cards[0].hook, title: 'A', text: 'B' }]) });
  assert.doesNotMatch(asked, /temple/);
  // kept ideas are not offered again
  save(body.id, { hooks: [{ hook: cards[0].hook, title: 'Mine', text: 'x' }] });
  assert.ok(!(await H.ideas(n, body.id, 0, lib)).some(x => x.hook === cards[0].hook));
});

test('a place in the story gets a codex entry and a page; what the author writes in either stays', () => {
  const { n, body, town, save } = world(), codex = () => (n.load('inkwright/codex.json', []) || []).filter(e => e.worldId), file = name => `Reference Material/World/${name}.md`;
  assert.equal(n.exists('Reference Material/World'), false);
  save(town.id, { canon: true, notes: 'A harbour town.\nThey have sex in the temple.', hooks: [{ hook: 'tournament', title: 'The regatta', text: 'Ada rows.' }] });
  require('../electron/world/path.cjs').save(n, { stops: [{ id: 'a', place: town.id, from: 2, to: 4, goal: 'Find a ship' }] });
  C.sync(n, lib);
  assert.deepEqual(codex().map(e => [e.name, e.kind, e.text.split('\n')[0]]), [['Aldgate', 'place', 'A harbour town.']]);
  const text = n.read(file('Aldgate'));
  assert.match(text, /# Aldgate[\s\S]*\*\*Inside:\*\* Saltmere, in Home system[\s\S]*\*\*Chapters 2 to 4:\*\* Find a ship[\s\S]*A harbour town\.[\s\S]*The regatta:\*\* Ada rows\./);
  assert.doesNotMatch(text, /temple/, 'Claude can read these files');
  assert.equal(n.chapters().length, 1, 'no chapter');

  n.writeRaw(file('Aldgate'), `${text}\nMy own words.\n`);
  const entries = n.load('inkwright/codex.json', []); entries[0].text = 'My own entry.'; n.store('inkwright/codex.json', entries);
  save(town.id, { name: 'Oldgate', notes: 'Changed.' });
  assert.deepEqual([n.exists(file('Aldgate')), codex().map(e => [e.name, e.text])], [false, [['Oldgate', 'My own entry.']]]);
  assert.match(n.read(file('Oldgate')), /Changed\.[\s\S]*My own words\./);

  save(body.id, { canon: true });
  assert.match(n.read(file('Saltmere')), /\*\*In it:\*\* Oldgate/);
  save(body.id, { canon: false }); save(town.id, { canon: false });
  assert.deepEqual([n.exists(file('Saltmere')), n.exists(file('Oldgate')), codex().length], [false, true, 2], 'a page with the author’s words stays, and so do codex entries');
});

test('a page or an entry that is the author’s own is left alone', () => {
  const { n, town, save } = world();
  n.writeRaw('Reference Material/World/Aldgate.md', '# My Aldgate\n');
  n.store('inkwright/codex.json', [{ id: 'aldgate', name: 'Aldgate', kind: 'character', text: 'A person.' }]);
  save(town.id, { canon: true, notes: 'A town.' });
  assert.equal(n.read('Reference Material/World/Aldgate.md'), '# My Aldgate\n');
  assert.deepEqual(n.load('inkwright/codex.json', []).map(e => [e.kind, e.text, e.worldId]), [['character', 'A person.', undefined]]);
  const o = world();
  o.n.store('inkwright/codex.json', [{ id: 'aldgate', name: 'aldgate', kind: 'place', text: 'My text.' }]);
  o.save(o.town.id, { canon: true, notes: 'A town.' });
  o.save(o.town.id, { notes: 'Another.' });
  assert.deepEqual(o.n.load('inkwright/codex.json', []).map(e => [e.text, e.worldId]), [['My text.', o.town.id]]);
});
