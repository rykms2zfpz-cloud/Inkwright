// Saving a chapter while the rest of the app goes on (ADR 176). What is saved must be the same as with a plain `write`, whatever the
// disk, another program or the clock does in between.
import { afterEach, test, expect } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { Novel } = require('../electron/core/novel.cjs'), { sha } = require('../electron/storage/atomic.cjs');
const { io, real } = require('../electron/storage/io.cjs'), P = require('../electron/core/provenance.cjs'), R = require('../electron/storage/recovery.cjs');

const REL = 'Chapters/01 Arrival.md', OLD = '# Arrival\n\nThe boat came in.\n', NEW = '# Arrival\n\nThe boat came in late, and nobody waited.\n';
const file = n => path.join(n.root, REL);
/** A novel whose chapter was saved before. */
function setup(text = OLD) {
  const n = new Novel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-later-')));
  n.write(REL, '# Arrival\n'); n.newStep(REL); n.write(REL, text); n.newStep(REL);
  return n;
}
const steps = n => new Novel(n.root).versions().filter(v => v.path === REL).map(v => ({ text: n.versionText(v), kind: v.kind }));
const temps = n => fs.readdirSync(n.root, { recursive: true }).filter(f => String(f).includes('inkwright-tmp'));
const later = (n, text, baseHash = sha(OLD)) => n.writeLater(REL, text, 'edit', { baseHash });
const fail = code => Object.assign(new Error(code), { code });
/** Holds every wait for the disk until the test lets go. */
const slow = () => { const held = []; io.fsync = (fd, cb) => { held.push(() => real.fsync(fd, cb)); }; return { go: () => { io.fsync = real.fsync; for (const f of held) f(); } }; };

afterEach(() => { Object.assign(io, real); });

test('it leaves the same files as a plain write', async () => {
  const a = setup(), b = setup();
  P.expect(REL, 'nobody waited', 'm'); a.write(REL, NEW, 'edit', undefined, { baseHash: sha(OLD) });
  P.expect(REL, 'nobody waited', 'm'); await later(b, NEW);
  expect(fs.readFileSync(file(b), 'utf8')).toBe(NEW);
  expect(steps(b)).toEqual(steps(a));
  expect(b.load(P.STORE, null)).toEqual(a.load(P.STORE, null));
  expect(P.spans(b, REL).some(s => s.model === 'm')).toBe(true);
  const names = n => fs.readdirSync(n.root, { recursive: true }).map(String).sort();
  expect(names(b)).toEqual(names(a));
});

test('the main process never waits for the disk in a normal save, and everything is safe at the end', async () => {
  const n = setup(), safe = [];
  let waits = 0;
  io.fsyncSync = fd => { waits++; real.fsyncSync(fd); };
  io.fsync = (fd, cb) => { safe.push(fs.fstatSync(fd).size); real.fsync(fd, cb); };
  await later(n, NEW);
  expect(waits).toBe(0);
  expect(safe).toHaveLength(5);   // the chapter, its text in History, the record of who wrote what with its backup, and the log
  expect(temps(n)).toEqual([]);
});

test('until the disk is ready the chapter is the old one, whole', async () => {
  const n = setup(), disk = slow(), saving = later(n, NEW);
  await new Promise(r => setTimeout(r, 20));
  expect(fs.readFileSync(file(n), 'utf8')).toBe(OLD);
  disk.go(); await saving;
  expect(fs.readFileSync(file(n), 'utf8')).toBe(NEW);
});

test('a change made by another program while the disk works is not overwritten, and both texts are in History', async () => {
  const n = setup(), disk = slow(), saving = later(n, NEW), other = '# Arrival\n\nThe boat never came.\n';
  fs.writeFileSync(file(n), other);
  disk.go();
  await expect(saving).rejects.toMatchObject({ code: 'FS_CONFLICT' });
  expect(fs.readFileSync(file(n), 'utf8')).toBe(other);
  const texts = steps(n).map(s => s.text);
  for (const t of [OLD, NEW, other]) expect(texts).toContain(t);
  expect(temps(n)).toEqual([]);
});

test('a record that changed meanwhile is not put back', async () => {
  const n = setup(), disk = slow(), saving = later(n, NEW);
  n.write('Chapters/02 Storm.md', '# Storm\n\nRain.\n', 'claude');
  disk.go(); await saving;
  expect(Object.keys(n.load(P.STORE, null).chapters).sort()).toEqual([REL, 'Chapters/02 Storm.md']);
});

test('when writing ahead fails, the save is done the plain way', async () => {
  const n = setup();
  let first = true;
  io.fsync = (fd, cb) => { if (first) { first = false; cb(fail('EIO')); } else real.fsync(fd, cb); };
  await later(n, NEW);
  expect(fs.readFileSync(file(n), 'utf8')).toBe(NEW);
  expect(temps(n)).toEqual([]);
});

// Every call to the disk fails once, each in a run of its own: for good (a full disk) or as if the program stopped there.
test.each([['once', false], ['from then on', true]])('a fault at any point, %s, leaves the old or the new chapter, never a mix, and the old text stays in History', async (_name, stops) => {
  const CALLS = ['openSync', 'writeSync', 'fsyncSync', 'fsync', 'closeSync', 'renameSync', 'mkdirSync', 'readFileSync', 'statSync'];
  // The disk does not really have to be waited for here: with about 90 runs that alone took most of the time.
  const quick = () => Object.assign(io, real, { fsyncSync: () => {}, fsync: (_fd, cb) => { setImmediate(cb, null); } });
  const first = setup();
  let runs = 0;
  for (let at = 1; ; at++) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-later-'));
    fs.cpSync(first.root, root, { recursive: true });
    const n = new Novel(root), plain = { ...quick() };
    n.newStep(REL);
    let count = 0, hit = false;
    for (const c of CALLS) io[c] = (...a) => {
      if (++count === at || (stops && count > at)) { hit = true; if (c === 'fsync') return a[1](fail('ENOSPC')); if (c === 'closeSync') real.closeSync(a[0]); throw fail('ENOSPC'); }
      return plain[c](...a);
    };
    const error = await later(n, NEW).then(() => null, e => e);
    quick();
    if (!hit) break;
    runs++;
    const now = fs.readFileSync(file(n), 'utf8'), where = `call ${at}`;
    expect([OLD, NEW], where).toContain(now);
    if (!error) expect(now, where).toBe(NEW);
    expect(steps(n).map(s => s.text), where).toContain(OLD);
    // trying again, as the editor does, always works
    await later(n, `${NEW}\nMore.\n`, sha(now));
    expect(fs.readFileSync(file(n), 'utf8'), where).toBe(`${NEW}\nMore.\n`);
    fs.rmSync(root, { recursive: true, force: true });
  }
  expect(runs).toBeGreaterThan(20);
});

test('the copy for a crash of words typed during a save stays when the save ends', async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-later-copy-'));
  await R.keep(data, 'n', REL, NEW, 'h');
  const saved = R.saving(data, 'n', REL);
  await R.keep(data, 'n', REL, `${NEW}More.`, 'h');
  saved();
  expect(R.offer(data, 'n', REL, NEW)).toMatchObject({ text: `${NEW}More.` });
  await R.keep(data, 'n', REL, 'x', 'h');
  R.saving(data, 'n', REL)();
  expect(fs.readdirSync(data, { recursive: true }).filter(f => /^[^.]*\.json$/.test(path.basename(String(f))))).toEqual([]);
});
