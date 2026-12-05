// M0 regression tests for the storage bugs found in review (handoff Part 1). No AI calls.
// Vitest runs this file as an ES module; the app code is CommonJS, so it is loaded with require().
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const novelMod = require('../electron/core/novel.cjs');
const { createNovel, safeName } = novelMod;
const { io } = require('../electron/storage/io.cjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-m0-'));

test('delete: removing two chapters with the same file name keeps both copies', () => {
  const n = createNovel(tmp(), 'Delete');
  let a = n.nextChapterPath('A');
  n.write(a, '# A\n\nfirst draft');
  const d1 = n.removeChapter(a);
  a = n.nextChapterPath('A');
  n.write(a, '# A\n\nsecond draft');
  const d2 = n.removeChapter(a);
  assert.notEqual(d1, d2);
  assert.match(n.read(d1), /first draft/);
  assert.match(n.read(d2), /second draft/);
});

test('delete: removing a chapter records a history step and clears path-keyed data', () => {
  const n = createNovel(tmp(), 'Delete2');
  const a = n.nextChapterPath('A');
  n.write(a, '# A\n\ntext');
  n.store('schedule.json', { posted: { [a]: '2026-01-01' } });
  n.store('annotations.json', [{ id: '1', path: a, note: 'x' }]);
  const dest = n.removeChapter(a);
  assert.ok(!n.exists(a));
  // The history follows the file (like the notes), so the History panel of the deleted copy shows the "Deleted" step.
  const steps = n.versions().filter(v => v.path === dest).map(v => v.kind);
  assert.deepEqual(steps, ['edit', 'delete'], 'the whole history moves with the file, ending in a delete step');
  assert.equal(n.load('schedule.json').posted[a], undefined);
  assert.equal(n.load('annotations.json')[0].path, dest, 'notes follow the deleted file');
});

test('delete: a new chapter with the name of a deleted one starts with a clean history', () => {
  const n = createNovel(tmp(), 'Delete3');
  let a = n.nextChapterPath('A');
  n.write(a, '# A\n\nold draft');
  const dest = n.removeChapter(a);
  a = n.nextChapterPath('A');
  n.write(a, '# A\n\nnew draft');
  const own = n.versions().filter(v => v.path === a);
  assert.deepEqual(own.map(v => v.kind), ['edit'], 'no steps of the deleted chapter leak into the new one');
  assert.match(n.versionText(n.versions().find(v => v.path === dest && v.kind === 'edit')), /old draft/);
});

test('rename: every path-keyed store follows the chapter', () => {
  const n = createNovel(tmp(), 'Rename');
  const b = n.nextChapterPath('B');
  n.write(b, '# B\n\nhello world');
  n.store('annotations.json', [{ id: '1', path: b, note: 'x' }]);
  n.store('chapter-log.json', [{ number: 1, path: b }]);
  n.store('author-notes.json', { defaultBefore: '', defaultAfter: '', chapters: { [b]: { before: 'hi' } } });
  n.store('schedule.json', { posted: { [b]: '2026-01-01' } });
  n.store('roadmap.json', { nodes: [{ id: 'n1', chapter: b }], mapped: { [b]: true } });
  const c = n.renameChapter(b, 'C');
  assert.equal(n.load('annotations.json')[0].path, c);
  assert.equal(n.load('chapter-log.json')[0].path, c);
  assert.deepEqual(n.load('author-notes.json').chapters[c], { before: 'hi' });
  assert.equal(n.load('author-notes.json').chapters[b], undefined);
  assert.ok(n.load('schedule.json').posted[c]);
  assert.equal(n.load('roadmap.json').nodes[0].chapter, c);
  assert.ok(n.load('roadmap.json').mapped[c]);
});

// History v1 (index.json + one file per version) is what Inkwright <= 0.2 and Margin <= 0.7 wrote. It is imported
// into v2 on open; a damaged v1 index must still never lose history (M0 bug 4), it is rebuilt from the version files.
function writeV1(n, rel, texts) {
  const dir = path.join(n.dir, 'history');
  const folder = rel.split('/').join('__');
  fs.mkdirSync(path.join(dir, folder), { recursive: true });
  const index = texts.map((t, i) => {
    const file = `${folder}/20261201-10000${i}-000-edit.md`;
    fs.writeFileSync(path.join(dir, file), t);
    return { id: `ID-${i}`, path: rel, date: `2026-12-01T09:00:0${i}.000Z`, kind: 'edit', summary: 'Edited in Margin', file, hash: 'x', wordsAdded: 1, wordsRemoved: 0 };
  });
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(index));
  return index;
}

test('history v1: an old history is imported once, with every step and its text', () => {
  const n = createNovel(tmp(), 'Legacy');
  const r = 'Chapters/Chapter 001 - X.md';
  fs.writeFileSync(n.abs(r), '# X\n\nthree');
  writeV1(n, r, ['# X\n\none', '# X\n\ntwo', '# X\n\nthree']);
  const fresh = new novelMod.Novel(n.root);
  const v = fresh.versions();
  assert.deepEqual(v.map(x => x.id), ['ID-0', 'ID-1', 'ID-2']);
  assert.equal(fresh.versionText(v[1]), '# X\n\ntwo');
  assert.equal(new novelMod.Novel(n.root).versions().length, 3, 'opening again imports nothing twice');
  assert.ok(fs.existsSync(path.join(n.dir, 'history/index.v1-backup.json')), 'v1 index backed up');
  assert.ok(fs.existsSync(path.join(n.dir, 'history/Chapters__Chapter 001 - X.md')), 'v1 files left in place');
});

test('history v1: a truncated old index is backed up and rebuilt from the version files, never reset', () => {
  const n = createNovel(tmp(), 'Corrupt');
  const r = 'Chapters/Chapter 001 - X.md';
  writeV1(n, r, ['# X\n\none', '# X\n\none two', '# X\n\none two three']);
  fs.writeFileSync(path.join(n.dir, 'history/index.json'), '[{"id":');
  const v = new novelMod.Novel(n.root).versions();
  assert.equal(v.length, 3, 'every version file recovered');
  assert.ok(v.every(x => x.path === r));
  const backups = fs.readdirSync(path.join(n.dir, 'history')).filter(f => f.startsWith('index.json.corrupt-'));
  assert.equal(backups.length, 1, 'bad file kept for inspection');
});

test('history v2: a torn last line (crash mid-append) costs at most that step', () => {
  const n = createNovel(tmp(), 'Torn');
  const r = n.nextChapterPath('X');
  n.write(r, '# X\n\none');
  n.write(r, '# X\n\none two', 'claude', 'AI');
  const before = n.versions().length;
  fs.appendFileSync(n.history.logPath, '{"op":"version","at":"2026-12-0');
  assert.equal(new novelMod.Novel(n.root).versions().length, before, 'damaged line skipped, nothing else lost');
  n.write(r, '# X\n\none two three', 'claude', 'after the crash');
  assert.equal(new novelMod.Novel(n.root).versions().length, before + 1, 'the next step starts on a fresh line');
});

test('corrupt JSON: other .margin files are backed up and the fallback is used', () => {
  const n = createNovel(tmp(), 'Corrupt2');
  fs.writeFileSync(path.join(n.dir, 'setup.json'), '{"title": "oops');
  assert.equal(n.load('setup.json', null), null);
  assert.ok(fs.readdirSync(n.dir).some(f => f.startsWith('setup.json.corrupt-')));
});

test('store: writes atomically (no temp files left, content complete)', () => {
  const n = createNovel(tmp(), 'Atomic');
  n.store('big.json', { a: 'x'.repeat(200000) });
  assert.equal(n.load('big.json').a.length, 200000);
  assert.ok(!fs.readdirSync(n.dir).some(f => f.includes('.inkwright-tmp')));
});

test('atomic write retries when Windows reports EPERM/EBUSY on rename', () => {
  const n = createNovel(tmp(), 'Retry');
  const real = io.renameSync;
  let fails = 3;
  io.renameSync = (a, b) => { if (fails-- > 0) { const e = new Error('EPERM: operation not permitted, rename'); e.code = 'EPERM'; throw e; } return real(a, b); };
  try {
    n.write('Chapters/Chapter 001 - R.md', '# R\n\nok');
    n.store('x.json', { ok: true });
  } finally { io.renameSync = real; }
  assert.ok(fails < 0, 'the failures were really injected');
  assert.match(n.read('Chapters/Chapter 001 - R.md'), /ok/);
  assert.deepEqual(n.load('x.json'), { ok: true });
});

test('atomic write gives up cleanly and keeps a recovered copy when the lock never clears', () => {
  const n = createNovel(tmp(), 'Locked');
  n.write('Chapters/Chapter 001 - L.md', '# L\n\nold');
  const real = io.renameSync;
  io.renameSync = () => { const e = new Error('EBUSY'); e.code = 'EBUSY'; throw e; };
  try {
    assert.throws(() => n.writeRaw('Chapters/Chapter 001 - L.md', '# L\n\nnew'), /locked by another program/);
  } finally { io.renameSync = real; }
  assert.match(n.read('Chapters/Chapter 001 - L.md'), /old/, 'original untouched');
  const files = fs.readdirSync(path.join(n.root, 'Chapters'));
  assert.ok(files.some(f => f.includes('.recovered-')), 'new text kept next to it');
  assert.ok(!files.some(f => f.endsWith('.inkwright-tmp')), 'no temp file left');
});

test('safeName: Windows-invalid names become valid', () => {
  for (const bad of ['CON', 'nul', 'Com1', 'LPT9', 'aux.txt']) assert.ok(!/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(safeName(bad)), bad);
  assert.equal(safeName('Title. . '), 'Title');
  assert.equal(safeName('a<b>c:d"e/f\\g|h?i*j'), 'a-b-c-d-e-f-g-h-i-j');
  assert.equal(safeName('  '), 'Untitled');
  assert.equal(safeName('Café'), 'Café', 'NFC-normalised');
  assert.ok(safeName('x'.repeat(300)).length <= 90);
  assert.equal(safeName('tab\there\nnewline'), 'tab here newline');
});

test('new chapter with a reserved-name title still gets a safe file name', () => {
  const n = createNovel(tmp(), 'Reserved');
  const p = n.nextChapterPath('CON');
  n.write(p, '# CON\n\nx');
  assert.ok(n.exists(p));
});
