import { test, expect } from 'vitest';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { taskbarFor, notificationFor } = require('../electron/core/jobDock.cjs');

const job = (o = {}) => ({ id: 'a', kind: 'write', status: 'running', stage: 'Writing scene 2', progress: 0, chapters: [], error: '', result: null, ...o });

test('taskbar: a bar while a job runs, a moving bar when progress is unknown, red on error, gone afterwards', () => {
  expect(taskbarFor(job({ progress: 0.4 }))).toEqual({ progress: 0.4, mode: 'normal' });
  expect(taskbarFor(job())).toEqual({ progress: 2, mode: 'indeterminate' });
  expect(taskbarFor(job({ status: 'error' }))).toEqual({ progress: 1, mode: 'error' });
  expect(taskbarFor(job({ status: 'done' }))).toEqual({ progress: -1, mode: 'none' });
  expect(taskbarFor(job({ status: 'cancelled' }))).toEqual({ progress: -1, mode: 'none' });
  expect(taskbarFor(null)).toEqual({ progress: -1, mode: 'none' });
});

test('a notification once, when a running job ends', () => {
  const running = job();
  expect(notificationFor(null, running)).toBeNull();
  expect(notificationFor(running, job({ progress: 0.5 }))).toBeNull();
  expect(notificationFor(running, job({ status: 'done', result: { title: 'Low Tide', words: 3210 } })))
    .toEqual({ title: 'Chapter written', body: 'Low Tide · 3,210 words. Open Inkwright to review it.' });
  expect(notificationFor(running, job({ status: 'error', error: 'Claude is not signed in.' })))
    .toEqual({ title: 'Writing a chapter stopped with an error', body: 'Claude is not signed in.' });
  expect(notificationFor(running, job({ status: 'cancelled' }))).toBeNull();   // the author stopped it, they know
  expect(notificationFor(job({ status: 'done' }), job({ status: 'done' }))).toBeNull();
});

test('an auto-write run says how many chapters it finished', () => {
  const n = notificationFor(job({ kind: 'loop' }), job({ kind: 'loop', status: 'done', chapters: ['a', 'b', 'c'] }));
  expect(n).toEqual({ title: 'Auto-write finished', body: '3 chapters written. Open Inkwright to review them.' });
});

test('long error messages are cut so the notification stays readable', () => {
  const n = notificationFor(job(), job({ status: 'error', error: 'x'.repeat(500) }));
  expect(n.body.length).toBeLessThanOrEqual(200);
});

test('the dock offers "Open the chapter" only for a chapter, not for a picture or a summary', async () => {
  const { chapterResult, KIND } = await import('../src/jobResult.js');
  expect(chapterResult(job({ status: 'done', result: { file: 'Chapters/03 Low Tide.md', title: 'Low Tide', words: 3210 } }))).toBe(true);
  expect(chapterResult(job({ kind: 'image', status: 'done', result: { file: 'Art/Characters/Mara/x.png', sidecar: {} } }))).toBe(false);
  expect(chapterResult(job({ kind: 'summary', status: 'done', result: { summary: 'x', source: 'local' } }))).toBe(false);
  expect(chapterResult(job({ result: { file: 'Chapters/03.md' } }))).toBe(false);   // still running
  expect(chapterResult(job({ kind: 'revise', status: 'done', result: { file: 'Chapters/03.md', before: 316, after: 319 } }))).toBe(false);
  for (const k of ['image', 'comfy', 'summary']) expect(KIND[k]).toBeTruthy();
});
