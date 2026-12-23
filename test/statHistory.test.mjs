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
