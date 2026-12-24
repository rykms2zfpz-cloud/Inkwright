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

// ---------- stat blocks (step 3.2, ADR 042) ----------

/** The messages for one stat block, with Mara (main) and Tom in the ledger. */
function blockIssues(/** @type {string} */ rows, kind = 'stat-status') {
  const s = ct.fromLedger({ current: { Mara: { Strength: 14, Level: 4 }, Tom: { Strength: 9 } }, items: [] });
  return ct.validate(s, { chapter: 3, text: `She looked at the window.\n\n\`\`\`${kind}\n${rows}\n\`\`\`\n\nThen she left.` });
}

test('stat blocks: a wrong sum is flagged, with the line and the right result', () => {
  for (const [row, right] of [['Gold: 120 + 30 = 160', 150], ['Gold: 1,200 - 200 = 900', 1000], ['Agility: 12 → 15 (+2)', 14], ['Agility: 15 (12 + 2)', 14], ['HP: 100 -> 70 (-20)', 80]]) {
    const issues = blockIssues(`[Status]\n${row}`);
    assert.equal(issues.length, 1, `${row}: ${JSON.stringify(issues)}`);
    assert.equal(issues[0].kind, 'arithmetic');
    assert.equal(issues[0].quote, row);
    assert.ok(issues[0].message.includes(String(right)), issues[0].message);
  }
  assert.equal(blockIssues('Damage: 10 + 5 = 16', 'stat-skill').length, 1, 'in every kind of block');
});

test('stat blocks: a right sum is quiet, and a layout it does not know is ignored', () => {
  for (const row of ['Gold: 120 + 30 = 150', 'Weight: 0.1 + 0.2 = 0.3', 'Agility: 12 → 14 (+2)', 'Agility: 14 (12 + 2)', 'Strength: 12 + 2 = 14', 'Strength: 14 (+2)', 'Strength: 12 (+2)', 'HP: 120/140',
    'XP: 900 → 50 (+150)', 'Damage: 10 x 2 = 25', 'Damage: 2d6 + 3 = 99', 'Bonus: 10% + 5% = 20%', 'Range: 5-10 m', 'Strength: about 12 + 2 = 15', 'Strength: ???', 'You gained 12 + 2 = 15 friends!'])
    assert.deepEqual(blockIssues(`[Status]\n${row}`), [], row);
});

test('stat blocks: the numbers are checked against the ledger of the character the block names', () => {
  const says = (/** @type {string} */ rows, /** @type {string} */ kind) => blockIssues(rows, kind).filter(i => i.kind === 'window').map(i => [i.entityId, i.quote]);
  assert.deepEqual(says('Strength: 15'), [['mara', 'Strength: 15']], 'no name: the main character');
  assert.deepEqual(says('Strength: 12 → 15 (+3)'), [['mara', 'Strength: 12 → 15 (+3)']], 'the number after the arrow counts');
  assert.deepEqual(says('Name: Tom\nStrength: 9'), [], "Tom's own number is right");
  assert.deepEqual(says('Name: Tom\nStrength:   14'), [['tom', 'Strength:   14']]);
  assert.deepEqual(says('Name: A stranger\nStrength: 50'), [], 'nobody the ledger knows');
  assert.deepEqual(says('[Skill: Fire Bolt]\nLevel: 2', 'stat-skill'), [], "a skill's level is not the character's");
  assert.deepEqual(says('[Level: 5]'), [['mara', '[Level: 5]']], 'as before: a window of one line');
});

test('a status line the editor saved with escaped brackets is read like any other', () => {
  const read = (/** @type {string} */ t) => ct.windowStats(t).map(w => [w.stat, w.value]);
  assert.deepEqual(read('\\[Level: 4\\]'), [['Level', 4]]);
  assert.deepEqual(read('\\[Level: 4\\]'), read('[Level: 4]'));
  assert.equal(ct.windowStats('\\[Level: 4\\]')[0].line, '\\[Level: 4\\]', 'the line as it stands in the file, so it can be found there');
});
