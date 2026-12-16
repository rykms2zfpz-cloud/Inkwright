// Part B, PR B1 (ADR 059): the cast psychology library, part 1. Real research traits and dimensions described by what
// a reader would see; strict schema; cross-checks; checks written in the Story Setup condition language.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');

const templates = require('../electron/builders/templates.cjs');
const { PsychItem, PSYCH_KINDS } = require('../electron/builders/schemas.cjs');
const rules = require('../electron/core/setupRules.cjs');
const lib = templates.loadAll();
const psy = lib.psychology;
const get = (/** @type {string} */ id) => { const p = psy.get(id); assert.ok(p, id); return p; };

test('part 1 is complete: OCEAN + honesty-humility + story dimensions, Dark Tetrad and research traits, attachment, defences, stress', () => {
  const ids = (/** @type {string} */ k) => [...psy.values()].filter(p => p.kind === k).map(p => p.id);
  for (const d of ['openness', 'conscientiousness', 'extraversion', 'agreeableness', 'neuroticism', 'honesty-humility', 'affective-empathy', 'cognitive-empathy',
    'impulsivity', 'risk-appetite', 'need-for-control', 'self-esteem-stability', 'shame-proneness', 'moral-rigidity', 'trust-baseline']) assert.ok(ids('dimension').includes(d), d);
  for (const t of ['psychopathy-primary', 'psychopathy-secondary', 'narcissism-grandiose', 'narcissism-vulnerable', 'machiavellianism', 'everyday-sadism', 'alexithymia',
    'sensory-sensitivity', 'perfectionism-self', 'perfectionism-social', 'grit', 'authoritarianism', 'need-for-cognition', 'sensation-seeking', 'locus-internal', 'locus-external']) assert.ok(ids('trait').includes(t), t);
  assert.deepEqual(ids('attachment').sort(), ['anxious-preoccupied', 'dismissive-avoidant', 'fearful-avoidant', 'secure']);
  assert.equal(ids('defence').length, 9);
  assert.deepEqual(ids('stress').sort(), ['fawn', 'fight', 'flight', 'freeze']);
  assert.equal(ids('condition').length + ids('fiction').length, 0, 'conditions come in B2, fiction types in B3');
});

test('every item shows behaviour a reader can see, and research items cite a source; dimensions describe both ends', () => {
  for (const p of psy.values()) {
    assert.ok(p.behaviour.length >= 3, p.id);
    if (p.evidence === 'research') assert.ok(p.sources.length > 0, p.id);
    if (p.kind === 'dimension') { assert.ok(p.low && p.high, p.id); assert.match(p.ai.snippet, /\{level\}/, p.id); }
    if (p.kind === 'trait') assert.ok(p.strengths.length > 0, `${p.id}: every type gets real strengths`);
  }
});

test('the schema is strict and the cross-check catches broken references', () => {
  const ok = get('machiavellianism');
  assert.ok(PsychItem.safeParse(ok).success);
  assert.equal(PsychItem.safeParse({ ...ok, invented: 1 }).success, false);
  assert.equal(PsychItem.safeParse({ ...ok, behaviour: ['one'] }).success, false);
  assert.ok(PSYCH_KINDS.includes('fiction'));
  const bad = new Map(psy);
  bad.set('test-fiction', { ...ok, id: 'test-fiction', kind: 'fiction', realism: 'fiction', realAnalogues: ['no-such-thing'], dims: [{ dim: 'grit', lean: 'high' }],
    conflicts: [{ when: { fact: 'genre.ids', op: 'contains', value: 'x' }, severity: 'info', why: 'Only for this test, nothing else.' }] });
  const problems = templates.crossCheck({ ...lib, psychology: bad });
  assert.ok(problems.some(p => /unknown real analogue "no-such-thing"/.test(p)));
  assert.ok(problems.some(p => /unknown dimension "grit"/.test(p)));
  assert.ok(problems.some(p => /may only use psych facts/.test(p)));
  assert.deepEqual(templates.crossCheck(lib), []);
});

test('checks use the Story Setup evaluator: psychopathy with high affective empathy warns; with low it does not', () => {
  const [c] = get('psychopathy-primary').conflicts;
  assert.equal(c.severity, 'warn');
  assert.match(c.why, /cognitive empathy/i);
  assert.equal(rules.evaluate(c.when, { 'psych.dims.affective-empathy': 85 }), true);
  assert.equal(rules.evaluate(c.when, { 'psych.dims.affective-empathy': 20 }), false);
  assert.equal(rules.evaluate(get('narcissism-grandiose').conflicts[0].when, { 'psych.dims.honesty-humility': 80 }), true);
});
