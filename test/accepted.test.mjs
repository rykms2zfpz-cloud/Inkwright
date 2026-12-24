// Only what the author accepted goes into the plan (ADR 128). The planning AI added facts nobody had said yes to ("fill obvious
// consequences yourself"), they landed in the Story Bible at once, and every later prompt treated them as canon.
import { test, vi } from 'vitest';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'fs';
import os from 'os';
import path from 'path';
const require = createRequire(import.meta.url);
const planner = require('../electron/core/planner.cjs');
const accepted = require('../electron/core/accepted.cjs');
const llm = require('../electron/ai/llm.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const PICK = '[ANSWER] to “What does the lamp cost, now that Lord Veyr hunts it?”: picked “A debt to the Tidewarden” (Every lighting adds a line to a ledger kept under the sea. At forty lines the Tidewarden comes to collect.). Their comment: Wren does not know this at first.';
const plan = (over = {}) => ({ ...planner.fresh('Lamp', { spark: 'A lamp lighter in Saltmere' }), values: { 'core.premise': 'Wren lights the lamps of Saltmere.' }, topic: 'world', card: { topic: 'world', question: 'What does the lamp cost?' }, ...over });
const split = (r, action = PICK, s = plan()) => accepted.split(s, r, action);
const field = (key, value) => ({ set: [{ key, value }] });

test('the author’s own words are saved at once, reworded or not', () => {
  const g = split(field('world.power', 'Each lighting adds a line to the ledger the Tidewarden keeps under the sea; at forty lines he comes to collect. Wren does not know this at first.'));
  assert.equal(g.waiting.length, 0, JSON.stringify(g.waiting));
  assert.equal(g.r.set.length, 1);
});

test('a sentence the author never said waits; the rest of the entry is saved', () => {
  const g = split(field('world.power', 'Every lighting adds a line to a ledger kept under the sea. The Tidewarden was once Wren’s grandfather.'));
  assert.deepEqual(g.r.set, [{ key: 'world.power', value: 'Every lighting adds a line to a ledger kept under the sea.' }]);
  assert.equal(g.waiting.length, 1);
  assert.equal(g.waiting[0].extra, 'The Tidewarden was once Wren’s grandfather.');
});

test('one invented word is enough: numbers, "never" and names in the AI’s own question count too', () => {
  for (const v of ['Every lighting adds a line to the murdered Tidewarden’s ledger.', 'At fifty lines the Tidewarden comes to collect.', 'At 41 lines the Tidewarden comes to collect.', 'At forty lines the Tidewarden never comes to collect.', 'At forty lines Lord Veyr comes to collect.']) {
    const g = split(field('world.power', v));
    assert.equal(g.r.set.length, 0, v); assert.equal(g.waiting.length, 1, v);
  }
});

test('"obvious consequences" in other fields and new people wait', () => {
  const g = split({ set: [{ key: 'core.ending', value: 'Wren drowns to pay the debt.' }], add: [{ list: 'characters', name: 'Ilsa Marrow', fields: [{ key: 'role', value: 'Rival' }] }] });
  assert.equal(g.r.set.length + g.r.add.length, 0);
  assert.deepEqual(g.waiting.map(w => w.kind), ['field', 'entry']);
});

test('a decided value is never replaced or shortened without a yes', () => {
  const s = plan(); s.values['world.power'] = 'The flame is green. It burns without oil.';
  const g = split(field('world.power', 'Every lighting adds a line to a ledger kept under the sea.'), PICK, s);
  assert.equal(g.r.set.length, 0);
  assert.equal(g.waiting[0].was, 'The flame is green. It burns without oil.');
  const more = split(field('world.power', 'The flame is green. It burns without oil. Every lighting adds a line to a ledger kept under the sea.'), PICK, s);
  assert.equal(more.waiting.length, 0, 'adding the answer to it is fine');
});

test('what the AI decides or fills in for the author waits as well', () => {
  for (const a of ['[YOU DECIDE]', '[FILL]', '[REVIEW]', '[FINE-TUNE] The final check is back.', '[MORE] Fresh, different options for the same question.']) assert.equal(split(field('core.themes', 'Debt; memory'), a).waiting.length, 1, a);
});

test('an entry of the plan: fields the answer gave are saved, invented ones wait, other fields stay', () => {
  const s = plan({ lists: { characters: [{ name: 'Wren', fields: { role: 'Protagonist', want: 'To leave Saltmere' } }] } });
  const g = split({ add: [{ list: 'characters', name: 'Wren', fields: [{ key: 'secrets', value: 'She does not know this at first' }, { key: 'wound', value: 'Her mother sold her' }, { key: 'want', value: 'To rule the sea' }] }] }, PICK, s);
  assert.deepEqual(g.r.add[0].fields.map(f => f.key), ['secrets']);
  assert.deepEqual(g.waiting[0].fields, { wound: 'Her mother sold her', want: 'To rule the sea' });
  assert.deepEqual(g.waiting[0].was, { want: 'To leave Saltmere' });
});

// ---------- one turn, with a stand-in for the AI ----------
function novel(s = plan()) { const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-accepted-')), 'Lamp'); n.store('setup.json', s); return n; }
const answers = (/** @type {any[]} */ list) => { const seen = []; vi.spyOn(llm, 'complete').mockImplementation(async o => { seen.push(o); return { value: structuredClone(list[Math.min(seen.length, list.length) - 1]) }; }); return seen; };
const next = { topic: 'world', problem: 'p', question: 'And then?', options: [] };

test('an invented fact stays out of the plan, the Story Bible and the brief until the author accepts it', async () => {
  const n = novel();
  answers([{ react: 'Good.', set: [{ key: 'world.power', value: 'Every lighting adds a line to a ledger kept under the sea. The Tidewarden was once Wren’s grandfather.' }], next }]);
  await planner.turn(n, PICK);
  planner.writeDocs(n, n.load('setup.json'));
  assert.ok(!/grandfather/.test(n.read('Story Bible.md') + n.readData('brief.md') + JSON.stringify(n.load('setup.json').values)));
  assert.match(n.read('Story Bible.md'), /ledger kept under the sea/);
  const [w] = accepted.list(n);
  accepted.accept(n, [w.id], planner);
  assert.match(n.read('Story Bible.md'), /ledger kept under the sea\. The Tidewarden was once Wren’s grandfather/);
  assert.equal(accepted.list(n).length, 0);
});

test('the AI hears what waits and what was rejected, and a rejected fact is not proposed again', async () => {
  const n = novel();
  const bad = { react: 'Hm.', set: [{ key: 'core.ending', value: 'Wren drowns.' }], next };
  const seen = answers([bad]);
  await planner.turn(n, PICK);
  await planner.turn(n, '[MORE] Fresh, different options.');
  assert.match(seen[1].prompt, /\[WAITING\][^\n]*\n?.*core\.ending: Wren drowns\./);
  accepted.reject(n, accepted.list(n).map(w => w.id));
  await planner.turn(n, '[MORE] Fresh, different options.');
  assert.match(seen[2].prompt, /\[REJECTED\][\s\S]*core\.ending: Wren drowns\./);
  assert.equal(accepted.list(n).length, 0, 'said no once: not asked again');
});

test('the author can change a proposal before accepting it, and later edits of a field are not overwritten', async () => {
  const n = novel();
  answers([{ react: '.', set: [{ key: 'core.ending', value: 'Wren drowns.' }, { key: 'world.power', value: 'Every lighting adds a line to a ledger. Salt eats the pages.' }], next }]);
  await planner.turn(n, PICK);
  const s = n.load('setup.json'); s.values['world.power'] = 'My own rule.'; n.store('setup.json', s);
  const by = Object.fromEntries(accepted.list(n).map(w => [w.key, w.id]));
  accepted.accept(n, [by['core.ending']], planner, { [by['core.ending']]: 'Wren leaves the sea.' });
  accepted.accept(n, [by['world.power']], planner);
  assert.equal(n.load('setup.json').values['core.ending'], 'Wren leaves the sea.');
  assert.equal(n.load('setup.json').values['world.power'], 'My own rule. Salt eats the pages.');
});

test('a problem counts as settled only when its fix was accepted', async () => {
  const n = novel(plan({ flags: [{ id: 'rf-1', about: 'core.ending', note: 'No ending' }] }));
  answers([{ react: '.', set: [{ key: 'core.ending', value: 'Wren drowns.' }], resolve: ['rf-1'], next }]);
  await planner.turn(n, '[FINE-TUNE] The final check is back.');
  assert.equal(n.load('setup.json').flags.length, 1);
  accepted.accept(n, accepted.list(n).map(w => w.id), planner);
  assert.equal(n.load('setup.json').flags.length, 0);
});

test('the planner is told to keep to the author’s words', () => {
  const sys = planner.system(plan());
  assert.ok(!/Fill obvious consequences yourself/.test(sys));
  assert.match(sys, /\[WAITING\]/); assert.match(sys, /\[REJECTED\]/);
});
