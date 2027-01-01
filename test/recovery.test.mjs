// Recovery copies of unsaved text (ADR 064).
import { afterEach, test, expect } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const R = require('../electron/storage/recovery.cjs'), { io, real } = require('../electron/storage/io.cjs');

const REL = 'Chapters/01 Arrival.md';
const setup = () => ({ data: fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-recovery-')), root: path.join(os.tmpdir(), 'A novel') });
const count = data => fs.readdirSync(data, { recursive: true }).filter(f => String(f).endsWith('.json')).length;

afterEach(() => { Object.assign(io, real); });

test('a copy is offered only for its own page and novel, and only when it differs from the file', async () => {
  const { data, root } = setup();
  await R.keep(data, root, REL, 'new words', 'h1');
  expect(R.offer(data, root, 'Chapters/02 Other.md', 'old')).toBe(null);
  expect(R.offer(data, `${root} 2`, REL, 'old')).toBe(null);
  expect(R.offer(data, root, REL, 'old')).toMatchObject({ text: 'new words' });
  expect(R.offer(data, root, REL, 'new words')).toBe(null);
  expect(count(data)).toBe(0);
});

test('a good save clears the live copy, but never an offer the author has not answered', async () => {
  const { data, root } = setup();
  await R.keep(data, root, REL, 'first', 'h1');
  const o = R.offer(data, root, REL, 'file');
  await R.keep(data, root, REL, 'typed later', 'h2');
  R.clear(data, root, REL);
  expect(R.offer(data, root, REL, 'file')).toEqual(o);
  expect(R.take(data, root, REL, o.id)).toMatchObject({ text: 'first', baseHash: 'h1' });
  R.drop(data, root, REL, o.id);
  expect(R.offer(data, root, REL, 'file')).toBe(null);
});

test('two crashes: both texts are offered, the newest first', async () => {
  const { data, root } = setup();
  for (const t of ['one', 'two']) { await R.keep(data, root, REL, t, 'h'); R.offer(data, root, REL, 'file'); await new Promise(r => setTimeout(r, 5)); }
  const second = R.offer(data, root, REL, 'file');
  expect(second.text).toBe('two');
  R.drop(data, root, REL, second.id);
  expect(R.offer(data, root, REL, 'file').text).toBe('one');
});

test('copies follow a renamed page and a renamed novel folder', async () => {
  const { data, root } = setup();
  await R.keep(data, root, REL, 'words', 'h');
  R.movePage(data, root, REL, 'Chapters/01 Landfall.md');
  R.moveNovel(data, root, `${root} new`);
  expect(R.offer(data, `${root} new`, 'Chapters/01 Landfall.md', 'file').text).toBe('words');
});

test('a damaged copy is ignored, and an id from elsewhere is refused', async () => {
  const { data, root } = setup();
  await R.keep(data, root, REL, 'words', 'h');
  const file = path.join(data, String(fs.readdirSync(data, { recursive: true }).find(f => String(f).endsWith('.json'))));
  fs.writeFileSync(file, '{"text": "wor');
  expect(R.offer(data, root, REL, 'file')).toBe(null);
  for (const id of ['../../settings.json', 'x.offer.json']) expect(() => R.take(data, root, REL, id)).toThrow(/does not belong/);
});

// The disk can take its time to say that a file is safe (ADR 175). `slow` lets each test decide when it does.
const slow = () => { /** @type {(() => void)[]} */ const held = []; io.fsync = (fd, cb) => { held.push(() => real.fsync(fd, cb)); }; return held; };
const all = data => fs.readdirSync(data, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => e.name);

test('a copy that is still being written when the page is saved never appears afterwards', async () => {
  const { data, root } = setup(), held = slow();
  const writing = R.keep(data, root, REL, 'typed', 'h');
  R.clear(data, root, REL);
  held[0]();
  await writing;
  expect(all(data)).toEqual([]);
  const next = R.keep(data, root, REL, 'typed after the save', 'h2');
  held[1]();
  await next;
  expect(R.offer(data, root, REL, 'file')).toMatchObject({ text: 'typed after the save' });
});

test('an older copy that is ready later does not replace the newer one, and a slow disk does not keep all of them away', async () => {
  const { data, root } = setup(), held = slow();
  const a = R.keep(data, root, REL, 'one', 'h'), b = R.keep(data, root, REL, 'one two', 'h'), c = R.keep(data, root, REL, 'one two three', 'h');
  held[0](); await a;
  const live = path.join(data, String(fs.readdirSync(data, { recursive: true }).find(f => String(f).endsWith('.json'))));
  expect(JSON.parse(fs.readFileSync(live, 'utf8')).text).toBe('one');   // newer ones are on their way, but this one counts until then
  held[2](); await c;
  held[1](); await b;
  expect(JSON.parse(fs.readFileSync(live, 'utf8')).text).toBe('one two three');
  expect(all(data)).toHaveLength(1);
});

test('a full disk or a locked file leaves the last good copy and nothing else', async () => {
  const { data, root } = setup();
  await R.keep(data, root, REL, 'good', 'h');
  io.fsync = (_fd, cb) => cb(Object.assign(new Error('full'), { code: 'ENOSPC' }));
  await expect(R.keep(data, root, REL, 'lost', 'h')).rejects.toThrow('full');
  io.fsync = real.fsync;
  let tries = 0;
  io.renameSync = (a, b) => { if (++tries < 3) throw Object.assign(new Error('locked'), { code: 'EPERM' }); real.renameSync(a, b); };
  await R.keep(data, root, REL, 'after the lock', 'h');
  expect(tries).toBe(3);
  expect(all(data)).toHaveLength(1);
  expect(R.offer(data, root, REL, 'file')).toMatchObject({ text: 'after the lock' });
});
