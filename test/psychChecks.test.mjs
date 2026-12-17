// Part B, PR B3 (ADR 059): fiction-only types, cross-item rules (psych-rules.json) and cast.checkPsych. One test per
// row of the HANDOFF-BUILDERS B.4 table, plus "a supernatural cause downgrades to info".
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');

const templates = require('../electron/builders/templates.cjs');
const { CharacterSheet } = require('../electron/builders/schemas.cjs');
const { checkPsych, facts } = require('../electron/builders/psych.cjs');
const rules = require('../electron/core/setupRules.cjs');
const lib = templates.loadAll();

/** A character with the given psych block. @param {any} psych @param {any} [extra] */
const who = (psych, extra = {}) => ({ id: 'mira', name: 'Mira', age: 24, ancestry: [{ race: 'human', share: 1 }], psych, ...extra });
const ids = (/** @type {any} */ psych, /** @type {any} */ extra) => checkPsych(who(psych, extra), lib).checks.map(c => c.id);
const fired = (/** @type {any} */ psych, /** @type {string} */ id, /** @type {any} */ extra) => checkPsych(who(psych, extra), lib).checks.find(c => c.id === id);

const FICTION = ['yandere', 'yangire', 'tsundere', 'kuudere', 'dandere', 'deredere', 'himedere', 'kamidere', 'bakadere', 'sadodere', 'dorodere', 'mayadere',
  'undere', 'hiyakasudere', 'chuunibyou', 'genki', 'ojou-sama', 'onee-san', 'cold-young-master', 'arrogant-young-master', 'battle-maniac', 'smiling-villain',
  'hidden-power-slacker', 'op-humble-mc'];

test('every fiction type from the seed list is there, is marked fiction and names real analogues', () => {
  const fic = [...lib.psychology.values()].filter(p => p.kind === 'fiction');
  assert.deepEqual(fic.map(p => p.id).sort(), [...FICTION].sort());
  for (const p of fic) {
    assert.equal(p.realism, 'fiction', p.id);
    assert.ok(p.realAnalogues.length > 0 && p.realAnalogues.every((/** @type {string} */ a) => lib.psychology.get(a)?.kind !== 'fiction'), p.id);
    assert.ok(p.misconceptions.length && p.strengths.length && p.portrayalNotes, `${p.id}: says what fiction exaggerates`);
    assert.match(p.ai.snippet, /fiction type/, p.id);
  }
  assert.ok(get('yandere').realAnalogues.includes('anxious-preoccupied'));
  assert.match(get('yandere').portrayalNotes, /abuse/);
});
const get = (/** @type {string} */ id) => lib.psychology.get(id);

test('a sheet keeps its psych block; an old sheet without one is still valid', () => {
  const r = CharacterSheet.safeParse({ schemaVersion: 1, ...who({ ids: ['tsundere'], dims: { neuroticism: 70 } }) });
  assert.ok(r.success);
  assert.deepEqual(r.data.psych.ids, ['tsundere']);
  assert.deepEqual(r.data.psych.dismissed, []);
  assert.ok(CharacterSheet.safeParse({ schemaVersion: 1, ...who(undefined) }).success);
  assert.equal(CharacterSheet.safeParse({ schemaVersion: 1, ...who({ dims: { neuroticism: 140 } }) }).success, false);
});

test('facts: chosen ids, slider values, cues from the author\'s text, age and cause', () => {
  const f = facts(who({ ids: ['ocd', 'no-such-item'], dims: { openness: 60, 'not-a-dim': 5 }, text: { snapshot: 'She just likes things tidy.' } }), lib);
  assert.deepEqual(f['psych.ids'], ['ocd']);
  assert.equal(f['psych.dims.openness'], 60);
  assert.equal(f['psych.dims.not-a-dim'], undefined);
  assert.deepEqual(f['psych.cues'], ['likes-tidy']);
  assert.equal(f.age, 24);
  assert.equal(f.cause, 'natural');
  for (const k of Object.keys(f)) assert.ok(rules.known(k), `${k} is a known fact (no dev warning)`);
  assert.deepEqual(checkPsych(who({ ids: ['no-such-item'] }), lib).unknown, ['no-such-item']);
});

// ---- B.4 table, row by row ------------------------------------------------------------------------------------------
test('B.4: psychopathy with high affective empathy warns (cognitive empathy may stay high); antisocial PD notes it', () => {
  const c = fired({ ids: ['psychopathy-primary'], dims: { 'affective-empathy': 85, 'cognitive-empathy': 90 } }, 'psychopathy-primary#1');
  assert.equal(c?.severity, 'warn');
  assert.match(c.why, /cognitive empathy/i);
  assert.equal(fired({ ids: ['psychopathy-primary'], dims: { 'affective-empathy': 15, 'cognitive-empathy': 90 } }, 'psychopathy-primary#1'), undefined);
  assert.equal(fired({ ids: ['antisocial-pd'], dims: { 'affective-empathy': 85 } }, 'antisocial-pd#2')?.severity, 'info');
});

test('B.4: antisocial PD under 18 warns', () => {
  assert.equal(fired({ ids: ['antisocial-pd'] }, 'antisocial-pd#1', { age: 16 })?.severity, 'warn');
  assert.equal(fired({ ids: ['antisocial-pd'] }, 'antisocial-pd#1', { age: 30 }), undefined);
});

test('B.4: grandiose narcissism with high humility warns', () => {
  assert.equal(fired({ ids: ['narcissism-grandiose'], dims: { 'honesty-humility': 85 } }, 'narcissism-grandiose#1')?.severity, 'warn');
  assert.equal(fired({ ids: ['narcissistic-pd'], dims: { 'honesty-humility': 85 } }, 'narcissistic-pd#1')?.severity, 'warn');
});

test('B.4: avoidant PD with high extraversion is info', () => {
  assert.equal(fired({ ids: ['avoidant-pd'], dims: { extraversion: 80 } }, 'avoidant-pd#1')?.severity, 'info');
});

test('B.4: schizoid with a strong wish for closeness warns, by attachment or by the author\'s words', () => {
  assert.equal(fired({ ids: ['schizoid-pd', 'anxious-preoccupied'] }, 'schizoid-wants-closeness')?.severity, 'warn');
  assert.ok(ids({ ids: ['schizoid-pd'], text: { core: 'Secretly he longs for closeness.' } }).includes('schizoid-wants-closeness'));
  assert.ok(!ids({ ids: ['schizoid-pd', 'dismissive-avoidant'] }).includes('schizoid-wants-closeness'));
});

test('B.4: autism written as "no empathy" warns', () => {
  assert.equal(fired({ ids: ['autism'], dims: { 'affective-empathy': 10 } }, 'autism-no-empathy')?.severity, 'warn');
  assert.ok(ids({ ids: ['autism'], text: { snapshot: 'He has no empathy at all.' } }).includes('autism-no-empathy'));
  assert.ok(!ids({ ids: ['autism'], dims: { 'affective-empathy': 70, 'cognitive-empathy': 30 } }).includes('autism-no-empathy'));
});

test('B.4: OCD described as liking things tidy is info', () => {
  assert.equal(fired({ ids: ['ocd'], text: { behaviour: 'She likes things neat.' } }, 'ocd-tidy')?.severity, 'info');
  assert.ok(!ids({ ids: ['ocd'], text: { behaviour: 'Checks the stove twelve times; the thought that the house will burn will not leave.' } }).includes('ocd-tidy'));
});

test('B.4: bipolar shown as mood swings within minutes is info', () => {
  assert.equal(fired({ ids: ['bipolar-2'], text: { stress: 'Mood swings within minutes when tired.' } }, 'bipolar-fast-swings')?.severity, 'info');
});

test('B.4: borderline with secure attachment is info', () => {
  assert.equal(fired({ ids: ['borderline-pd', 'secure'] }, 'borderline-secure')?.severity, 'info');
  assert.ok(!ids({ ids: ['borderline-pd', 'fearful-avoidant'] }).includes('borderline-secure'));
});

test('B.4: yandere with secure attachment or high trust is info', () => {
  assert.equal(fired({ ids: ['yandere', 'secure'] }, 'yandere-secure')?.severity, 'info');
  assert.ok(ids({ ids: ['yandere'], dims: { 'trust-baseline': 80 } }).includes('yandere-secure'));
  assert.ok(!ids({ ids: ['yandere', 'anxious-preoccupied'], dims: { 'trust-baseline': 20 } }).includes('yandere-secure'));
});

test('B.4: all four dark traits and "beloved by everyone" is info', () => {
  const dark = ['psychopathy-primary', 'narcissism-grandiose', 'machiavellianism', 'everyday-sadism'];
  assert.equal(fired({ ids: dark, text: { snapshot: 'Beloved by everyone in the sect.' } }, 'dark-tetrad-beloved')?.severity, 'info');
  assert.ok(!ids({ ids: dark.slice(0, 3), text: { snapshot: 'Beloved by everyone in the sect.' } }).includes('dark-tetrad-beloved'));
});

test('B.4: a condition fixed after one talk is info', () => {
  assert.equal(fired({ ids: ['ptsd'], text: { arc: 'Cured after one talk with the healer.' } }, 'condition-quick-fix')?.severity, 'info');
  assert.ok(!ids({ ids: ['tsundere'], text: { arc: 'Cured after one talk with the healer.' } }).includes('condition-quick-fix'), 'only real conditions');
});

test('B.4: a supernatural cause downgrades every warning to info, "explained by" the author\'s note', () => {
  const psych = { ids: ['psychopathy-primary', 'schizoid-pd', 'anxious-preoccupied'], dims: { 'affective-empathy': 90 } };
  assert.ok(checkPsych(who(psych), lib).checks.some(c => c.severity === 'warn'));
  const { checks } = checkPsych(who({ ...psych, cause: { kind: 'supernatural', note: 'a demon soul overlay' } }), lib);
  assert.ok(checks.length >= 2);
  for (const c of checks) { assert.equal(c.severity, 'info'); assert.equal(c.explainedBy, 'a demon soul overlay'); }
  assert.equal(checkPsych(who({ ...psych, cause: { kind: 'supernatural' } }), lib).checks[0].explainedBy, 'a supernatural cause');
});

test('dismissed checks stay quiet; warnings come before info', () => {
  const psych = { ids: ['antisocial-pd', 'borderline-pd', 'secure'] };
  const all = checkPsych(who(psych, { age: 15 }), lib).checks;
  assert.deepEqual(all.map(c => c.severity), ['warn', 'info']);
  assert.deepEqual(checkPsych(who({ ...psych, dismissed: ['antisocial-pd#1'] }, { age: 15 }), lib).checks.map(c => c.id), ['borderline-secure']);
});

test('the cross-check refuses rules with non-psych facts, unknown items, unknown cues and broken patterns', () => {
  const pr = lib.psychRules;
  const bad = { cues: new Map([...pr.cues, ['broken', { id: 'broken', label: 'x', patterns: ['(unclosed'] }]]), rules: new Map(pr.rules) };
  bad.rules.set('x', { id: 'x', severity: 'info', message: 'Only for this test, nothing else.', why: 'Only for this test, nothing else.', suggest: [], evidence: 'proposal', sources: [],
    when: { all: [{ fact: 'genre.ids', op: 'contains', value: 'a' }, { fact: 'psych.ids', op: 'contains', value: 'nobody' }, { fact: 'psych.cues', op: 'contains', value: 'nope' }, { fact: 'psych.dims.grit', op: 'gte', value: 1 }] } });
  const problems = templates.crossCheck({ ...lib, psychRules: bad });
  for (const re of [/not a valid pattern/, /may only use psych facts/, /unknown psychology item "nobody"/, /unknown cue "nope"/, /unknown dimension "grit"/]) assert.ok(problems.some(p => re.test(p)), String(re));
});
