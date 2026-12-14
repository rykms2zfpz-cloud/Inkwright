// Story memory (HANDOFF Part 3 item 11, ADR 039): chapter summaries roll up into arc summaries (≤600 words) and a
// book summary (≤1200 words), written by the local helper and redone only when what they are made from changed.
// Long serials then give the director a short "story so far" instead of one line per chapter.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const memory = require('../electron/core/memory.cjs');
const pipeline = require('../electron/core/pipeline.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

/** A novel with `n` logged chapters; arcs of 3 chapters each (spans "Chapters 1–3", "Chapters 4–6", …). */
function novelFixture(n = 7, arcs = 3) {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-mem-')));
  const log = [];
  for (let i = 1; i <= n; i++) {
    const rel = `Chapters/Chapter ${String(i).padStart(3, '0')} - C${i}.md`;
    novel.writeRaw(rel, `# C${i}\n\nText of chapter ${i}.`);
    log.push({ number: i, path: rel, title: `C${i}`, words: 3000, summary: `Event of chapter ${i}. Someone changes in ${i}.` });
  }
  novel.store('chapter-log.json', log);
  novel.store('setup.json', { title: 'T', lists: { characters: [], arcs: Array.from({ length: arcs }, (_, k) => ({ name: `Arc ${k + 1} name`, fields: { span: `Chapters ${k * 3 + 1}–${k * 3 + 3}` } })) } });
  return novel;
}

function fakeHelper() {
  const calls = [];
  const summarize = async (/** @type {{ kind: string, text: string, words: number }} */ q) => { calls.push(q); return `Summary of ${q.kind} (${calls.length}). Things happened.`; };
  return { calls, summarize };
}

test('arcs: chapters grouped by the planned arc spans; only arcs the story has moved past are closed', () => {
  const novel = fixture7();
  const arcs = memory.arcs(novel);
  assert.deepEqual(arcs.map(a => [a.arc, a.entries.map(e => e.number), a.closed]), [[1, [1, 2, 3], true], [2, [4, 5, 6], true], [3, [7], false]]);
  assert.equal(arcs[0].name, 'Arc 1 name');
});
function fixture7() { return novelFixture(7); }

test('refresh writes a summary for every closed arc and one for the book, all with the helper', async () => {
  const novel = novelFixture(7);
  const h = fakeHelper();
  const r = await memory.refresh(novel, { summarize: h.summarize });
  assert.deepEqual(h.calls.map(c => c.kind), ['arc', 'arc', 'book']);
  assert.ok(h.calls[0].text.includes('Event of chapter 2'), 'the arc is made from its chapter summaries');
  assert.ok(!h.calls[0].text.includes('Event of chapter 4'), 'and only from its own chapters');
  assert.ok(h.calls[0].words <= memory.ARC_WORDS && h.calls[2].words <= memory.BOOK_WORDS);
  assert.ok(h.calls[2].text.includes('Summary of arc (1)') && h.calls[2].text.includes('Summary of arc (2)'), 'the book is made from the arc summaries');
  assert.equal(r.written, 3);
  const m = memory.load(novel);
  assert.equal(m.arcs['1'].summary, 'Summary of arc (1). Things happened.');
  assert.deepEqual(m.arcs['1'].chapters, [1, 3]);
  assert.equal(m.book.summary, 'Summary of book (3). Things happened.');
});

test('refresh redoes only what changed', async () => {
  const novel = novelFixture(7);
  await memory.refresh(novel, { summarize: fakeHelper().summarize });
  const again = fakeHelper();
  assert.equal((await memory.refresh(novel, { summarize: again.summarize })).written, 0, 'nothing changed: no helper call');
  assert.equal(again.calls.length, 0);
  const log = novel.load('chapter-log.json', []);
  log[4].summary = 'A new thing happens in chapter 5.';
  novel.store('chapter-log.json', log);
  const third = fakeHelper();
  await memory.refresh(novel, { summarize: third.summarize });
  assert.deepEqual(third.calls.map(c => c.kind), ['arc', 'book'], 'arc 2 and the book, not arc 1');
  assert.ok(third.calls[0].text.includes('A new thing happens'));
});

test('a book without a plan uses blocks of 10 chapters as arcs', async () => {
  const novel = novelFixture(23);
  novel.store('setup.json', { title: 'T', lists: { characters: [] } });
  const arcs = memory.arcs(novel);
  assert.deepEqual(arcs.map(a => [a.arc, a.entries.length, a.closed]), [[1, 10, true], [2, 10, true], [3, 3, false]]);
  assert.equal(arcs[0].name, 'Chapters 1–10');
});

test('sexual detail never goes into a saved summary; a summary that quotes an explicit chapter is withheld', async () => {
  const novel = novelFixture(7);
  const scene = 'Mara closed the shutters of the lamp room and turned to Teo while the storm hammered the glass all night long.';
  const rel = novel.chapterPaths()[1];
  novel.writeRaw(rel, `# C2\n\n${scene}`);
  novel.store('inkwright/mature.json', { files: { [rel]: 'sexual' } });
  await memory.refresh(novel, { summarize: async q => (q.kind === 'arc' && q.text.includes('Event of chapter 1')
    ? `They were naked in the tower. ${scene}`
    : 'Plain events. Teo leaves.') });
  const m = memory.load(novel);
  assert.ok(!/naked/i.test(m.arcs['1'].summary), 'the explicit sentence is dropped');
  assert.equal(m.arcs['1'].withheld, true);
  assert.equal(m.arcs['1'].summary, memory.WITHHELD);
  assert.equal(m.arcs['2'].summary, 'Plain events. Teo leaves.');
});

test('explicit chapters reach the helper only through their local summary', async () => {
  const novel = novelFixture(7);
  const rel = novel.chapterPaths()[0];
  novel.store('inkwright/mature.json', { files: { [rel]: 'sexual' } });
  const h = fakeHelper();
  await memory.refresh(novel, { summarize: h.summarize });
  assert.ok(!h.calls[0].text.includes('Event of chapter 1'), 'a card summary of an explicit chapter is not sent');
});

test('summaries are cut to their word limit', async () => {
  const novel = novelFixture(4);
  const long = Array.from({ length: 900 }, (_, i) => `w${i}`).join(' ') + '.';
  await memory.refresh(novel, { summarize: async () => long });
  const words = memory.load(novel).arcs['1'].summary.split(/\s+/).length;
  assert.ok(words <= 601, `${words} words`);
});

test('live check 2026-12-14: a short arc asks for a short summary, so the helper does not pad it with inventions', async () => {
  const novel = novelFixture(4);
  const h = fakeHelper();
  await memory.refresh(novel, { summarize: h.summarize });
  const arc = h.calls.find(c => c.kind === 'arc');
  assert.ok(arc.words < 100 && arc.words >= 60, `${arc.words} words for three two-sentence chapters`);
  const book = h.calls.find(c => c.kind === 'book');
  assert.ok(book.words < 200, `${book.words}`);
});

test('a long arc gets the full 600 words, a long book 1200', async () => {
  const novel = novelFixture(11, 4);
  const long = Array.from({ length: 400 }, (_, i) => `w${i}`).join(' ') + '.';
  novel.store('chapter-log.json', novel.load('chapter-log.json', []).map(e => ({ ...e, summary: long })));
  const h = fakeHelper();
  await memory.refresh(novel, { summarize: async q => { h.calls.push(q); return q.kind === 'arc' ? long + ' ' + long : 'Book.'; } });
  assert.deepEqual(h.calls.map(c => c.words), [600, 600, 600, 1200]);
});

test('the helper is told not to invent and not to think aloud', async () => {
  let req;
  const s = memory.localSummarizer({ host: 'http://127.0.0.1:11434', model: 'qwen3:14b', chat: async (h, o) => { req = o; return 'Done.'; } });
  await s({ kind: 'arc', text: 'Chapter 1 – A: x.', words: 80 });
  assert.equal(req.think, false);
  assert.match(req.messages[0].content, /only what the summaries say/i);
  assert.match(req.messages[0].content, /80 words/);
});

test('a failing helper changes nothing and says why', async () => {
  const novel = novelFixture(7);
  await assert.rejects(memory.refresh(novel, { summarize: async () => { throw new Error('connection refused'); } }), /local helper.*connection refused/i);
  assert.deepEqual(memory.load(novel).arcs, {});
});

test('the director gets closed arcs as one summary each, the current arc chapter by chapter', async () => {
  const novel = novelFixture(7);
  const before = memory.logText(novel, pipeline.chapterLog(novel));
  assert.equal(before, pipeline.compressLog(pipeline.chapterLog(novel)), 'no memory yet: the old chapter log');
  await memory.refresh(novel, { summarize: fakeHelper().summarize });
  const text = memory.logText(novel, pipeline.chapterLog(novel));
  assert.match(text, /Story so far \(the whole book\)/);
  assert.match(text, /Arc 1 – Arc 1 name \(chapters 1–3\): Summary of arc \(1\)/);
  assert.ok(!text.includes('Ch 2 – C2'), 'chapters of a summarized arc are not listed one by one');
  assert.ok(text.includes('Ch 7 – C7'), 'the current arc is');
  assert.ok(text.includes('Ch 6 – C6'), 'and so are the last chapters before it, whatever their arc');
});

test('a stale arc summary is not used: its chapters are listed instead', async () => {
  const novel = novelFixture(7);
  await memory.refresh(novel, { summarize: fakeHelper().summarize });
  const log = novel.load('chapter-log.json', []);
  log[0].summary = 'Changed.';
  novel.store('chapter-log.json', log);
  const text = memory.logText(novel, pipeline.chapterLog(novel));
  assert.ok(!text.includes('Summary of arc (1)'));
  assert.ok(text.includes('Ch 1 – C1'));
});

test('the director sees the story so far through the reference blocks', async () => {
  const novel = novelFixture(7);
  await memory.refresh(novel, { summarize: fakeHelper().summarize });
  const info = pipeline.nextInfo(novel, 'auto');
  const blocks = pipeline.referenceBlocks(novel, info, '');
  const log = blocks.find(b => b.label.startsWith('Chapter log'));
  assert.match(log.text, /Summary of arc \(1\)/);
});
