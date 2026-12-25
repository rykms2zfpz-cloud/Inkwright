// ADR 160: skills tried in a copy, what that changes, and how often a skill is named in the chapters.
import { test, expect } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { asChanges, difference, inText, tried } from '../src/skillTrial.js';
const require = createRequire(import.meta.url);

const skill = (id, more = {}) => ({ id, name: id[0].toUpperCase() + id.slice(1), type: 'skill', rank: '', affinities: [], effect: '', limits: [], evolvesInto: [], ...more, prerequisites: { stats: {}, traits: [], skills: [], ...more.prerequisites } });
const lib = {
  ranks: [{ id: 'iron', name: 'Iron' }, { id: 'gold', name: 'Gold' }],
  affinities: [{ id: 'fire', name: 'Fire', opposes: ['ice'] }, { id: 'ice', name: 'Ice', opposes: [] }],
  skills: [skill('spark', { affinities: ['fire'], cost: { amount: '5', resource: 'mana' } }), skill('blaze', { prerequisites: { skills: ['spark'] } }), skill('frost', { affinities: ['ice'] }), skill('nova', { rank: 'gold' })],
};
const wren = (skills = []) => ({ name: 'Wren', rank: 'iron', traits: [], handicaps: [], skills });
const at = { stats: {}, chapters: 4 }, labels = { known: 'Known', planned: 'Planned', lost: 'Lost' };

test('a tried skill opens others, costs something, and the sheet stays as it was', () => {
  const sheet = wren(), copy = JSON.stringify(sheet), after = tried(sheet, { skills: { spark: true } });
  expect(difference(sheet, after, lib, at)).toEqual({ known: [0, 1], open: [2, 1], opens: ['blaze'], shuts: ['frost'], breaks: [], costs: [{ id: 'spark', text: '5 mana' }], clashes: [] });
  expect(JSON.stringify(sheet)).toBe(copy);
});

test('without a skill, what stands on it loses its footing; two opposed elements are said', () => {
  const sheet = wren([{ skill: 'spark', status: 'known', note: 'from the lamp' }, { skill: 'blaze', status: 'known', fromChapter: 3 }]);
  expect(difference(sheet, tried(sheet, { skills: { spark: false } }), lib, at).breaks).toEqual(['blaze']);
  const both = difference(sheet, tried(sheet, { skills: { frost: true } }), lib, at);
  expect(both.clashes).toHaveLength(1); expect(both.known).toEqual([2, 3]);
  expect(difference(sheet, tried(sheet, { skills: {}, rank: 'gold' }), lib, at).opens).toEqual(['nova']);
  // a skill that only comes in a later chapter is not known yet
  expect(difference(wren([{ skill: 'spark', status: 'known', fromChapter: 9 }]), wren(), lib, at).known).toEqual([0, 0]);
});

test('as changes: learned is planned for the next chapter, taken out is lost with its note, and a tick counts', () => {
  const sheet = wren([{ skill: 'spark', status: 'known', note: 'from the lamp' }]), list = asChanges(sheet, { skills: { spark: false, blaze: true }, rank: 'gold' }, lib, labels, 4);
  expect(list.map(c => [c.title, c.now, c.next])).toEqual([['Rank now', 'Iron', 'Gold'], ['Spark', 'Known', 'Lost'], ['Blaze', '', 'Planned for chapter 5']]);
  expect(list.slice(1).reduce((s, c) => c.apply(s), sheet)).toEqual({ ...sheet, skills: [{ skill: 'spark', status: 'lost', note: 'from the lamp' }, { skill: 'blaze', status: 'planned', fromChapter: 5, untilChapter: undefined }] });
  expect(sheet.skills).toHaveLength(1);
});

test('skills named in the chapters: whole names, not a common word that only begins a sentence', () => {
  const n = require('../electron/core/novel.cjs').createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-use-')));
  n.write('Chapters/01 One.md', '# Dash\n\nDash across! He used Dash. “Dash,” she said.\n\n[Dash] flared. Lamplight Step held; Lamplight Stepping did not.\n');
  n.write('Chapters/02 Two.md', '# Two\n\nThe dash was short. Her lamplight step failed, and no sword intentions helped.\n');
  const use = require('../electron/core/skillUse.cjs').skillUse(n, [{ id: 'dash', name: 'Dash' }, { id: 'own-step', name: 'lamplight step' }, { id: 'gone', name: 'Sword Intent' }]);
  expect(use).toEqual({ dash: { times: 2, last: 1, chapters: 1 }, 'own-step': { times: 2, last: 2, chapters: 2 } });
  expect([inText(use.gone, 2), inText({ last: 3 }, 13), inText({ last: 4 }, 13)]).toEqual([{ kind: 'never', text: 'never named' }, { kind: 'quiet', text: 'last in chapter 3' }, { kind: 'fresh', text: 'chapter 4' }]);
});
