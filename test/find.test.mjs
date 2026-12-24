// S3 (ADR 133): find words in the text of the whole novel, from Ctrl+K. Nothing is stored; every search reads the files.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { find, pattern } = require('../electron/core/find.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

function novelWith(files) {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-find-')));
  for (const [rel, text] of Object.entries(files)) novel.write(rel, text);
  return novel;
}
const line = h => `${h.before}[${h.hit}]${h.after}`;

test('finds words in chapters and notes, chapters first and in order, with the text around them', async () => {
  const novel = novelWith({ 'Chapters/02 Tide.md': '# Low Tide\n\nHe wore a glove.\n\nThe glove was wet.', 'Chapters/01 Storm.md': '# Storm\n\nA GLOVE lay there.', 'Reference Material/Things.md': 'The glove: leather.' });
  const r = await find(novel, 'glove');
  assert.deepEqual(r.hits.map(h => [h.path, h.nth]), [['Chapters/01 Storm.md', 0], ['Chapters/02 Tide.md', 0], ['Chapters/02 Tide.md', 1], ['Reference Material/Things.md', 0]]);
  assert.deepEqual(r.hits.map(h => h.title), ['Storm', 'Low Tide', 'Low Tide', 'Things']);
  assert.equal(line(r.hits[2]), 'The [glove] was wet.');
  assert.deepEqual([r.total, r.files], [4, 3]);
});

test('the author types plain text: curly quotes, dashes, Markdown and a line break in the file do not matter', async () => {
  const novel = novelWith({ 'Chapters/01 A.md': '# A\n\nShe didn’t take the *wet*  glove—ever.\n\nXae\'lith (the old one) said “no.”\nNever again.' });
  for (const q of ["didn't take", 'the wet glove', 'glove-ever', 'xae’lith (the', '"no."', '"no." never']) assert.equal((await find(novel, q)).total, 1, q);
  assert.equal((await find(novel, 'ever. xae')).total, 0, 'not across two paragraphs');
  assert.equal((await find(novel, 'a.*b')).total, 0, 'never read as a pattern');
});

test('without the exact words, paragraphs that have all of them are shown', async () => {
  const novel = novelWith({ 'Chapters/01 A.md': '# A\n\nMara sat down.\n\nThe lamp was out, and Mara had no glove.\n\nA lamp.' });
  const r = await find(novel, 'mara glove');
  assert.equal(r.words, true); assert.equal(r.total, 1);
  assert.equal(line(r.hits[0]), 'The lamp was out, and [Mara] had no glove.');
  assert.equal(r.hits[0].nth, 1, 'the second place where one of the words stands');
  assert.equal([...novel.read('Chapters/01 A.md').matchAll(new RegExp(r.pattern, 'giu'))][r.hits[0].nth][0], 'Mara');
});

test('too short, empty and unknown: no hits, no error; long results are cut but counted', async () => {
  const novel = novelWith({ 'Chapters/01 A.md': `# A\n\n${'lamp '.repeat(500)}` });
  for (const q of ['', '  ', 'la', 'zebra', null]) assert.deepEqual((await find(novel, q)).hits, []);
  const r = await find(novel, 'lamp', { limit: 20 });
  assert.equal(r.hits.length, 20); assert.equal(r.total, 500);
  assert.ok(r.hits[10].before.length <= 60 && r.hits[10].after.length <= 120);
});

test('a newer search stops the older one', async () => {
  const novel = novelWith({ 'Chapters/01 A.md': 'lamp', 'Chapters/02 B.md': 'lamp' });
  assert.equal(await find(novel, 'lamp', { stale: () => true }), null);
});

test('nothing in the novel is changed by searching', async () => {
  const novel = novelWith({ 'Chapters/01 A.md': 'lamp' });
  const all = () => fs.readdirSync(novel.root, { recursive: true }).map(String).sort();
  const before = all(); await find(novel, 'lamp'); assert.deepEqual(all(), before);
  assert.equal(pattern('   '), '');
});

test('names are found without their accents and apostrophes', async () => {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-accent-')), 'Accents'), rel = n.nextChapterPath('A');
  n.write(rel, '# A\n\nThe café was dark. Xae’lith met Seño\u0301r Ærik O\u0308zil. Dont go. Tide and time.\n');
  const total = async (/** @type {string} */ q) => (await find(n, q)).total;
  for (const q of ['cafe', 'café', 'CAFÉ', 'cafe\u0301', 'Xaelith', "Xae'lith", 'xae’lith met', 'senor', 'señor', 'Ozil']) assert.equal(await total(q), 1, q);
  assert.equal(await total("don't"), 1);
  assert.equal(await total('tıde'), 0);
  const r = await find(n, 'cafe was');
  assert.equal([...n.read(rel).matchAll(new RegExp(r.pattern, 'giu'))][r.hits[0].nth][0], 'café was');   // the editor jumps to it with the same pattern
  n.write(rel, 'We’ll go. All is well. She’d been in the shed.');
  assert.deepEqual([await total('well'), await total('shed'), await total("we'll")], [1, 1, 2]);   // typed with the apostrophe, both forms count
});
