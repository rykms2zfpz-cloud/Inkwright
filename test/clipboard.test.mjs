// Electron 45 changed clipboard.write: it now takes [ClipboardItem] and returns a promise. The old
// write({ text, html }) form is rejected, and nobody awaited it, so "Copy" said "copied" while the clipboard
// stayed empty. These tests pin the new form and that a failed write reaches the caller.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const { writeClipboard } = require('../electron/core/clip.cjs');

class FakeItem { constructor(items) { this.items = items; } }
const fakeClipboard = (fail) => {
  const calls = [];
  return { calls, write: async data => { calls.push(data); if (fail) throw new TypeError('clipboard.write expects an array of ClipboardItem'); } };
};

test('clipboard: text and HTML go into one ClipboardItem array', async () => {
  const cb = fakeClipboard();
  await writeClipboard(cb, FakeItem, { text: 'Plain — “quoted”', html: '<p>Rich</p>' });
  assert.equal(cb.calls.length, 1);
  assert.ok(Array.isArray(cb.calls[0]));
  assert.deepEqual(cb.calls[0][0].items, { 'text/plain': 'Plain — “quoted”', 'text/html': '<p>Rich</p>' });
});

test('clipboard: text only has no HTML entry', async () => {
  const cb = fakeClipboard();
  await writeClipboard(cb, FakeItem, { text: 'just text' });
  assert.deepEqual(cb.calls[0][0].items, { 'text/plain': 'just text' });
});

test('clipboard: a failed write is reported, never silently "copied"', async () => {
  await assert.rejects(writeClipboard(fakeClipboard(true), FakeItem, { text: 'x' }), /ClipboardItem/);
});
