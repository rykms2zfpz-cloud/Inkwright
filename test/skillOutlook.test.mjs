// S5 (ADR 135): what a skill would mean for a character, and two sides of the cast next to each other.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { outlook, clashes } from '../src/skillRules.js';
import { skillsAt, sideBySide } from '../src/castCompare.js';

const skill = (id, more = {}) => ({ id, name: id[0].toUpperCase() + id.slice(1), type: 'skill', rank: '', affinities: [], effect: '', limits: [], evolvesInto: [], ...more, prerequisites: { stats: {}, traits: [], skills: [], ...more.prerequisites } });
const lib = {
  ranks: [{ id: 'iron', name: 'Iron' }, { id: 'gold', name: 'Gold' }],
  affinities: [{ id: 'fire', name: 'Fire', opposes: ['ice'] }, { id: 'ice', name: 'Ice', opposes: [] }],
  skills: [skill('spark', { affinities: ['fire'], evolvesInto: ['blaze'] }), skill('blaze', { rank: 'gold', prerequisites: { skills: ['spark'], stats: { INT: 14 }, traits: ['mage-born'] } }), skill('storm', { prerequisites: { skills: ['spark', 'gale'] } }), skill('gale'), skill('frost', { affinities: ['ice'] })],
};
const wren = (skills = [], more = {}) => ({ name: 'Wren', rank: 'iron', traits: [], handicaps: [], skills, ...more });
const see = (sheet, id, o = {}) => outlook(sheet, lib, id, { stats: { INT: 10 }, chapters: 4, ...o });

test('a skill that fits: nothing is missing, and it says what it opens and leads towards', () => {
  assert.deepEqual(see(wren(), 'spark'), { missing: [], unsure: [], opens: ['blaze'], towards: [{ id: 'storm', needs: ['gale'] }], becomes: ['blaze'] });
  assert.deepEqual(see(wren([{ skill: 'gale', status: 'known' }]), 'spark').opens, ['blaze', 'storm']);
  assert.deepEqual(see(wren([{ skill: 'blaze', status: 'planned' }]), 'spark').opens, [], 'what is on the sheet already is nothing new');
});

test('too early: rank, stats, traits and the skills before it, each in one sentence', () => {
  assert.deepEqual(see(wren(), 'blaze').missing, ['Needs the rank Gold; Wren is Iron.', 'Needs INT 14; Wren has 10.', 'Needs the trait mage-born.', 'Needs Spark first.']);
  assert.deepEqual(see(wren([{ skill: 'spark', status: 'known' }], { rank: 'gold', traits: ['mage-born'] }), 'blaze', { stats: { INT: 14 } }).missing, []);
});

test('a skill before it that is only planned, comes later, or is lost, does not count yet', () => {
  const says = s => see(wren([{ skill: 'spark', ...s }], { rank: 'gold', traits: ['mage-born'] }), 'blaze', { stats: { INT: 20 } }).missing;
  assert.deepEqual(says({ status: 'planned' }), ['Needs Spark first, which is only planned.']);
  assert.deepEqual(says({ status: 'planned', fromChapter: 9 }), ['Needs Spark first, which comes in chapter 9.']);
  assert.deepEqual(says({ status: 'known', fromChapter: 9 }), ['Needs Spark first, which comes in chapter 9.']);
  assert.deepEqual(says({ status: 'known', fromChapter: 5 }), [], 'the next chapter is chapter 5');
  assert.deepEqual(says({ status: 'known', untilChapter: 3 }), ['Needs Spark first, which ends in chapter 3.']);
  assert.deepEqual(says({ status: 'lost' }), ['Needs Spark first, which is lost.']);
});

test('what can’t be checked is said, not guessed; opposed elements are named', () => {
  const s = see(wren([], { rank: undefined }), 'blaze', { stats: undefined });
  assert.deepEqual(s.unsure, ['Needs the rank Gold. Wren has no rank set.', 'Needs INT 14.']);
  assert.equal(s.missing.some(t => /rank|INT/.test(t)), false);
  const sheet = wren([{ skill: 'spark', status: 'known' }]);
  assert.deepEqual(see(sheet, 'frost').missing, ['Spark (Fire) and Frost (Ice) use opposed affinities. What does that cost Wren?']);
  assert.deepEqual(clashes({ ...sheet, skills: [...sheet.skills, { skill: 'frost', status: 'known' }] }, lib).map(c => c.text), ['Spark (Fire) and Frost (Ice) use opposed affinities. What does that cost Wren?'], 'the same sentence as on the list');
  assert.equal(outlook(sheet, lib, 'nobody', { chapters: 0 }), null);
});

test('skills at a chapter: only what they can do then', () => {
  const s = wren([{ skill: 'spark', status: 'known', fromChapter: 3 }, { skill: 'gale', status: 'known', untilChapter: 2 }, { skill: 'frost', status: 'planned', fromChapter: 1 }, { skill: 'storm', status: 'lost', fromChapter: 1, untilChapter: 2 }]);
  assert.deepEqual(skillsAt(s, 2), ['gale', 'storm']);
  assert.deepEqual(skillsAt(s, 3), ['spark']);
  assert.deepEqual(skillsAt({}, 1), []);
});

test('side by side: every stat with its difference, skills only here, only there, and both', () => {
  const r = sideBySide({ stats: { STR: 10, INT: 12.5 }, skills: ['a', 'b'] }, { stats: { STR: 14, INT: 12.2 }, skills: ['b', 'c'] });
  assert.deepEqual(r.stats, [{ id: 'STR', a: 10, b: 14, diff: 4 }, { id: 'INT', a: 12.5, b: 12.2, diff: -0.3 }]);
  assert.deepEqual([r.onlyA, r.onlyB, r.both], [['a'], ['c'], ['b']]);
});
