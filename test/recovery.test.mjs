// Recovery copies of unsaved text (ADR 064).
import { test, expect } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
const R = createRequire(import.meta.url)('../electron/storage/recovery.cjs');

const REL = 'Chapters/01 Arrival.md';
const setup = () => ({ data: fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-recovery-')), root: path.join(os.tmpdir(), 'A novel') });
const count = data => fs.readdirSync(data, { recursive: true }).filter(f => String(f).endsWith('.json')).length;

test('a copy is offered only for its own page and novel, and only when it differs from the file', () => {
  const { data, root } = setup();
  R.keep(data, root, REL, 'new words', 'h1');
  expect(R.offer(data, root, 'Chapters/02 Other.md', 'old')).toBe(null);
  expect(R.offer(data, `${root} 2`, REL, 'old')).toBe(null);
  expect(R.offer(data, root, REL, 'old')).toMatchObject({ text: 'new words' });
  expect(R.offer(data, root, REL, 'new words')).toBe(null);
  expect(count(data)).toBe(0);
});

test('a good save clears the live copy, but never an offer the author has not answered', () => {
  const { data, root } = setup();
  R.keep(data, root, REL, 'first', 'h1');
  const o = R.offer(data, root, REL, 'file');
  R.keep(data, root, REL, 'typed later', 'h2');
  R.clear(data, root, REL);
  expect(R.offer(data, root, REL, 'file')).toEqual(o);
  expect(R.take(data, root, REL, o.id)).toMatchObject({ text: 'first', baseHash: 'h1' });
  R.drop(data, root, REL, o.id);
  expect(R.offer(data, root, REL, 'file')).toBe(null);
});

test('two crashes: both texts are offered, the newest first', async () => {
  const { data, root } = setup();
  for (const t of ['one', 'two']) { R.keep(data, root, REL, t, 'h'); R.offer(data, root, REL, 'file'); await new Promise(r => setTimeout(r, 5)); }
  const second = R.offer(data, root, REL, 'file');
  expect(second.text).toBe('two');
  R.drop(data, root, REL, second.id);
  expect(R.offer(data, root, REL, 'file').text).toBe('one');
});

test('copies follow a renamed page and a renamed novel folder', () => {
  const { data, root } = setup();
  R.keep(data, root, REL, 'words', 'h');
  R.movePage(data, root, REL, 'Chapters/01 Landfall.md');
  R.moveNovel(data, root, `${root} new`);
  expect(R.offer(data, `${root} new`, 'Chapters/01 Landfall.md', 'file').text).toBe('words');
});

test('a damaged copy is ignored, and an id from elsewhere is refused', () => {
  const { data, root } = setup();
  R.keep(data, root, REL, 'words', 'h');
  const file = path.join(data, String(fs.readdirSync(data, { recursive: true }).find(f => String(f).endsWith('.json'))));
  fs.writeFileSync(file, '{"text": "wor');
  expect(R.offer(data, root, REL, 'file')).toBe(null);
  for (const id of ['../../settings.json', 'x.offer.json']) expect(() => R.take(data, root, REL, id)).toThrow(/does not belong/);
});
