// Story memory part 3 (ADR 041): a three-way merge when a chapter changed outside Inkwright (Margin, sync, the agent)
// while the author was typing. Paragraphs only one side changed merge by themselves; a paragraph both sides changed
// differently is a conflict the author settles in the Merge window.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { merge3, resolve } = require('../electron/core/merge3.cjs');
const { createNovel, sha } = require('../electron/core/novel.cjs');

const base = ['# A', '', 'One.', '', 'Two.', '', 'Three.', ''].join('\n');

test('changes to different paragraphs merge cleanly', () => {
  const mine = base.replace('One.', 'One, by me.');
  const theirs = base.replace('Three.', 'Three, in Margin.');
  const r = merge3(base, mine, theirs);
  assert.equal(r.conflicts, 0);
  assert.equal(r.text, base.replace('One.', 'One, by me.').replace('Three.', 'Three, in Margin.'));
});

test('the same change on both sides is not a conflict; additions at different places both stay', () => {
  const both = base.replace('Two.', 'Two!');
  assert.equal(merge3(base, both, both).text, both);
  const mine = base.replace('One.', 'One.\n\nMine added.');
  const theirs = base.replace('Three.', 'Three.\n\nTheirs added.');
  const r = merge3(base, mine, theirs);
  assert.equal(r.conflicts, 0);
  assert.ok(r.text.includes('Mine added.') && r.text.includes('Theirs added.'));
});

test('both sides changing the same paragraph is a conflict with all three texts', () => {
  const r = merge3(base, base.replace('Two.', 'Two, mine.'), base.replace('Two.', 'Two, theirs.'));
  assert.equal(r.conflicts, 1);
  const c = r.chunks.find(x => x.kind === 'conflict');
  assert.deepEqual([c.base, c.mine, c.theirs], ['Two.', 'Two, mine.', 'Two, theirs.']);
  assert.equal(resolve(r.chunks, ['mine']), base.replace('Two.', 'Two, mine.'));
  assert.equal(resolve(r.chunks, ['theirs']), base.replace('Two.', 'Two, theirs.'));
  assert.equal(resolve(r.chunks, ['both']), base.replace('Two.', 'Two, mine.\n\nTwo, theirs.'));
});

test('one side deleting a paragraph the other left alone deletes it', () => {
  const r = merge3(base, base.replace('One.\n\n', ''), base.replace('Three.', 'Three!'));
  assert.equal(r.conflicts, 0);
  assert.equal(r.text, base.replace('One.\n\n', '').replace('Three.', 'Three!'));
});

test('changes to neighbouring paragraphs are a conflict, as in every three-way merge', () => {
  assert.equal(merge3(base, base.replace('Two.\n\n', ''), base.replace('Three.', 'Three!')).conflicts, 1);
});

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-merge-')); }

test('save: a clean merge is saved by itself and reported as FS_MERGED; both originals stay in History', () => {
  const n = createNovel(tmp(), 'Merge');
  const r = n.nextChapterPath('A');
  n.write(r, base);
  const loaded = sha(n.read(r));
  fs.writeFileSync(n.abs(r), base.replace('Three.', 'Three, in Margin.'));
  assert.throws(() => n.write(r, base.replace('One.', 'One, by me.'), 'edit', 'Edited in Inkwright', { baseHash: loaded }), e => e.code === 'FS_MERGED');
  assert.equal(n.read(r), base.replace('One.', 'One, by me.').replace('Three.', 'Three, in Margin.'));
  const v = n.versions();
  assert.ok(v.some(x => x.kind === 'merge'), 'the merged text is its own History step');
  assert.ok(v.some(x => x.kind === 'conflict' && n.versionText(x) === base.replace('One.', 'One, by me.')), 'the author\'s text is kept');
  assert.ok(v.some(x => n.versionText(x) === base.replace('Three.', 'Three, in Margin.')), 'the other text is kept');
  assert.equal(require('../electron/core/merge3.cjs').pending(n, r), null);
});

test('save: a real conflict keeps the other version, remembers the merge and can be settled later', () => {
  const n = createNovel(tmp(), 'Merge');
  const r = n.nextChapterPath('A');
  n.write(r, base);
  const loaded = sha(n.read(r));
  fs.writeFileSync(n.abs(r), base.replace('Two.', 'Two, theirs.').replace('Three.', 'Three!'));
  assert.throws(() => n.write(r, base.replace('Two.', 'Two, mine.').replace('One.', 'One!'), 'edit', 'x', { baseHash: loaded }), e => e.code === 'FS_CONFLICT' && /Merge/.test(e.message));
  assert.equal(n.read(r), base.replace('Two.', 'Two, theirs.').replace('Three.', 'Three!'), 'nothing overwritten yet');
  const m3 = require('../electron/core/merge3.cjs');
  const p = m3.pending(n, r);
  assert.equal(p.conflicts, 1);
  assert.equal(p.chunks.find(c => c.kind === 'conflict').mine, 'Two, mine.');
  const out = m3.apply(n, r, ['both']);
  assert.equal(out, base.replace('One.', 'One!').replace('Two.', 'Two, mine.\n\nTwo, theirs.').replace('Three.', 'Three!'));
  assert.equal(n.read(r), out);
  assert.equal(m3.pending(n, r), null, 'settled');
});

test('save: a merge left pending goes stale when the file changes again', () => {
  const n = createNovel(tmp(), 'Merge');
  const r = n.nextChapterPath('A');
  n.write(r, base);
  const loaded = sha(n.read(r));
  fs.writeFileSync(n.abs(r), base.replace('Two.', 'Two, theirs.'));
  assert.throws(() => n.write(r, base.replace('Two.', 'Two, mine.'), 'edit', 'x', { baseHash: loaded }));
  n.write(r, base.replace('Two.', 'Two, edited again.'), 'edit', 'x', { baseHash: sha(n.read(r)) });
  const m3 = require('../electron/core/merge3.cjs');
  assert.equal(m3.pending(n, r), null, 'the chapter moved on: nothing to merge any more');
  assert.throws(() => m3.apply(n, r, ['mine']), /changed again|nothing to merge/i);
});

test('save: without the loaded version in History it falls back to the old conflict handling', () => {
  const n = createNovel(tmp(), 'Merge');
  const r = n.nextChapterPath('A');
  n.write(r, base);
  fs.writeFileSync(n.abs(r), 'other');
  assert.throws(() => n.write(r, 'mine', 'edit', 'x', { baseHash: 'not-a-known-hash' }), e => e.code === 'FS_CONFLICT');
  assert.equal(n.read(r), 'other');
});

test('a version whose text is missing on the disk is never taken for an empty one: no merge, no restore, the chapter stays', () => {
  const n = createNovel(tmp(), 'Merge');
  const r = n.nextChapterPath('A');
  n.write(r, base);
  const loaded = sha(n.read(r)), mine = base.replace('Two.', 'Two, mine.'), theirs = base.replace('Two.', 'Two, theirs.');
  fs.writeFileSync(n.abs(r), theirs);
  assert.throws(() => n.write(r, mine, 'edit', 'x', { baseHash: loaded }), /Merge/);
  const m3 = require('../electron/core/merge3.cjs'), file = n.history.objectPath(sha(mine)), kept = fs.readFileSync(file);
  fs.rmSync(file);   // a sync program lost it
  assert.equal(m3.pending(n, r), null);
  assert.throws(() => m3.apply(n, r, ['mine']), /nothing to merge|missing/i);
  const v = n.versions().find(x => x.hash === sha(mine));
  assert.throws(() => n.restorable(v.id), /text of this version is missing/);
  assert.throws(() => n.restorable('no-such-id'), /Version not found/);
  assert.equal(n.read(r), theirs);
  fs.writeFileSync(file, kept);   // and brought it back
  assert.equal(m3.pending(n, r).conflicts, 1);
  assert.deepEqual(n.restorable(v.id), { path: r, text: mine, date: v.date });
});
