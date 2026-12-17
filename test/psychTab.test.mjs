// Part B, PR B4 (ADR 059): the Cast view's Psychology tab helpers, the archetype presets and what main sends.
import { test } from 'vitest';
import { createRequire } from 'node:module';
import { PSYCH_GROUPS, applyPreset, completeness, dimReading, dismiss, findItems, restoreDismissed, setCause, setDim, setText, toggleItem } from '../src/psych.js';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');

const templates = require('../electron/builders/templates.cjs');
const { forCast, presetNames, checkPsych } = require('../electron/builders/psych.cjs');
const lib = templates.loadAll();
const setup = require('../electron/core/storySetup.cjs').load();
const kindOf = (/** @type {string} */ id) => lib.psychology.get(id)?.kind;

test('every preset belongs to a real hero or villain archetype and names real items; heroes and villains are covered', () => {
  for (const p of lib.psychPresets.values()) assert.ok(['protagonist', 'antagonist'].includes(setup.byId.get(p.id)?.kind), p.id);
  const people = setup.items.filter((/** @type {any} */ i) => ['protagonist', 'antagonist'].includes(i.kind));
  assert.ok(lib.psychPresets.size >= people.length * 0.8, 'most archetypes have a preset');
  for (const id of ['protagonist.regressor', 'antagonist.young-master', 'antagonist.rival-love']) assert.ok(lib.psychPresets.has(id), id);
  const bad = new Map(lib.psychPresets);
  bad.set('protagonist.x', { id: 'protagonist.x', ids: ['openness', 'nope'], dims: { grit: 50 } });
  const problems = templates.crossCheck({ ...lib, psychPresets: bad });
  for (const re of [/"openness" is a dimension/, /unknown psychology item "nope"/, /unknown dimension "grit"/]) assert.ok(problems.some(p => re.test(p)), String(re));
});

test('main sends the tab every item (dimensions with both ends) and presets named from the Story Setup library', () => {
  const c = forCast(lib, setup.byId);
  assert.equal(c.items.length, lib.psychology.size);
  const open = c.items.find((/** @type {any} */ i) => i.id === 'openness');
  assert.ok(open.low && open.high);
  assert.equal(c.items.find((/** @type {any} */ i) => i.id === 'schizophrenia').realism, 'clinical');
  const yb = c.presets.find((/** @type {any} */ p) => p.id === 'antagonist.young-master');
  assert.equal(yb.kind, 'antagonist');
  assert.equal(yb.name, setup.byId.get('antagonist.young-master').name);
  assert.deepEqual(presetNames(lib)['antagonist.rival-love'], ['Tsundere']);
});

test('picking: attachment is one choice, other kinds add up; removing works', () => {
  let p = toggleItem(undefined, 'tsundere', 'fiction', kindOf);
  p = toggleItem(p, 'kuudere', 'fiction', kindOf);
  p = toggleItem(p, 'secure', 'attachment', kindOf);
  p = toggleItem(p, 'fearful-avoidant', 'attachment', kindOf);
  assert.deepEqual(p.ids, ['tsundere', 'kuudere', 'fearful-avoidant']);
  assert.deepEqual(toggleItem(p, 'kuudere', 'fiction', kindOf).ids, ['tsundere', 'fearful-avoidant']);
  assert.ok(PSYCH_GROUPS.some(g => g.kind === 'condition'));
});

test('sliders clamp to 0–100 and clear; text, cause and dismissals edit only their part', () => {
  let p = setDim({}, 'openness', 140);
  assert.equal(p.dims.openness, 100);
  p = setDim(p, 'openness', undefined);
  assert.deepEqual(p.dims, {});
  p = setText(p, 'arc', 'Slow thaw.');
  p = setCause(p, 'supernatural', 'a curse');
  assert.deepEqual(setCause(p, 'supernatural').cause, { kind: 'supernatural', note: 'a curse' });
  p = dismiss(dismiss(p, 'ocd-tidy'), 'ocd-tidy');
  assert.deepEqual(p.dismissed, ['ocd-tidy']);
  assert.deepEqual(restoreDismissed(p).dismissed, []);
  assert.equal(p.text.arc, 'Slow thaw.');
});

test('a preset adds its items and fills only the sliders not set; a chosen attachment style wins', () => {
  const preset = { ids: ['ptsd', 'grit', 'anxious-preoccupied'], dims: { 'need-for-control': 75, 'trust-baseline': 30 } };
  const p = applyPreset({ ids: ['grit', 'secure'], dims: { 'trust-baseline': 80 } }, preset, kindOf);
  assert.deepEqual(p.ids, ['grit', 'secure', 'ptsd']);
  assert.deepEqual(p.dims, { 'need-for-control': 75, 'trust-baseline': 80 });
});

test('completeness counts the ten profile parts; picked items fill stress, relationships and types', () => {
  const empty = completeness({}, kindOf);
  assert.equal(empty.total, 10);
  assert.equal(empty.filled, 1, 'only the realism check, which runs by itself');
  const p = { ids: ['tsundere', 'freeze', 'secure'], dims: { openness: 1, neuroticism: 2, extraversion: 3 }, text: { snapshot: 'x', core: 'x', behaviour: 'x', speech: 'x', arc: 'x' } };
  assert.equal(completeness(p, kindOf).filled, 10);
});

test('search finds by name, other names and summary, and always shows what is chosen; slider readings use the dimension text', () => {
  const items = forCast(lib).items;
  assert.ok(findItems(items, 'condition', 'DID', []).some((/** @type {any} */ i) => i.id === 'did'));
  assert.deepEqual(findItems(items, 'fiction', 'zzz', ['genki']).map((/** @type {any} */ i) => i.id), ['genki']);
  const open = lib.psychology.get('openness');
  assert.equal(dimReading(open, 10), open.low);
  assert.equal(dimReading(open, 90), open.high);
  assert.equal(dimReading(open, undefined), 'Not set');
});

test('checks are on by default: a fresh sheet with a contradictory pick gets a warning without asking', () => {
  const sheet = { id: 'a', name: 'A', age: 30, ancestry: [{ race: 'human', share: 1 }], psych: { ids: ['schizoid-pd'], dims: { extraversion: 90 } } };
  assert.ok(checkPsych(sheet, lib).checks.some((/** @type {any} */ c) => c.severity === 'warn'));
});
