// M1 storage v2 tests (HANDOFF Part 3 item 1, Part 9.1, ADR 003): fault injection, properties, history v2 logs,
// locks, sync conflict copies and save conflicts. No AI calls.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fc = require('fast-check');

const { createNovel, safeName, Novel } = require('../electron/core/novel.cjs');
const { io, real } = require('../electron/storage/io.cjs');
const { atomicWrite, readText, storeJSON, readJSON, sha } = require('../electron/storage/atomic.cjs');
const { History, fold, parseLine } = require('../electron/storage/history.cjs');
const lock = require('../electron/storage/lock.cjs');
const { findConflictCopies } = require('../electron/storage/conflicts.cjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-v2-'));
/** Runs fn with some io functions replaced, and always puts the real ones back. */
function withFaults(faults, fn) {
  Object.assign(io, faults);
  try { return fn(); } finally { Object.assign(io, real); }
}
const errno = code => Object.assign(new Error(code), { code });

// ---------- crash safety ----------

test('a crash in the middle of writing leaves the old file whole, and no temp file behind', () => {
  const dir = tmp();
  const p = path.join(dir, 'chapter.md');
  atomicWrite(p, 'old text that must survive');
  assert.throws(() => withFaults({
    writeSync: (fd, data) => { real.writeSync(fd, String(data).slice(0, 5)); throw errno('ENOSPC'); },
  }, () => atomicWrite(p, 'new text that never fully arrives')));
  assert.equal(fs.readFileSync(p, 'utf8'), 'old text that must survive');
  assert.deepEqual(fs.readdirSync(dir).filter(f => f.endsWith('.inkwright-tmp')), [], 'half-written temp file cleaned up');
});

test('a rename that fails for good keeps the old file and saves the new text next to it', () => {
  const dir = tmp();
  const p = path.join(dir, 'chapter.md');
  atomicWrite(p, 'old');
  let err;
  try { withFaults({ renameSync: () => { throw errno('ENOSPC'); } }, () => atomicWrite(p, 'new')); } catch (e) { err = e; }
  assert.equal(err?.code, 'FS_LOCKED');
  assert.equal(fs.readFileSync(p, 'utf8'), 'old');
  assert.equal(fs.readFileSync(err.recovered, 'utf8'), 'new');
});

test('property: whatever is written atomically reads back exactly (text and bytes)', () => {
  const dir = tmp();
  const p = path.join(dir, 'x.md');
  fc.assert(fc.property(fc.string({ unit: 'grapheme' }), s => { atomicWrite(p, s); return fs.readFileSync(p, 'utf8') === s; }), { numRuns: 60 });
  fc.assert(fc.property(fc.uint8Array(), b => { atomicWrite(p, Buffer.from(b)); return fs.readFileSync(p).equals(Buffer.from(b)); }), { numRuns: 30 });
});

test('property: safeName always gives a usable Windows/macOS file name', () => {
  fc.assert(fc.property(fc.string({ unit: 'grapheme' }), s => {
    const n = safeName(s);
    // eslint-disable-next-line no-control-regex -- checking that control characters were removed
    return n.length > 0 && n.length <= 91 && !/[\\/:*?"<>|\x00-\x1f]/.test(n) && !/[. ]$/.test(n) && n === n.trim()
      && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n);
  }), { numRuns: 500 });
});

// ---------- careful reading ----------

test('readText: a missing file is null, an unreadable one is an error, never an empty chapter', () => {
  const dir = tmp();
  assert.equal(readText(path.join(dir, 'nope.md')), null);
  const p = path.join(dir, 'cloud.md');
  fs.writeFileSync(p, 'text in the cloud');
  assert.throws(() => withFaults({ readFileSync: () => { throw errno('EIO'); } }, () => readText(p)), e => e.code === 'FS_UNREADABLE');
});

test('a chapter that cannot be read (OneDrive offline) is never overwritten as if it were empty', () => {
  const n = createNovel(tmp(), 'Offline');
  const r = n.nextChapterPath('A');
  n.write(r, '# A\n\nprecious words');
  const target = n.abs(r);
  const unreadable = { readFileSync: (p, ...a) => { if (path.resolve(String(p)) === path.resolve(target)) throw errno('EIO'); return real.readFileSync(p, ...a); } };
  assert.throws(() => withFaults(unreadable, () => n.read(r)), e => e.code === 'FS_UNREADABLE');
  assert.throws(() => withFaults(unreadable, () => n.write(r, '# A\n\nother')), e => e.code === 'FS_UNREADABLE');
  assert.equal(fs.readFileSync(target, 'utf8'), '# A\n\nprecious words');
});

test('storeJSON keeps the last 5 good versions; readJSON restores the newest good one when damaged', () => {
  const dir = tmp();
  const p = path.join(dir, 'notes.json');
  const backups = path.join(dir, 'backup');
  for (let i = 1; i <= 8; i++) storeJSON(p, { i }, backups);
  assert.deepEqual(fs.readdirSync(backups).sort(), ['notes.json.1', 'notes.json.2', 'notes.json.3', 'notes.json.4', 'notes.json.5']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(backups, 'notes.json.1'), 'utf8')), { i: 7 });
  fs.writeFileSync(p, '{"i": 8');
  assert.deepEqual(readJSON(p, null, { backupDir: backups }), { i: 7 });
  assert.deepEqual(JSON.parse(fs.readFileSync(p, 'utf8')), { i: 7 }, 'restored file put back in place');
  assert.equal(fs.readdirSync(dir).filter(f => f.startsWith('notes.json.corrupt-')).length, 1, 'damaged file kept');
});

// ---------- history v2 ----------

const hash = 'a'.repeat(64);
const version = (id, at, p = 'c.md', extra = {}) => ({ op: 'version', at, id, path: p, date: at, kind: 'edit', summary: '', hash, wordsAdded: 0, wordsRemoved: 0, ...extra });
const iso = fc.integer({ min: 0, max: 1e6 }).map(n => new Date(Date.UTC(2026, 0, 1) + n * 1000).toISOString());
const eventArb = fc.oneof(
  fc.record({ id: fc.constantFrom('a', 'b', 'c', 'd'), at: iso, p: fc.constantFrom('x.md', 'y.md') }).map(r => version(r.id, r.at, r.p)),
  fc.record({ at: iso, from: fc.constantFrom('x.md', 'y.md'), to: fc.constantFrom('x.md', 'y.md', 'z.md') }).map(r => ({ op: 'move', ...r })),
);
const logsArb = fc.array(fc.record({ log: fc.constantFrom('inkwright-1.jsonl', 'margin-1.jsonl', 'inkwright-2.jsonl'), events: fc.array(eventArb, { maxLength: 12 }) }), { maxLength: 4 })
  .map(ls => { const m = new Map(); for (const l of ls) m.set(l.log, [...(m.get(l.log) || []), ...l.events]); return [...m].map(([log, events]) => ({ log, events })); });

test('property: folding logs does not depend on the order the log files are read in', () => {
  fc.assert(fc.property(logsArb, logs => { assert.deepEqual(fold([...logs].reverse()), fold(logs)); }), { numRuns: 300 });
});

test('property: every step id appears once, and reading a log twice (sync duplicate) changes nothing', () => {
  fc.assert(fc.property(logsArb, logs => {
    const ids = new Set(logs.flatMap(l => l.events.filter(e => e.op === 'version').map(e => e.id)));
    const out = fold(logs);
    assert.equal(out.length, ids.size);
    assert.deepEqual(fold(logs.map(l => ({ log: l.log, events: [...l.events, ...l.events] }))), out);
  }), { numRuns: 300 });
});

// Found by the property above in CI (22 Dec 2026): moves have no id, so a copied log applied them a second time.
test('two renames at the same moment are not applied twice when sync leaves a copy of the log', () => {
  const at = '2026-01-12T13:46:40.000Z';
  const events = [version('a', '2026-01-01T00:00:00.000Z', 'x.md'), { op: 'move', at, from: 'y.md', to: 'z.md' }, { op: 'move', at, from: 'x.md', to: 'y.md' }];
  assert.equal(fold([{ log: 'inkwright-1.jsonl', events }])[0].path, 'y.md');
  assert.equal(fold([{ log: 'inkwright-1.jsonl', events: [...events, ...events] }])[0].path, 'y.md');
  assert.equal(fold([{ log: 'inkwright-1.jsonl', events }, { log: 'inkwright-1-DESKTOP.jsonl', events }])[0].path, 'y.md');
});

test('property: a damaged log line is skipped, never thrown', () => {
  fc.assert(fc.property(fc.string(), s => { const r = parseLine(s); return r === null || typeof r === 'object'; }), { numRuns: 300 });
  assert.equal(parseLine('{"op":"teleport","at":"2026"}'), null, 'unknown ops from a newer app are ignored');
  assert.equal(parseLine(JSON.stringify(version('a', '2026-01-01T00:00:00.000Z'))).id, 'a');
});

test('Inkwright and Margin both keep their newest steps (no shared index that the last save overwrites)', () => {
  const n = createNovel(tmp(), 'Two apps');
  const r = n.nextChapterPath('A');
  n.write(r, '# A\n\none');
  const margin = new History(n.dir, 'margin-mac');
  margin.add({ path: r, text: '# A\n\none two', kind: 'edit', summary: 'Edited in Margin' });
  n.write(r, '# A\n\none two three', 'claude', 'AI');
  const kinds = new Novel(n.root).versions().map(v => v.summary);
  assert.ok(kinds.includes('Edited in Margin'), 'Margin step kept');
  assert.ok(kinds.includes('AI'), 'Inkwright step kept');
  assert.equal(new History(n.dir, 'margin-mac').versions().length, new Novel(n.root).versions().length, 'both apps see the same history');
});

test('a step stores each distinct text once, compressed, and checks it when read back', () => {
  const n = createNovel(tmp(), 'Objects');
  const r = n.nextChapterPath('A');
  const text = '# A\n\n' + 'the same long paragraph again. '.repeat(200);
  n.write(r, text);
  n.write(r, text + 'x');
  n.write(r, text);
  const objects = fs.readdirSync(path.join(n.dir, 'history/v2/objects'), { recursive: true }).filter(f => String(f).endsWith('.gz'));
  assert.equal(objects.length, 2);
  const v = n.versions();
  assert.equal(n.versionText(v[v.length - 1]), text);
  const obj = n.history.objectPath(v[v.length - 1].hash);
  assert.ok(fs.statSync(obj).size < text.length / 10, 'compressed');
  fs.writeFileSync(obj, 'tampered');
  assert.equal(new Novel(n.root).versionText(v[v.length - 1]), null, 'a damaged object is reported, never shown as wrong text');
  new Novel(n.root).history.putObject(text);
  assert.equal(new Novel(n.root).versionText(v[v.length - 1]), text, 'storing the same text again repairs it');
});

test('rename: history follows the new name, with no second "first version" step', () => {
  const n = createNovel(tmp(), 'Rename');
  const r = n.nextChapterPath('Old');
  n.write(r, '# Old\n\nwords');
  n.write(r, '# Old\n\nmore words', 'claude', 'AI');
  const next = n.renameChapter(r, 'New');
  const v = new Novel(n.root).versions();
  assert.ok(v.every(x => x.path === next), 'all steps follow the rename');
  assert.equal(v.filter(x => x.kind === 'baseline').length, 0);
  assert.equal(v[v.length - 1].kind, 'rename');
});

test('history v1 is imported again when an old app version adds a step later', () => {
  const n = createNovel(tmp(), 'Reimport');
  const r = 'Chapters/Chapter 001 - X.md';
  const dir = path.join(n.dir, 'history', 'Chapters__Chapter 001 - X.md');
  fs.mkdirSync(dir, { recursive: true });
  const entry = i => ({ id: `ID-${i}`, path: r, date: `2026-12-01T09:00:0${i}.000Z`, kind: 'edit', summary: 's', file: `Chapters__Chapter 001 - X.md/${i}.md` });
  fs.writeFileSync(path.join(dir, '0.md'), 'zero');
  fs.writeFileSync(path.join(n.dir, 'history/index.json'), JSON.stringify([entry(0)]));
  assert.equal(new Novel(n.root).versions().length, 1);
  fs.writeFileSync(path.join(dir, '1.md'), 'one');
  fs.writeFileSync(path.join(n.dir, 'history/index.json'), JSON.stringify([entry(0), entry(1)]));
  assert.deepEqual(new Novel(n.root).versions().map(v => v.id), ['ID-0', 'ID-1']);
});

// ---------- save conflicts ----------

test('save conflict: a change made in Margin is never overwritten; the author\'s text is kept in History', () => {
  const n = createNovel(tmp(), 'Conflict');
  const r = n.nextChapterPath('A');
  n.write(r, '# A\n\nloaded');
  const base = sha(n.read(r));
  fs.writeFileSync(n.abs(r), '# A\n\nchanged in Margin');
  assert.throws(() => n.write(r, '# A\n\nmy edit', 'edit', 'Edited in Inkwright', { baseHash: base }), e => e.code === 'FS_CONFLICT');
  assert.equal(n.read(r), '# A\n\nchanged in Margin', 'other version left in place');
  const v = n.versions();
  const mine = v.find(x => x.kind === 'conflict');
  assert.equal(n.versionText(mine), '# A\n\nmy edit');
  assert.ok(v.some(x => n.versionText(x) === '# A\n\nchanged in Margin'), 'external version recorded too');
  assert.equal(n.write(r, '# A\n\nchanged in Margin, then more', 'edit', 'x', { baseHash: sha(n.read(r)) }), true, 'saving on top of the new version works');
});

// ---------- locks ----------

test('locks: another app with a fresh heartbeat is reported; stale, damaged and own locks are not', () => {
  const dir = tmp();
  assert.deepEqual(lock.others(dir, 'inkwright-1'), []);
  lock.touch(dir, 'inkwright-1', 'Inkwright');
  lock.touch(dir, 'margin-1', 'Margin');
  const now = Date.now();
  assert.deepEqual(lock.others(dir, 'inkwright-1', now).map(l => l.app), ['Margin']);
  assert.deepEqual(lock.others(dir, 'inkwright-1', now + lock.STALE_MS + 1000), [], 'a crashed app does not block anyone');
  fs.writeFileSync(path.join(dir, 'locks', 'broken.json'), '{"app":');
  assert.equal(lock.others(dir, 'inkwright-1', now).length, 1);
  assert.match(lock.describe(lock.others(dir, 'inkwright-1', now)[0]), /^Margin on /);
  lock.release(dir, 'margin-1');
  assert.deepEqual(lock.others(dir, 'inkwright-1', now), []);
  lock.release(dir, 'margin-1');
});

// ---------- sync conflict copies ----------

test('sync conflict copies from Dropbox, OneDrive, iCloud and Google Drive are found; normal names are not', () => {
  const files = [
    'Chapters/Chapter 3.md',
    'Chapters/Chapter 3 (conflicted copy 2026-12-05).md',
    "Chapters/Chapter 3 (Tim's conflicted copy 2026-12-05).md",
    'Chapters/Chapter 3-DESKTOP-AB12CD.md',
    'Chapters/Chapter 3 2.md',
    'Chapters/Chapter 3 (1).md',
    'Chapters/Part 2.md',
    'Chapters/Book (1).md',
    'Notes/Ideas-DESKTOP-ZZ99.txt',
  ];
  const found = findConflictCopies(files);
  assert.deepEqual(found.map(f => f.service), ['dropbox', 'dropbox', 'onedrive', 'icloud-or-drive', 'icloud-or-drive']);
  assert.ok(found.every(f => f.original === 'Chapters/Chapter 3.md'));
});

// ---------- shared with Margin ----------

test('dates in shared .margin files have no milliseconds (Margin reads ISO-8601 without fractions)', () => {
  const n = createNovel(tmp(), 'Dates');
  n.store('annotations.json', [{ id: 'a', created: '2026-12-05T20:01:37.123Z', note: 'keeps 12:30.5 as it is', nested: { at: new Date(Date.UTC(2026, 11, 5, 1, 2, 3, 456)) } }]);
  const raw = fs.readFileSync(path.join(n.dir, 'annotations.json'), 'utf8');
  assert.doesNotMatch(raw, /\d{2}:\d{2}:\d{2}\.\d+Z/);
  const [a] = JSON.parse(raw);
  assert.equal(a.created, '2026-12-05T20:01:37Z');
  assert.equal(a.nested.at, '2026-12-05T01:02:03Z');
  assert.equal(a.note, 'keeps 12:30.5 as it is');
});
