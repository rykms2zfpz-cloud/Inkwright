// The renderer's error handling depends on error codes (FS_CONFLICT reloads the chapter). Electron's contextBridge
// keeps only the message of an Error thrown in the preload script, so the page builds the Error itself from the
// plain { ok, error, code, cancelled } answer.
import { test, beforeEach } from 'vitest';
import assert from 'node:assert/strict';

let answer;
beforeEach(() => {
  globalThis.window = { inkwright: { invoke: async () => answer, on: () => () => {} } };
});

test('a failed call keeps its error code and cancelled flag', async () => {
  const { call } = await import('../src/api.js');
  answer = { ok: false, error: 'Changed outside Inkwright', code: 'FS_CONFLICT', cancelled: false };
  await assert.rejects(call('novel.save', 'a.md', 'x'), e => e instanceof Error && e.code === 'FS_CONFLICT' && e.message === 'Changed outside Inkwright');
  answer = { ok: false, error: 'Stopped', cancelled: true };
  await assert.rejects(call('job.run'), e => e.cancelled === true);
});

test('a successful call returns its value', async () => {
  const { call } = await import('../src/api.js');
  answer = { ok: true, value: { text: 'hi', hash: 'h' } };
  assert.deepEqual(await call('novel.load', 'a.md'), { text: 'hi', hash: 'h' });
});
