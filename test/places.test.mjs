// An open form finds its entry again when the list changes under it (places.js).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { placeOf } from '../src/places.js';

const A = { t: 'A' }, B = { t: 'B' }, C = { t: 'C' };

test('the entry of an open form: moved, twice in the list, gone, or new', () => {
  assert.equal(placeOf([A, B, C], { ...B }, 1), 1);
  assert.equal(placeOf([B, C], { ...B }, 1), 0, 'one before it was removed');
  assert.equal(placeOf([C, B, A], { ...B }, 0), 1, 'another order');
  assert.equal(placeOf([B, B], { ...B }, 1), 1, 'two alike: the one it was');
  assert.equal(placeOf([A, C], { ...B }, 1), 2, 'gone: it is saved as a new one, never over another');
  assert.equal(placeOf([A], null, 1), 1, 'a new one goes to the end');
});
