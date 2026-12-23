// Levels and loot (ADR 115): the curve, the writer's line, the check after a chapter, and the odds.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const L = require('../electron/core/levels.cjs');

const steady = { kind: 'steady', first: 100, by: 50, cap: 10, resets: true, nice: false };

test('the three curves cost what they say, and round numbers keep two digits', () => {
  assert.deepEqual([1, 2, 3].map(n => L.need(L.clean(steady), n)), [100, 150, 200]);
  assert.deepEqual([1, 2, 10].map(n => L.need(L.clean({ kind: 'power', first: 100, by: 2, nice: false }), n)), [100, 400, 10000]);
  assert.deepEqual([1, 2, 3].map(n => L.need(L.clean({ kind: 'growth', first: 100, by: 10, nice: false }), n)), [100, 110, 121]);
  assert.equal(L.need(L.clean({ kind: 'power', first: 100, by: 1.6 }), 10), 4000);   // 3,981 exactly
});

test('every way of typing nonsense still gives a curve that rises', () => {
  for (const raw of [null, {}, { first: -5, by: 'x', cap: 1e9 }, { kind: 'growth', by: 9999, cap: 1000 }, { cap: 0, first: '' }]) {
    const { rows } = L.table(raw);
    assert.ok(rows.length >= 2 && rows.length <= 1000);
    for (let i = 1; i < rows.length; i++) assert.ok(rows[i].total > rows[i - 1].total, JSON.stringify(raw));
  }
});

test('the table adds up, and says the chapter and the fights when the author gave a pace', () => {
  const { rows, hugeAt } = L.table({ ...steady, perChapter: 60, fight: 30 });
  assert.deepEqual(rows.slice(0, 3), [{ level: 1, next: 100, total: 0, chapter: 1, fights: 4 }, { level: 2, next: 150, total: 100, chapter: 3, fights: 5 }, { level: 3, next: 200, total: 250, chapter: 6, fights: 7 }]);
  assert.equal(rows.at(-1).next, null, 'the cap');
  assert.equal(hugeAt, null);
  assert.ok(L.table({ kind: 'growth', first: 100, by: 50, cap: 100 }).hugeAt < 45, 'numbers nobody can picture');
});

test('experience and level are each other’s inverse at every step', () => {
  for (const kind of ['steady', 'power', 'growth']) {
    const l = L.clean({ kind, cap: 60 });
    for (let n = 1; n <= 60; n++) { assert.equal(L.levelFor(l, L.totalFor(l, n)), n); if (n > 1) assert.equal(L.levelFor(l, L.totalFor(l, n) - 1), n - 1); }
  }
});

test('the writer gets one line per character with a level, and nothing without a curve', () => {
  const ledger = { current: { Mara: { Level: 3, XP: 20 }, Tom: { Gold: 5 }, Old: { lvl: '10' } } };
  assert.equal(L.hint(null, ledger), '');
  assert.equal(L.hint({}, ledger), '');
  const s = L.hint({ leveling: steady }, ledger);
  assert.match(s, /Mara: level 3 → 4 takes 200 XP \(counted from 0/);
  assert.match(s, /Old is at the highest level/);
  assert.doesNotMatch(s, /Tom/);
  assert.match(L.hint({ leveling: { ...steady, resets: false } }, ledger), /Mara: level 3 → 4 comes at 450 XP in all/);
});

test('a missed level-up and a level too high are found, a fitting one is left alone', () => {
  assert.match(L.mismatch(steady, { Level: 3, XP: 260 }, 'Mara'), /260 XP at level 3, but 200 make level 4/);
  assert.equal(L.mismatch(steady, { Level: 3, XP: 199 }, 'Mara'), '');
  assert.equal(L.mismatch(steady, { Level: 3 }, 'Mara'), '');
  assert.equal(L.mismatch(steady, { Level: 10, XP: 99999 }, 'Mara'), '', 'the cap collects on');
  const all = { ...steady, resets: false };
  assert.match(L.mismatch(all, { Level: 5, Experience: '260' }, 'Mara'), /level 5 with 260 XP in all, but by your curve that is level 3/);
  assert.equal(L.mismatch(all, { Level: 3, XP: '1,000' }, 'Mara').includes('level 6'), true);
  assert.match(L.windowMismatch(steady, [{ label: 'Level', value: '3' }, { label: 'XP', value: '40 / 500' }]), /XP: 40 \/ 500 at level 3; by your curve it is 200/);
  assert.equal(L.windowMismatch(steady, [{ label: 'Level', value: '3' }, { label: 'XP', value: '40 / 200' }]), '');
  assert.equal(L.windowMismatch(steady, [{ label: 'XP', value: '40 / 200' }]), '');
});

test('loot odds', () => {
  const t = [{ name: 'Coin', weight: 90 }, { name: 'Ring', weight: 10 }, { name: 'Never', weight: 0 }];
  const [coin, ring, never] = L.odds(t, 10);
  assert.equal(ring.chance, 0.1);
  assert.deepEqual([ring.half, ring.most], [7, 22]);
  assert.ok(Math.abs(ring.within - 0.6513) < 0.001);
  assert.equal(coin.half, 1);
  assert.deepEqual([never.chance, never.half, never.within], [0, null, 0]);
  assert.deepEqual(L.odds([{ name: 'Sure', weight: 1 }])[0], { chance: 1, half: 1, most: 1, within: 1 });
  assert.deepEqual(L.odds([{ name: 'x', weight: 0 }])[0].chance, 0);
  let i = 0; const seq = [0.0, 0.89, 0.95, 0.999999];
  assert.deepEqual(L.roll(t, 4, () => seq[i++]), [{ name: 'Coin', count: 2 }, { name: 'Ring', count: 2 }]);
  assert.deepEqual(L.roll([], 5), []);
});

test('the check after a chapter speaks only about a character whose numbers changed, and about the window', () => {
  const c = require('../electron/core/continuity.cjs');
  const s = { ...c.fromLedger({ current: { Mara: { Level: 3, XP: 150 }, Tom: { Level: 1, XP: 900 } } }) };
  const mara = Object.values(s.entities).find(e => e.name === 'Mara');
  c.propose(s, 4, [{ who: 'Mara', field: 'XP', change: 100, evidenceQuote: 'a hundred' }], 'a hundred');
  const text = '```stat-status\nName: Mara\nLevel: 3\nXP: 250 / 300\n```';
  const found = c.validate(s, { chapter: 4, text, leveling: steady }).filter(i => i.kind === 'level');
  assert.deepEqual(found.map(i => i.entityId || 'window'), ['window', mara.id]);
  assert.match(found[1].message, /Mara has 250 XP at level 3, but 200 make level 4/);
  assert.equal(c.validate(s, { chapter: 4, text }).filter(i => i.kind === 'level').length, 0, 'no curve, no check');
});

test('the curve is saved with the power system, reaches the writer’s ledger, and survives a new start from templates', () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const n = require('../electron/core/novel.cjs').createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-levels-')));
  const P = require('../electron/builders/powers.cjs'), lib = require('../electron/builders/templates.cjs').loadAll();
  const id = [...lib.powerSystems.keys()][0], sys = P.start(n, { ids: [id] }, lib);
  P.save(n, { ...sys, leveling: steady, loot: [{ id: 'chest', name: 'Chest', entries: [{ name: 'Coin', weight: 3 }] }] });
  const text = require('../electron/core/pipeline.cjs').ledgerText({ current: { Mara: { Level: 3 } } }, n);
  assert.match(text, /level 3 → 4 takes 200 XP/);
  const again = P.start(n, { ids: [id], replace: true }, lib);
  assert.deepEqual([again.leveling.first, again.loot[0].name], [100, 'Chest']);
  assert.throws(() => P.save(n, { ...again, leveling: { kind: 'magic', first: 1, by: 1, cap: 5 } }), /can't be saved/);
});
