import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Jobs, laneOf } = require('../electron/core/jobs.cjs');

const never = () => new Promise(() => {});
const tick = () => new Promise(r => setTimeout(r, 0));

test('downloads and installs run in their own lane: planning and writing are not blocked by an 8 GB download', async () => {
  const jobs = new Jobs(null);
  const dl = jobs.start('download', never);
  assert.equal(dl.snapshot().lane, 'background');
  const plan = jobs.start('plan', async () => {});   // must not throw "Another task is still running"
  assert.equal(plan.snapshot().lane, 'main');
  assert.equal(jobs.current, plan);
  assert.equal(jobs.background, dl);
  await tick();
  assert.equal(plan.status, 'done');
  assert.equal(dl.status, 'running');
});

test('one job per lane: a second download or a second writing job waits', () => {
  const jobs = new Jobs(null);
  jobs.start('download', never);
  assert.throws(() => jobs.start('setup', never), /Another download or install/);
  jobs.start('write', never);
  assert.throws(() => jobs.start('image', never), /Another task/);
});

test('cancel by id reaches the right job; cancelAll stops both lanes', async () => {
  const jobs = new Jobs(null);
  const wait = (/** @type {any} */ j) => new Promise((_, reject) => j.signal.addEventListener('abort', () => reject(Object.assign(new Error('x'), { cancelled: true }))));
  const dl = jobs.start('download', wait);
  const w = jobs.start('write', wait);
  assert.equal(jobs.cancel(dl.id), true);
  await tick();
  assert.equal(dl.status, 'cancelled');
  assert.equal(w.status, 'running');
  jobs.cancelAll();
  await tick();
  assert.equal(w.status, 'cancelled');
  assert.equal(jobs.cancel('nope'), false);
});

test('only downloads and installs are background work', () => {
  assert.equal(laneOf('download'), 'background');
  assert.equal(laneOf('setup'), 'background');
  assert.equal(laneOf('refs'), 'background');
  assert.equal(laneOf('refs-ratings'), 'background');
  for (const k of ['plan', 'write', 'brainstorm', 'image', 'clip', 'overnight', 'comfy', 'bakeoff']) assert.equal(laneOf(k), 'main');
});
