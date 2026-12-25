// Back and Forward through the pages (ADR 152).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { stepOf, visits } from '../src/visits.js';

test('back and forward; a new page ends the way forward; what was open comes along', () => {
  const v = visits('home');
  assert.deepEqual([v.back, v.on], [false, false]);
  v.go('write'); v.keep({ spot: { rel: 'a.md' } }); v.go('write'); v.go('cast'); v.go('graph');
  assert.equal(v.step(-1)?.page, 'cast');
  assert.deepEqual(v.step(-1), { page: 'write', spot: { rel: 'a.md' } });
  assert.deepEqual([v.back, v.on], [true, true]);
  assert.equal(v.step(1)?.page, 'cast');
  v.go('world');
  assert.equal(v.on, false); assert.equal(v.step(1), null); assert.equal(v.now.page, 'world');
  v.go('world', true); assert.equal(v.step(-1)?.page, 'world', 'another thing on the same page is a step');
  v.reset('home'); assert.deepEqual([v.back, v.on, v.now.page], [false, false, 'home']);
});

test('the list has an end', () => {
  const v = visits('home');
  for (let i = 0; i < 200; i++) v.go(i % 2 ? 'cast' : 'write');
  let n = 0; while (v.step(-1)) n++;
  assert.equal(n, 59);
});

test('the keys and the side buttons of the mouse', () => {
  const key = (/** @type {any} */ o) => stepOf({ type: 'keydown', key: 'ArrowLeft', altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, ...o });
  assert.deepEqual([key({}), key({ key: 'ArrowRight' }), key({ altKey: false }), key({ ctrlKey: true }), key({ key: 'a' })], [-1, 1, 0, 0, 0]);
  assert.deepEqual([3, 4, 0, 2].map(button => stepOf({ type: 'mouseup', button })), [-1, 1, 0, 0]);
});
