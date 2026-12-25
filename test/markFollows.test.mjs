// The explicit mark follows the text, not the file name (ADR 167): out of "Deleted", or renamed outside Inkwright.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { createNovel, Novel } = require('../electron/core/novel.cjs');
const guard = require('../electron/ai/guard.cjs'), gate = require('../electron/ai/minorGate.cjs');

const fresh = () => createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-mark-')));
/** Made-up prose: the same seed gives the same text. */
const prose = (seed, n = 200) => Array.from({ length: n }, (_, i) => `w${seed}x${(i * 7919 + seed * 31) % 997}`).join(' ');
const A = 'Chapters/01 Night.md', B = 'Chapters/02 Day.md';
const book = () => { const n = fresh(); n.write(A, `# Night\n\n${prose(1)}\n`); n.write(B, `# Day\n\n${prose(2)}\n`); guard.setLevel(n, A, 'sexual'); return n; };
const move = (n, from, to) => fs.renameSync(n.abs(from), n.abs(to));
const mark = (n, p) => guard.load(n).files[p];

test('a chapter that comes back from Deleted is still explicit, moved or copied', () => {
  for (const how of ['move', 'copy']) {
    const n = book(), gone = n.removeChapter(A);
    assert.equal(mark(n, gone), 'sexual');
    if (how === 'move') move(n, gone, 'Chapters/07 Night.md'); else fs.copyFileSync(n.abs(gone), n.abs('Chapters/07 Night.md'));
    assert.equal(mark(n, 'Chapters/07 Night.md'), 'sexual', how);
    assert.equal(mark(n, B), undefined, 'the others stay as they are');
  }
});

test('renamed outside: also while Inkwright was closed, and with changes to the text', () => {
  const n = book();
  move(n, A, 'Chapters/01 Midnight.md');
  const again = new Novel(n.root), to = 'Chapters/01 Midnight.md';
  again.writeRaw(to, `---\ntags: x\n---\n# Midnight\n\n${prose(1, 140)} ${prose(9, 60)}\n`);
  assert.equal(mark(again, to), 'sexual');
  assert.equal(JSON.parse(fs.readFileSync(path.join(n.dir, guard.STORE), 'utf8')).files[to], 'sexual', 'it is written down');
  again.write(to, `# Midnight\n\n${prose(5)}\n`);   // rewritten later: only the author takes a mark off
  assert.equal(mark(new Novel(n.root), to), 'sexual');
});

test('a chapter that was marked but never saved in Inkwright is known too', () => {
  const n = fresh();
  fs.mkdirSync(n.abs('Chapters'), { recursive: true });
  fs.writeFileSync(n.abs(A), `# Night\n\n${prose(1)}\n`);
  guard.setLevel(n, A, 'sexual');
  move(n, A, 'Chapters/01 Other.md');
  assert.equal(mark(new Novel(n.root), 'Chapters/01 Other.md'), 'sexual');
});

test('the export check and the firewall see the chapter under its new name', async () => {
  const n = book(), to = 'Chapters/01 Else.md';
  move(n, A, to);
  await assert.rejects(gate.exportCheck(n, [to, B]), e => e.code === 'MINOR_GATE' || /minor check/i.test(e.message));
  const m = book(); move(m, A, to);
  const wall = guard.Firewall.forNovel(m);
  assert.ok(wall.paths.has(to) && wall.paths.has(A), 'the old name stays blocked as well');
  assert.throws(() => wall.check({ purpose: 'x', sceneIds: [to], text: '' }), /marked as explicit/);
});

test('what the author unmarks stays unmarked, also under a new name inside Inkwright', () => {
  const n = book(), gone = n.removeChapter(A), to = 'Chapters/07 Night.md';
  fs.copyFileSync(n.abs(gone), n.abs(to));
  assert.equal(mark(n, to), 'sexual');
  guard.setLevel(n, to, 'none');
  assert.notEqual(mark(n, to), 'sexual');
  assert.notEqual(mark(new Novel(n.root), to), 'sexual');
  assert.notEqual(mark(n, n.renameChapter(to, 'Calm')), 'sexual');
  guard.setLevel(n, B, 'sexual'); guard.setLevel(n, B, 'none');
  assert.ok(!(B in guard.load(n).files), 'a plain unmark leaves nothing behind');
});

test('marking one chapter marks no other one that is already there, however alike they are', () => {
  const n = book(), twin = 'Chapters/03 Night again.md';
  guard.setLevel(n, A, 'none');
  n.write(twin, `# Again\n\n${prose(1)}\n`);
  guard.setLevel(n, A, 'sexual');
  assert.deepEqual([mark(n, A), mark(n, twin) === 'sexual'], ['sexual', false]);
  move(n, A, 'Chapters/01 Else.md');
  assert.equal(mark(n, 'Chapters/01 Else.md'), 'sexual');
});

test('a quoted passage, or the same few words in new chapters, marks nothing', () => {
  const n = book();
  n.write(B, `# Day\n\n${prose(1, 30)} ${prose(2)}\n`);
  assert.equal(mark(n, B), undefined);
  const m = fresh();
  for (const p of [A, B]) m.write(p, `# ${p.slice(12, -3)}\n\nWrite this chapter.\n`);
  guard.setLevel(m, A, 'sexual');
  assert.equal(mark(m, B), undefined);
  move(m, A, 'Chapters/01 Later.md');
  assert.equal(mark(m, 'Chapters/01 Later.md'), 'sexual', 'a short one that was only renamed');
  assert.equal(mark(m, B), undefined);
});

test('a chapter that cannot be read, and a list that cannot be written, do not take marks away', () => {
  const n = book(), to = 'Chapters/01 Else.md';
  move(n, A, to);
  const read = n.read.bind(n); n.read = p => { if (p === B) throw new Error('offline'); return read(p); };
  n.store = () => { throw new Error('read-only'); };
  assert.equal(mark(n, to), 'sexual');
});
