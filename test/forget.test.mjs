// ADR 046: deleting chapters leaves things behind; the Write next panel says so, and "Forget the deleted chapters"
// removes what came from them while keeping what the author and the planning session made.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const forget = require('../electron/core/forget.cjs');
const pipeline = require('../electron/core/pipeline.cjs');
const outline = require('../electron/core/outline.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const SETUP = { title: 'Keeper', lists: {
  chapters: [{ name: 'Chapter 1', fields: { purpose: 'Storm' } }, { name: 'Chapter 2', fields: { purpose: 'Lie' } }, { name: 'Chapter 3', fields: { purpose: 'Plan' } }],
  tracked: [{ name: 'Gold', fields: { who: 'Mara', start: '10' } }] } };

/** A novel that had 3 chapters written (log, roadmap, ledger, continuity, memory), two of which were then deleted. */
function deleted(keep = 1) {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-forget-')), 'Keeper');
  n.store('setup.json', SETUP);
  const paths = [1, 2, 3].map(i => n.nextChapterPath(`C${i}`)).map((p, i) => { n.write(p, `# C${i + 1}\n\nText ${i + 1}.`); return p; });
  n.store('chapter-log.json', paths.map((p, i) => ({ number: i + 1, path: p, title: `C${i + 1}`, summary: `S${i + 1}` })));
  n.store('roadmap.json', { version: 1, nodes: [
    { id: 'ev-1', kind: 'event', title: 'Storm', chapter: paths[0] },
    { id: 'ev-3', kind: 'event', title: 'Cutter', chapter: paths[2] },
    { id: 'ch-ilse', kind: 'character', title: 'Ilse', chapter: paths[1], origin: 'claude', proposed: true },
    { id: 'mine', kind: 'lore', title: 'The light', chapter: paths[2], origin: 'author' },
    { id: 'pl-mara', kind: 'character', title: 'Mara', origin: 'planning' },
  ], links: [{ id: 'l1', from: 'ev-1', to: 'ev-3', kind: 'causes' }], mapped: Object.fromEntries(paths.map(p => [p, 'x'])), cards: [] });
  n.store('ledger.json', { current: { Mara: { Gold: 31 } }, perChapter: [1, 2, 3].map(i => ({ chapter: `Ch ${i}`, changes: '' })), items: [{ who: 'Mara', item: 'Key', chapter: 'Ch 3' }] });
  n.store('inkwright/continuity.json', { version: 2, main: null, entities: { mara: { gold: 31 } }, rules: { stats: {} }, days: { 1: 1, 3: 4 }, snapshots: { 1: { mara: { gold: 12 } }, 3: { mara: { gold: 31 } } }, diffs: [{ chapter: 1 }, { chapter: 3 }] });
  n.store('inkwright/memory.json', { arcs: { 1: { chapters: [1, 3], summary: 'x' } }, book: { summary: 'y' } });
  for (const p of paths.slice(keep)) fs.unlinkSync(path.join(n.root, p));
  return { n, paths };
}

test('Write next says when the log and the plan cards don’t match the book', () => {
  const { n } = deleted(0);
  n.store('roadmap.json', { ...n.load('roadmap.json'), cards: [{ id: 'c3', title: 'Chapter 3', order: 3 }] });
  const info = pipeline.nextInfo(n, 'auto');
  assert.equal(info.label, 'Chapter 1');
  assert.match(info.notes.join(' '), /next card left in your chapter plan is “Chapter 3”, but the book has 0 chapters, so this is chapter 1/);
  assert.match(info.notes.join(' '), /chapter log lists 3 chapters, but the book has 0 chapter files: 3 entries/);
  assert.equal(info.stale, 3);
});

test('forgetting the deleted chapters: what came from them goes, the author’s and the plan’s stay, the plan cards come back', () => {
  const { n, paths } = deleted(1);
  const p = forget.plan(n);
  assert.deepEqual(p.chapters.map(c => c.number), [2, 3]);
  assert.equal(p.keep, 1); assert.equal(p.log, 2); assert.equal(p.roadmap, 2); assert.equal(p.untied, 1);
  forget.apply(n);
  assert.deepEqual(n.load('chapter-log.json').map(e => e.number), [1]);
  const map = n.load('roadmap.json');
  assert.deepEqual(map.nodes.map(x => x.id), ['ev-1', 'mine', 'pl-mara']);
  assert.equal(map.nodes.find(x => x.id === 'mine').chapter, null, 'the author’s entry is kept, untied');
  assert.deepEqual(map.links, [], 'links to removed entries go');
  assert.deepEqual(Object.keys(map.mapped), [paths[0]]);
  assert.deepEqual(map.cards.map(c => c.title), ['Chapter 2', 'Chapter 3'], 'the cards the deleted chapters used up');
  assert.deepEqual(pipeline.nextInfo(n, 'auto').card.title, 'Chapter 2');
  const ledger = n.load('ledger.json');
  assert.deepEqual(ledger.perChapter.map(x => x.chapter), ['Ch 1']); assert.deepEqual(ledger.items, []);
  const cont = n.load('inkwright/continuity.json');
  assert.deepEqual(cont.entities, { mara: { gold: 12 } }, 'back to the snapshot after chapter 1');
  assert.deepEqual(Object.keys(cont.snapshots), ['1']); assert.deepEqual(cont.diffs, [{ chapter: 1 }]);
  assert.deepEqual(n.load('inkwright/memory.json'), { arcs: {}, book: null });
  assert.equal(forget.plan(n).log, 0, 'nothing left to forget');
});

test('with every chapter deleted, the ledger starts again from the plan’s starting numbers', () => {
  const { n } = deleted(0);
  forget.apply(n);
  assert.deepEqual(n.load('ledger.json').current, { Mara: { Gold: 10 } });
  assert.deepEqual(n.load('inkwright/continuity.json').entities, {});
  assert.deepEqual(n.load('roadmap.json').cards.map(c => c.title), ['Chapter 1', 'Chapter 2', 'Chapter 3']);
});

test('Write next and the Claude writer take chapter N from the story outline when it is on', () => {
  const { n } = deleted(1);
  forget.apply(n);
  n.store(outline.FILE, { version: 2, follow: true, total: 3, story: { text: 'The whole story.', rev: 1 }, arcs: [{ name: 'Wreck', from: 1, to: 3, summary: 'Arc text.', rev: 1 }],
    chapters: [{ number: 1, title: 'Storm', summary: 'S1', written: true }, { number: 2, title: 'The Lie', summary: 'Teo lies.', happens: ['the lie'] }, { number: 3, title: 'Cutter', summary: 'It comes.', happens: [] }] });
  const info = pipeline.nextInfo(n, 'auto');
  assert.equal(info.card.title, 'The Lie'); assert.equal(info.card.outline, true);
  assert.equal(info.reason, 'Story outline, chapter 2: The Lie.');
  assert.deepEqual(info.notes, []);
});

test('the Claude writer’s brief carries the outline: the story, the arc, chapters before and after, and how to use it', () => {
  const { n } = deleted(1);
  forget.apply(n);
  n.store(outline.FILE, { version: 2, follow: true, total: 3, story: { text: 'The whole story.', rev: 1 }, arcs: [{ name: 'Wreck', from: 1, to: 3, summary: 'Arc text.', rev: 1 }],
    chapters: [{ number: 1, title: 'Storm', summary: 'S1', written: true }, { number: 2, title: 'The Lie', summary: 'Teo lies.', happens: ['the lie'] }, { number: 3, title: 'Cutter', summary: 'It comes.', happens: [] }] });
  const b = pipeline.chapterBrief(pipeline.nextInfo(n, 'auto'), [2000, 3000], '', '');
  assert.match(b, /THE WHOLE STORY[\s\S]*The whole story\.[\s\S]*THIS ARC: "Wreck"[\s\S]*PREVIOUS CHAPTER AS PLANNED \(1\. Storm\)[\s\S]*THIS CHAPTER AS PLANNED \(2\. The Lie\): Teo lies\. Must happen: the lie\.[\s\S]*NEXT CHAPTER AS PLANNED \(3\. Cutter/);
  assert.match(b, /Make everything THIS CHAPTER AS PLANNED says must happen, happen in this chapter/);
  assert.doesNotMatch(b, /plan card/);
});
