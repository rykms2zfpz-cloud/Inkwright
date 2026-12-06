// M7: continuity engine v2 (HANDOFF Part 4 P2 #9). Done when: deterministic validators catch the fixture errors.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ct = require('../electron/core/continuity.cjs');
const FX = path.resolve('test/fixtures/continuity');
const state = () => JSON.parse(fs.readFileSync(path.join(FX, 'state.json'), 'utf8'));
const text = f => fs.readFileSync(path.join(FX, f), 'utf8');

// The continuity pass reported: Strength +2 (but the window says 15), Lamp Oil -3 → wait for approval.
const reported = [
  { who: 'Marrow', field: 'Strength', change: 2, to: 15, evidenceQuote: 'Strength: 15' },
  { who: 'the keeper', field: 'Lamp Oil', change: -1, evidenceQuote: 'the last of the oil' },
];

test('the continuity pass becomes pending diffs {entityId, field, from, to, evidenceQuote, chapter}; nothing changes before approval', () => {
  const s = state();
  const diffs = ct.propose(s, 5, reported, text('chapter5-errors.md'));
  assert.equal(diffs.length, 2);
  const d = diffs[0];
  assert.deepEqual({ entityId: d.entityId, field: d.field, from: d.from, to: d.to, chapter: d.chapter, status: d.status }, { entityId: 'marrow', field: 'Strength', from: 12, to: 15, chapter: 5, status: 'pending' });
  assert.equal(diffs[1].entityId, 'marrow');                          // found through the alias
  assert.equal(diffs[1].to, 2);                                       // from 3, change -1
  assert.equal(s.entities.marrow.fields.Strength, 12);
  ct.decide(s, diffs[1].id, 'approve');
  assert.equal(s.entities.marrow.fields['Lamp Oil'], 2);
  ct.decide(s, diffs[0].id, 'approve', { to: 14 });                   // the author corrects the number
  assert.equal(s.entities.marrow.fields.Strength, 14);
  assert.throws(() => ct.decide(s, 'nope', 'approve'), /diff/i);
});

test('fixture errors: every planted error is caught by a deterministic validator', () => {
  const s = state();
  ct.propose(s, 5, reported, text('chapter5-errors.md'));
  const issues = ct.validate(s, { chapter: 5, text: text('chapter5-errors.md') });
  const kinds = issues.map(i => i.kind);
  // arithmetic: 12 + 2 is not 15 (diff), and the window's Lamp Oil -1 breaks the rule min 0
  assert.ok(issues.some(i => i.kind === 'arithmetic' && /Strength/.test(i.message) && /12 \+ 2/.test(i.message)), JSON.stringify(issues));
  assert.ok(issues.some(i => i.kind === 'rule' && /Lamp Oil/.test(i.message)));
  // the status window disagrees with the ledger
  assert.ok(issues.some(i => i.kind === 'window' && /Strength/.test(i.message)));
  // fuzzy canonical names: "Firebolt" is the skill "Fire Bolt"
  assert.ok(issues.some(i => i.kind === 'name' && i.found === 'Firebolt' && i.canonical === 'Fire Bolt'));
  // timeline: day 5 comes after day 7 of chapter 4
  assert.ok(issues.some(i => i.kind === 'timeline' && /5/.test(i.message) && /7/.test(i.message)));
  // dead or absent characters acting
  assert.ok(issues.some(i => i.kind === 'dead' && i.entityId === 'hask' && i.severity === 'error'));
  assert.ok(issues.some(i => i.kind === 'absent' && i.entityId === 'ilse' && i.severity === 'warn'));
  for (const i of issues) assert.ok(i.message && i.severity, 'every issue says what and how bad');
  assert.ok(kinds.length >= 7);
});

test('no false alarms on the clean version: memories of the dead, the exact skill name, a later day, matching window', () => {
  const s = state();
  const clean = text('chapter5-clean.md');
  ct.propose(s, 5, [{ who: 'Marrow', field: 'Strength', change: 2, evidenceQuote: 'Strength: 14' }, { who: 'Marrow', field: 'Lamp Oil', change: -1, evidenceQuote: 'Lamp Oil: 2' }], clean);
  const issues = ct.validate(s, { chapter: 5, text: clean });
  assert.deepEqual(issues, []);
});

test('a flashback chapter may go back in time and show the dead acting', () => {
  const s = state();
  const t = 'Day 2. Old Hask said the tower would outlive them all.';
  assert.deepEqual(ct.validate(s, { chapter: 5, text: t, flashback: true }).map(i => i.kind), []);
  assert.deepEqual(ct.validate(s, { chapter: 5, text: t }).map(i => i.kind).sort(), ['dead', 'timeline']);
});

test('an evidence quote that is not in the chapter is flagged; an unknown name becomes a new entity proposal', () => {
  const s = state();
  const [d, n] = ct.propose(s, 5, [{ who: 'Marrow', field: 'Level', change: 1, evidenceQuote: 'He felt stronger.' }, { who: 'Brannoch', field: 'status', to: 'dead', evidenceQuote: 'Marrow climbed' }], text('chapter5-errors.md'));
  assert.equal(d.evidenceFound, false);
  assert.equal(n.entityId, null);
  assert.equal(n.newEntity, 'Brannoch');
  ct.decide(s, n.id, 'approve');
  const e = Object.values(s.entities).find(x => x.name === 'Brannoch');
  assert.equal(e.status, 'dead');
  assert.equal(e.since, 5);
});

test('snapshots per chapter and migration from the v1 ledger', () => {
  const s = state();
  ct.snapshot(s, 5);
  s.entities.marrow.fields.Strength = 20;
  assert.equal(s.snapshots['5'].marrow.fields.Strength, 12);
  const v2 = ct.fromLedger({ current: { Marrow: { Strength: 9, Rank: 'Novice' } }, items: [{ who: 'Marrow', item: 'Fire Bolt', note: 'skill' }], perChapter: [] });
  const m = Object.values(v2.entities).find(e => e.name === 'Marrow');
  assert.equal(m.fields.Strength, 9);
  assert.equal(m.fields.Rank, 'Novice');
  assert.ok(Object.values(v2.entities).some(e => e.name === 'Fire Bolt'));
  assert.equal(v2.version, 2);
});

/** An in-memory novel: load/store/write like the real one. */
function memNovel(files = {}) {
  const data = { ...files };
  const written = [];
  return { data, written, load: (k, d) => (k in data ? JSON.parse(JSON.stringify(data[k])) : d), store: (k, v) => { data[k] = JSON.parse(JSON.stringify(v)); }, write: (rel, text, who, summary) => written.push({ rel, text, who, summary }), title: () => 'Test' };
}

test('after a chapter: diffs are filed, the day is recorded, issues are stored for the chapter', () => {
  const novel = memNovel({ 'inkwright/continuity.json': state() });
  const r = ct.afterChapter(novel, { number: 5, text: text('chapter5-errors.md'), reported });
  assert.equal(r.diffs.length, 2);
  assert.ok(r.issues.some(i => i.kind === 'dead'));
  const s = ct.load(novel);
  assert.equal(s.days['5'], 5);
  assert.equal(s.issues['5'].length, r.issues.length);
  assert.equal(s.diffs.filter(d => d.status === 'pending').length, 2);
});

test('approving or rejecting a diff corrects the v1 ledger the writer reads (rejecting puts the old value back)', () => {
  const novel = memNovel({ 'inkwright/continuity.json': state(), 'ledger.json': { current: { Marrow: { Strength: 15, 'Lamp Oil': 2, Level: 4 } }, perChapter: [], items: [] } });
  const { diffs } = ct.afterChapter(novel, { number: 5, text: text('chapter5-errors.md'), reported });
  ct.decideAndSync(novel, diffs[0].id, 'approve', { to: 14 });
  assert.equal(novel.load('ledger.json').current.Marrow.Strength, 14);
  ct.decideAndSync(novel, diffs[1].id, 'reject');
  assert.equal(novel.load('ledger.json').current.Marrow['Lamp Oil'], 3);
  assert.equal(ct.load(novel).entities.marrow.fields.Strength, 14);
  assert.ok(novel.written.some(w => w.rel === 'Progression Ledger.md'));
});

test('editing an entity: status, aliases and the main character; unknown fields are refused', () => {
  const novel = memNovel({ 'inkwright/continuity.json': state() });
  ct.updateEntity(novel, 'ilse', { status: 'alive' });
  assert.equal(ct.load(novel).entities.ilse.status, 'alive');
  ct.updateEntity(novel, 'hask', { status: 'dead', since: 2, aliases: ['Hask', 'the old man'] });
  assert.deepEqual(ct.load(novel).entities.hask.aliases, ['Hask', 'the old man']);
  ct.setMain(novel, 'ilse');
  assert.equal(ct.load(novel).main, 'ilse');
  assert.throws(() => ct.updateEntity(novel, 'ilse', { status: 'undead' }), /status/);
  assert.throws(() => ct.updateEntity(novel, 'nobody', { status: 'dead' }), /Unknown/);
});
