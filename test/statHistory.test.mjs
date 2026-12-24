// Stat history: values per chapter from the ledger's current numbers and the changes each chapter made.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const h = require('../electron/core/statHistory.cjs');

const ledger = {
  current: { Mara: { Level: 5, Gold: 40, Rank: 'Iron' }, 'Mara Vale': { Level: 9 }, Nobody: {} },
  perChapter: [
    { chapter: 'Ch 1', changes: 'Mara Level +1; Mara Rank → Copper' },
    { chapter: 'Ch 2', changes: 'none' },
    { chapter: 'Ch 3', changes: 'Mara Level +2; Mara Gold → 55; Mara Vale Level +4' },
    { chapter: 'Ch 5', changes: 'Mara Gold -15; Mara Rank → Iron' },
  ],
};
const rowsOf = (p, stat) => p.rows.map(r => r.values[stat]);

test('numbers are walked back from today and forward from what the story set', () => {
  const [mara, vale] = h.history(ledger);
  assert.deepEqual(mara.rows.map(r => r.chapter), [0, 1, 2, 3, 5]);
  assert.deepEqual(rowsOf(mara, 'Level'), [2, 3, 3, 5, 5]);
  assert.deepEqual(rowsOf(mara, 'Gold'), [undefined, undefined, undefined, 55, 40], 'unknown before the story said it');
  assert.deepEqual(rowsOf(mara, 'Rank'), [undefined, 'Copper', 'Copper', 'Copper', 'Iron']);
  assert.deepEqual(mara.rows[3].changed, ['Level', 'Gold']);
  assert.deepEqual(rowsOf(vale, 'Level'), [5, 5, 5, 9, 9], 'the longer name wins');
  assert.equal(h.history(ledger).length, 2, 'someone without numbers is left out');
});

test('an empty or damaged ledger gives an empty history, and a change by hand shows as today', () => {
  for (const l of [null, {}, { current: {} }, { current: { A: null }, perChapter: [{}, { chapter: 'x', changes: 'A B +1' }] }]) assert.deepEqual(h.history(l), []);
  const p = h.history({ current: { A: { Level: 7 } }, perChapter: [] })[0];
  assert.deepEqual(p.rows, [{ chapter: 0, values: { Level: 7 }, changed: [] }]);
});

test('the same stat written differently is one column, numbers may have thousands commas', () => {
  const p = h.history({ current: { A: { XP: '12,500' } }, perChapter: [{ chapter: 'Ch 1', changes: 'A xp +500' }] })[0];
  assert.deepEqual(p.stats, ['XP']);
  assert.deepEqual(rowsOf(p, 'XP'), [12000, 12500]);
});

test('the table quotes what needs it and never carries a formula into a spreadsheet', () => {
  const p = h.history({ current: { A: { 'HP, max': -5, Title: '=HYPERLINK("x")' } }, perChapter: [] })[0];
  const [head, row] = h.csv(p).replace('﻿', '').split('\r\n');
  assert.equal(head, 'Chapter,"HP, max",Title');
  assert.equal(row, `Start,-5,"'=HYPERLINK(""x"")"`);
});

test('the status window of a chapter has only the numbers known by then', () => {
  const mara = h.history(ledger)[0];
  assert.equal(h.statusWindow(mara, 1), '```stat-status\nName: Mara\nLevel: 3\nRank: Copper\n```');
  assert.match(h.statusWindow(mara, 4), /Gold: 55/, 'a chapter in between shows the last state');
});

test('a thousand chapters are quick', () => {
  const big = { current: { A: { Level: 1000, Gold: 1 } }, perChapter: Array.from({ length: 1000 }, (_, i) => ({ chapter: `Ch ${i + 1}`, changes: 'A Level +1; A Gold +2' })) };
  const best = Math.min(...[1, 2, 3].map(() => { const s = performance.now(); h.history(big); return performance.now() - s; }));
  assert.ok(best < 100, `${best} ms`);
});

// S6 (ADR 136): a "what if" is worked out next to the real numbers and never kept
const what = (...list) => h.history(ledger, list)[0];
const add = (chapter, stat, value, who = 'Mara') => ({ who, chapter, stat, how: 'add', value }), set = (...a) => ({ ...add(...a), how: 'set' });

test('what if: a change counts from its chapter on, and the ledger stays as it is', () => {
  const before = JSON.stringify(ledger);
  assert.deepEqual(rowsOf(what(add(1, 'level', 10)), 'Level'), [2, 13, 13, 15, 15]);
  assert.deepEqual(rowsOf(what(add(0, 'Level', '-1')), 'Level'), [1, 2, 2, 4, 4]);
  assert.deepEqual(rowsOf(what(add(1, 'Level', 1), add(3, 'Level', 1)), 'Level'), [2, 4, 4, 7, 7]);
  assert.deepEqual(h.history(ledger, [add(1, 'Level', 10)])[1], h.history(ledger)[1], 'only this person');
  assert.equal(JSON.stringify(ledger), before);
  assert.deepEqual(h.history(ledger, []), h.history(ledger));
});

test('what if: a value the story sets later wins again; words and new numbers work too', () => {
  assert.deepEqual(rowsOf(what(set(1, 'Gold', '1,000')), 'Gold'), [undefined, 1000, 1000, 55, 40]);
  assert.deepEqual(rowsOf(what(set(3, 'Gold', 500)), 'Gold'), [undefined, undefined, undefined, 500, 485], 'after what the chapter itself says');
  assert.deepEqual(rowsOf(what(set(2, 'Rank', 'Gold')), 'Rank'), [undefined, 'Copper', 'Gold', 'Gold', 'Iron']);
  assert.deepEqual(rowsOf(what(set(2, 'Mana', 30)), 'Mana'), [undefined, undefined, 30, 30, 30]);
  assert.deepEqual(rowsOf(what(add(2, 'Gold', 5)), 'Gold'), rowsOf(what(), 'Gold'), 'adding to a number nobody knows yet says nothing');
});

test('what if: what makes no sense is refused in plain words', () => {
  const bad = (x, rx) => assert.throws(() => h.history(ledger, [x]), rx);
  bad(add(1, 'Level', 'much'), /number/); bad(set(1, 'Level', ' '), /value/); bad(add(1, ' ', 1), /which number/i); bad(add(1, 'Level', 1, 'Zed'), /Zed/); bad({ ...add(1, 'Level', 1), chapter: 'x' }, /chapter/);
});

test('step through: before and after of one chapter, and what a "what if" makes of it', async () => {
  const { stepOf } = await import('../src/chapterNumbers.js');
  const real = h.history(ledger), alt = h.history(ledger, [add(1, 'Level', 10)]);
  assert.deepEqual(stepOf(real, null, 3), [
    { name: 'Mara', rows: [{ stat: 'Level', before: 3, after: 5, diff: 2, changed: true }, { stat: 'Gold', before: undefined, after: 55, diff: null, changed: true }] },
    { name: 'Mara Vale', rows: [{ stat: 'Level', before: 5, after: 9, diff: 4, changed: true }] }]);
  assert.deepEqual(stepOf(real, null, 2), [], 'nothing happens in chapter 2');
  assert.deepEqual(stepOf(real, alt, 2), [{ name: 'Mara', rows: [{ stat: 'Level', before: 3, after: 3, diff: 0, changed: false, what: 13 }] }], 'but the what-if still shows');
  assert.deepEqual(stepOf(real, null, 2, true).map(p => [p.name, p.rows.length]), [['Mara', 2], ['Mara Vale', 1]], 'everyone, with every number known by then');
  assert.deepEqual(stepOf(real, null, 0).map(p => p.rows.map(r => [r.stat, r.after])), [[['Level', 2]], [['Level', 5]]], 'the start shows what is known');
});
