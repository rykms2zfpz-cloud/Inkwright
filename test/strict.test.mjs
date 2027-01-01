// The strict check lets the open files only get better (ADR 181).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { compare, count, join } from '../scripts/strict.mjs';

test('reports are counted per file, whichever way the slashes lean', () => {
  const text = "electron\\a.cjs(1,2): error TS7006: x\n  more about it\nelectron/a.cjs(3,4): error TS2532: y\nelectron/b.cjs(5,6): error TS1: z\n";
  assert.deepEqual(count(text), { 'electron/a.cjs': 2, 'electron/b.cjs': 1 });
  assert.deepEqual(count(''), {});
});

test('a map generator is judged by its own check, every other file by the strict one', () => {
  const strict = 'electron/a.cjs(1,1): error TS1: x\nelectron\\world\\planet.cjs(2,2): error TS2532: y\n', grids = 'electron/world/planet.cjs(3,3): error TS7006: z\nelectron/a.cjs(1,1): error TS1: x\n';
  assert.deepEqual(count(join(strict, grids, ['electron/world/planet.cjs'])), { 'electron/a.cjs': 1, 'electron/world/planet.cjs': 1 });
});

test('a file may not get worse, a new file has to be clean, and a better number is noticed', () => {
  const open = { 'a.cjs': 2, 'b.cjs': 5 };
  assert.deepEqual(compare({ 'a.cjs': 2, 'b.cjs': 5 }, open), { worse: [], better: [] });
  assert.deepEqual(compare({ 'a.cjs': 3, 'b.cjs': 4, 'new.cjs': 1 }, open), { worse: ['a.cjs', 'new.cjs'], better: ['b.cjs'] });
  assert.deepEqual(compare({ 'b.cjs': 5 }, open), { worse: [], better: ['a.cjs'] });
});
