// "A job of this kind finished" (src/useJobDone.js): once per job, also a very short one, and never an old one.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { ofNovel, withNovel } from '../src/jobResult.js';
import { justDone, nothingSeen } from '../src/useJobDone.js';

const job = (/** @type {string} */ id, /** @type {string} */ status, /** @type {any} */ o) => ({ id, status, kind: 'map', started: 200, ...o });
/** A page that opened at 100. */
const page = (/** @type {string} */ where = 'A') => ({ ...nothingSeen(where), since: 100 });
const told = (/** @type {any} */ seen, /** @type {any} */ j, /** @type {any} */ o) => !!justDone(seen, j, 'map', { where: 'A', ...o });

test('a job that ends is news once, however often it is looked at, and so is the next one', () => {
  const s = page();
  assert.deepEqual([null, job('a', 'running'), job('a', 'done'), job('a', 'done'), job('b', 'running'), job('b', 'error'), job('b', 'error'), job('c', 'running'), job('c', 'cancelled')].map(j => told(s, j)),
    [false, false, true, false, false, true, false, false, true]);
});

test('a job the page never saw running is news when it began after the page opened, else it is an old one', () => {
  assert.equal(told(page(), job('a', 'done')), true);
  assert.equal(told(page(), job('a', 'done', { started: 50 })), false);
  const s = page();
  told(s, job('a', 'done'));
  assert.equal(told(s, job('b', 'done')), true, 'two short ones in a row');
});

test('a job that was already running when the page opened is news when it ends', () => {
  const s = page();
  told(s, job('a', 'running', { started: 50 }));
  assert.equal(told(s, job('a', 'done', { started: 50 })), true);
});

test('only my own job: also when it was over before its id was known', () => {
  const s = page();
  assert.equal(told(s, job('a', 'done', { started: 50 }), { mine: null }), false);
  assert.equal(told(s, job('a', 'done', { started: 50 }), { mine: 'a' }), true);
  assert.equal(told(s, job('a', 'done', { started: 50 }), { mine: 'a' }), false);
  assert.equal(told(s, job('b', 'running'), { mine: 'a' }), false);
  assert.equal(told(s, job('b', 'done'), { mine: 'a' }), false);
});

test('other kinds are left alone; several kinds can be asked for', () => {
  const s = page();
  assert.equal(told(s, job('a', 'done', { kind: 'plan' })), false);
  assert.equal(justDone(s, job('b', 'done', { kind: 'plan' }), ['map', 'plan'], { where: 'A' })?.id, 'b');
});

test('a job of the novel that was open before is never news', () => {
  const s = page();
  told(s, job('a', 'running'));
  assert.equal(told(s, job('a', 'done'), { where: 'B' }), false);
  assert.equal(told(s, job('a', 'done'), { where: 'B' }), false);
  assert.equal(told(s, job('b', 'done'), { where: 'B' }), true);
});

test('a job keeps the novel it began in', () => {
  const first = withNovel(null, job('a', 'running'), 'A'), last = withNovel(first, job('a', 'done'), 'B');
  assert.deepEqual([first.root, last.root, withNovel(last, job('b', 'running'), 'B').root], ['A', 'A', 'B']);
  assert.deepEqual([ofNovel(last, 'A'), ofNovel(last, 'B'), ofNovel(job('x', 'done'), 'B'), ofNovel(null, 'B')], [true, false, true, true]);
});
