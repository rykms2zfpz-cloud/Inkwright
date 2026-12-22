// "Fill from a description" (Builders M13 item 6, ADR 072): the AI's answer becomes checked changes to one sheet, each
// taken or left by the author.
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { applyChanges } from '../src/castDescribe.js';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const describe = require('../electron/builders/describe.cjs');
const { CharacterSheet } = require('../electron/builders/schemas.cjs');
const guard = require('../electron/ai/guard.cjs');
const replay = require('../electron/ai/providers/replay.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-describe-'));
afterAll(() => { replay.use(null); fs.rmSync(dir, { recursive: true, force: true }); });

const SHEET = { schemaVersion: 1, id: 'orla', name: 'Orla Finch', aliases: ['Orla'], sex: 'other', role: 'Bell keeper', ancestry: [{ race: 'human', share: 1 }], look: { eyes: 'grey' }, traits: [], handicaps: [] };
const TEXT = 'Orla is a half-elf of 38, tall and lean, with copper hair and long ears. She keeps the harbour bells.';
const trait = [...lib.traits.values()].find(t => t.kind === 'trait').id;
const handicap = [...lib.traits.values()].find(t => t.kind === 'handicap').id;
const ANSWER = { age: 38, sex: 'female', role: 'Bell keeper', races: [{ race: 'human', share: 0.5 }, { race: 'high-elf', share: 0.5 }], heightCm: 183, build: 'lean', hair: 'copper', eyes: 'grey',
  look: 'Tall and lean, with copper hair.', parts: ['long-elf-ears'], traits: [trait, handicap] };
const ask = value => async () => value;
const row = (r, id) => r.changes.find(c => c.id === id);

test('a recorded answer becomes a valid patch: one line per field, with what is there now; equal fields are not listed', async () => {
  const file = path.join(dir, 'recorded.json');
  fs.writeFileSync(file, JSON.stringify({ [describe.PURPOSE]: ANSWER }));
  replay.use(file);
  const r = await describe.describe(SHEET, TEXT, lib, { by: 'claude', ask: async q => (await replay.once({ ...q, guard: { purpose: q.purpose } })).value });
  assert.deepEqual(r.leftOut, []);
  assert.equal(row(r, 'role'), undefined, 'already says so');
  assert.equal(row(r, 'eyes'), undefined);
  assert.deepEqual([row(r, 'age').now, row(r, 'age').next], ['', '38']);
  assert.deepEqual([row(r, 'races').now, row(r, 'races').next], ['Human', 'Human 50%, High elf 50%']);
  assert.equal(row(r, `handicaps:${handicap}`).title, 'Handicap', 'sorted by its kind, not by where the AI put it');
  const sheet = applyChanges(SHEET, r.changes);
  assert.ok(CharacterSheet.safeParse(sheet).success);
  assert.deepEqual(sheet.look, { eyes: 'grey', hair: 'copper', description: 'Tall and lean, with copper hair.' });
  assert.deepEqual([sheet.body, sheet.parts, sheet.traits, sheet.handicaps], [{ heightCm: 183, build: 'lean' }, ['long-elf-ears'], [trait], [handicap]]);
  assert.deepEqual([SHEET.age, SHEET.traits.length], [undefined, 0], 'the sheet itself is untouched');
});

test('only the lines taken change the sheet; lists grow, nothing in them is lost', async () => {
  const mine = { ...SHEET, traits: ['x-mine'], aliases: ['Orla'], body: { weightKg: 60 } };
  const r = await describe.describe(mine, TEXT, lib, { by: 'local', ask: ask({ ...ANSWER, aliases: ['orla', 'The Bell'] }) });
  const s = applyChanges(mine, r.changes.filter(c => ['heightCm', `traits:${trait}`, 'aliases'].includes(c.id)));
  assert.deepEqual([s.body, s.traits, s.aliases, s.age], [{ weightKg: 60, heightCm: 183 }, ['x-mine', trait], ['Orla', 'The Bell'], undefined]);
});

test('values are clamped, shares add up to 1, and what is not in the library is left out and named', async () => {
  const r = await describe.describe(SHEET, TEXT, lib, { by: 'local', ask: ask({ age: -4, muscle: 7, heightCm: 'about 183 cm', weightKg: 0, build: 'skinny', sex: 'woman', races: [{ race: 'High elf', share: 3 }, { race: 'moon-cat', share: 1 }, { race: 'human', share: 1 }], traits: ['laser-eyes'], overlays: ['vampire'] }) });
  const s = applyChanges(SHEET, r.changes);
  assert.deepEqual([s.age, s.body, s.sex], [undefined, { heightCm: 183, muscle: 1 }, 'other']);
  assert.deepEqual(s.ancestry, [{ race: 'high-elf', share: 0.75, regions: [] }, { race: 'human', share: 0.25, regions: [] }]);
  assert.deepEqual(s.overlays, ['vampire']);
  assert.deepEqual(r.leftOut, ['race “moon-cat”', 'build “skinny”', 'sex “woman”', 'trait “laser-eyes”']);
  assert.ok(CharacterSheet.safeParse(s).success);
});

test('an unusable answer, or one with nothing in it, gives a plain sentence', async () => {
  for (const bad of [null, 'sorry', [], {}, { wings: true }, { age: 'old' }])
    await assert.rejects(() => describe.describe(SHEET, TEXT, lib, { by: 'local', ask: ask(bad) }), e => /^The AI's answer had nothing that fits a character sheet\./.test(e.message) && !/zod|undefined|JSON/.test(e.message), JSON.stringify(bad));
  await assert.rejects(() => describe.describe(SHEET, '  ', lib, { by: 'local', ask: ask(ANSWER) }), /Describe the character first/);
});

test('a chimera keeps its body parts: its races are not proposed', async () => {
  const chimera = { ...SHEET, ancestry: [{ race: 'human', share: 0.5, regions: ['torso'] }, { race: 'dragonkin', share: 0.5, regions: ['arms'] }] };
  const r = await describe.describe(chimera, TEXT, lib, { by: 'local', ask: ask(ANSWER) });
  assert.equal(row(r, 'races'), undefined);
  assert.ok(row(r, 'age'));
});

test('the prompt has the ids to choose from, not the library; the text is the author’s; the purpose is declared', async () => {
  let q; await describe.describe(SHEET, TEXT, lib, { by: 'local', ask: async x => { q = x; return ANSWER; } });
  assert.equal(q.purpose, 'cast-from-description');
  for (const id of ['high-elf', 'long-elf-ears', trait, handicap, 'vampire']) assert.ok(q.prompt.includes(id), id);
  assert.ok(q.prompt.includes(TEXT));
  assert.ok(q.prompt.length < 9000, String(q.prompt.length));
});

test('safety: sexual wording never goes to Claude; about a minor it goes nowhere, also when the answer says so', async () => {
  let asked = 0;
  const count = value => async () => { asked++; return value; };
  const adult = 'Orla, 38, had sex with the harbour master.';
  await assert.rejects(() => describe.describe(SHEET, adult, lib, { by: 'claude', ask: count(ANSWER) }), /local model/);
  for (const [sheet, text] of [[SHEET, 'A teenager who had sex.'], [{ ...SHEET, age: 16 }, adult]])
    await assert.rejects(() => describe.describe(sheet, text, lib, { by: 'local', ask: count(ANSWER) }), /under 18/);
  assert.equal(asked, 0);
  await assert.rejects(() => describe.describe(SHEET, adult, lib, { by: 'local', ask: count({ ...ANSWER, age: 15 }) }), /under 18/);
  let q; await describe.describe(SHEET, adult, lib, { by: 'local', ask: async x => { q = x; return ANSWER; } });
  assert.equal(q.explicit, true, 'only a model on this PC may read it');
  await assert.doesNotReject(() => describe.describe(SHEET, 'A boy of 12 who carries lanterns.', lib, { by: 'claude', ask: count({ age: 12 }) }));
});

test('text from an explicit chapter pasted into the description is stopped by the guard', async () => {
  const text = 'one two three four five six seven eight nine ten';
  guard.setSource(() => new guard.Firewall({ flagged: [{ path: 'Chapters/02 Night.md', texts: [text] }] }));
  try {
    await assert.rejects(() => describe.describe(SHEET, text, lib, { by: 'claude', ask: async q => (await replay.once({ ...q, guard: { purpose: q.purpose } })).value }), e => e.code === 'CLAUDE_BLOCKED');
  } finally { guard.setSource(() => new guard.Firewall()); }
});

test('every field has to be answered, with null for "not said": a local model skips optional ones (22 Dec, qwen3:14b gave only the race)', () => {
  const { SCHEMA, SYSTEM } = require('../electron/builders/describe.cjs');
  assert.deepEqual([...SCHEMA.required].sort(), Object.keys(SCHEMA.properties).sort());
  for (const [k, v] of Object.entries(SCHEMA.properties)) assert.ok(v.type === 'array' || v.anyOf?.some(x => x.type === 'null'), k);
  assert.match(SYSTEM, /null/);
});
