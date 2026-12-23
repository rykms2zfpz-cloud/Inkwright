// Recent novels in the taskbar menu (ADR 090).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import path from 'path';
import { createRequire } from 'module';
const j = createRequire(import.meta.url)('../electron/core/jumpList.cjs');
const a = path.resolve('novels/The Keeper'), b = path.resolve('novels/Low Tide');

test('entries lead back to their novel; missing, hidden and too many are left out', () => {
  const [cat] = j.categories({ recent: [a, b, path.resolve('gone')], hidden: [], exe: 'I.exe', exists: d => !d.endsWith('gone') });
  assert.deepEqual(cat.items.map(i => i.title), ['The Keeper', 'Low Tide']);
  assert.equal(j.argOf([cat.items[0].args]), a);
  assert.deepEqual(j.categories({ recent: [a, b], hidden: [a.toUpperCase()], exe: 'I.exe', exists: () => true })[0].items.length, 1);
  assert.equal(j.categories({ recent: Array.from({ length: 20 }, (_, i) => path.resolve('n' + i)), exe: 'I.exe', exists: () => true })[0].items.length, j.MOST);
  assert.deepEqual(j.categories({ recent: [], exe: 'I.exe', exists: () => true }), []);
  assert.deepEqual(j.removedFrom([cat.items[1], {}]), [b]);
});

test('only a novel Inkwright knows is opened', () => {
  assert.equal(j.known(j.argOf(['I.exe', '--novel=' + b]), [a, b]), b);
  assert.equal(j.known(path.resolve('elsewhere'), [a, b]), '');
  assert.equal(j.known(j.argOf(['I.exe', '.']), [a, b]), '');
});
