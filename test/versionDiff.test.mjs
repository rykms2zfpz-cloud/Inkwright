// Story memory part 2 (ADR 040): compare two versions of a chapter side by side in History. Rows line up the older
// version (left) with the newer one (right); a changed paragraph shows its removed words on the left and its added
// words on the right; long unchanged stretches fold.
import { test } from 'vitest';
import { createRequire } from 'node:module';
import { sideBySide, foldRows } from '../src/diff.js';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');

test('same, changed, removed and added paragraphs become aligned rows', () => {
  const rows = sideBySide('One.\nTobin walked to the harbour.\nGone.\nThree.', 'One.\nTomas walked to the harbour.\nThree.\nFour.');
  assert.deepEqual(rows.map(r => r.kind), ['same', 'changed', 'removed', 'same', 'added']);
  const ch = rows[1];
  assert.deepEqual(ch.left.map(p => p.op), ['-', '=']);
  assert.equal(ch.left.map(p => p.t).join(''), 'Tobin walked to the harbour.');
  assert.equal(ch.right.map(p => p.t).join(''), 'Tomas walked to the harbour.');
  assert.ok(!ch.left.some(p => p.op === '+') && !ch.right.some(p => p.op === '-'), 'each side shows only its own words');
  assert.deepEqual(rows[2].right, [], 'a removed paragraph leaves the right side empty');
  assert.deepEqual(rows[4].left, []);
  assert.equal(rows[4].right[0].op, '+');
});

test('empty lines do not make rows', () => {
  const rows = sideBySide('A.\n\nB.', 'A.\n\nB changed.');
  assert.deepEqual(rows.map(r => r.kind), ['same', 'changed']);
});

test('unchanged rows fold, keeping one row of context around each change', () => {
  const before = Array.from({ length: 12 }, (_, i) => `Para ${i}.`).join('\n');
  const after = before.replace('Para 6.', 'Para six.');
  const shown = foldRows(sideBySide(before, after));
  assert.deepEqual(shown.map(r => r.kind === 'fold' ? `…${r.count}` : r.kind), ['…5', 'same', 'changed', 'same', '…4']);
});

test('identical versions fold into one row and say so', () => {
  const shown = foldRows(sideBySide('A.\nB.', 'A.\nB.'));
  assert.deepEqual(shown, [{ kind: 'fold', count: 2, left: [], right: [] }]);
});
