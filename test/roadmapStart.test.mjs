import { test } from 'vitest';
import assert from 'node:assert/strict';
import { startCards } from '../src/roadmapStart.js';

const ids = (c, n) => startCards(c, n).map(x => x.id);

test('the Roadmap opens at the last chapters that have cards', () => {
  const nodes = [{ id: 'a', x: 0 }, { id: 'b', x: 2900 }, { id: 'c', x: 2700 }];
  assert.deepEqual(ids(40, nodes), ['chapter-7', 'chapter-8', 'chapter-9', 'chapter-10', 'b', 'c']);
});

test('a short novel is shown whole, an empty map shows its last chapters', () => {
  assert.deepEqual(ids(2, [{ id: 'a', x: 0 }, { id: 'b' }]), ['chapter-0', 'a', 'b']);
  assert.deepEqual(ids(6, []), ['chapter-2', 'chapter-3', 'chapter-4', 'chapter-5']);
  assert.deepEqual(ids(0, [{ id: 'a' }]), ['a']);
});
