// Accepting a draft while another task runs: the chapter lands, and its private summary is made afterwards.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Jobs } = require('../electron/core/jobs.cjs');
const { laterSummaries } = require('../electron/core/laterSummaries.cjs');

const wait = (ms = 25) => new Promise(r => setTimeout(r, ms));
/** The same wiring as main.cjs, with a summary that only notes its chapter. */
function setup() {
  const novelA = { root: 'A', exists: () => true }, novelB = { root: 'B', exists: () => true };
  const s = { open: novelA, made: [], novelA, novelB };
  const jobs = new Jobs(snap => { if (snap.lane === 'main' && snap.status !== 'running') later.ended(); });
  const start = (n, rel) => jobs.start('summary', async () => { s.made.push(`${n.root}/${rel}`); });
  const later = laterSummaries({ jobs, open: () => s.open, start, pause: 5 });
  /** a main task that ends when told to */
  const task = kind => { let end; jobs.start(kind, () => new Promise(r => { end = r; })); return () => end(); };
  return { ...s, state: s, jobs, later, task };
}

test('with nothing else running the summary starts at once', async () => {
  const { later, jobs, state, novelA } = setup();
  assert.equal(later.add(novelA, 'one.md'), jobs.current.id);
  await wait();
  assert.deepEqual(state.made, ['A/one.md']);
});

test('while another task runs it waits, then every waiting chapter gets its turn, each once', async () => {
  const { later, state, novelA, task } = setup();
  const end = task('overnight');
  assert.equal(later.add(novelA, 'one.md'), null);
  later.add(novelA, 'two.md'); later.add(novelA, 'one.md');
  await wait();
  assert.deepEqual(state.made, [], 'never next to an overnight run');
  end();
  await wait(80);
  assert.deepEqual(state.made, ['A/two.md', 'A/one.md']);
  assert.equal(later.count(), 0);
});

test('a task that starts right after the first one goes first', async () => {
  const { later, state, novelA, task } = setup();
  const end = task('write');
  later.add(novelA, 'one.md');
  end(); await new Promise(r => setTimeout(r, 0));
  const endSecond = task('overnight');
  await wait();
  assert.deepEqual(state.made, []);
  endSecond();
  await wait();
  assert.deepEqual(state.made, ['A/one.md']);
});

test('a novel that is no longer open is left alone; its chapters wait until it is open again', async () => {
  const { later, state, novelA, novelB, task } = setup();
  let end = task('write');
  later.add(novelA, 'one.md');
  state.open = novelB; end();
  await wait();
  assert.deepEqual(state.made, []);
  state.open = null; end = task('write'); end();
  await wait();
  assert.deepEqual(state.made, []);
  state.open = novelA; end = task('write'); end();
  await wait();
  assert.deepEqual(state.made, ['A/one.md']);
});

test('a chapter that was deleted meanwhile is skipped', async () => {
  const { later, state, task } = setup();
  const novel = { root: 'A', exists: rel => rel !== 'gone.md' };
  state.open = novel;
  const end = task('write');
  later.add(novel, 'gone.md'); later.add(novel, 'here.md');
  end();
  await wait();
  assert.deepEqual(state.made, ['A/here.md']);
});
