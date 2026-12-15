// Author's list (2026-12-14; ADR 038): outline every chapter to the end, with what must happen, by Claude or a local model.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const outline = require('../electron/core/outline.cjs');
const director = require('../electron/core/director.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const SETUP = { title: 'The Keeper', values: { 'plan.length': '~25 chapters, 80,000 words' }, lists: { arcs: [
  { name: 'The Wreck', fields: { span: 'Chapters 1–12', goal: 'Mara hides Teo' } },
  { name: 'The Cutter', fields: { span: 'Chapters 13–25', goal: 'The revenue men close in' } },
] } };
function novelFixture() {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-outline-')));
  novel.store('setup.json', SETUP);
  novel.write('Chapters/01 Storm.md', '# Storm\n\nMara watched the sea.');
  novel.store('roadmap.json', { nodes: [], cards: [{ id: 'card-old', title: 'Old card', synopsis: 'from planning', order: 2, origin: 'planning' }] });
  return novel;
}
/** An AI that outlines whatever it is asked for, and records the prompts. */
function fakeAsk() {
  const prompts = [];
  const ask = async o => {
    prompts.push(o);
    const [, a, b] = o.prompt.match(/Outline chapters (\d+) to (\d+)/).map(Number);
    return { chapters: Array.from({ length: b - a + 1 }, (_, i) => ({ number: a + i, title: `T${a + i}`, happens: [`event ${a + i}a`, `event ${a + i}b`], purpose: `why ${a + i}` })) };
  };
  return { ask, prompts };
}

test('the planned length comes from "Total length", else from the last arc', () => {
  assert.equal(outline.plannedChapters(SETUP), 25);
  assert.equal(outline.plannedChapters({ lists: { arcs: [{ fields: { span: 'Ch. 1-40' } }, { fields: { span: '41 to 90' } }] } }), 90);
  assert.equal(outline.plannedChapters({}), null);
});

test('batches follow the arcs, at most ten chapters each, from the next chapter to the end', () => {
  assert.deepEqual(outline.batches(SETUP, 2, 25).map(b => [b.from, b.to]), [[2, 11], [12, 12], [13, 22], [23, 25]]);
  assert.match(outline.batches(SETUP, 13, 25)[0].arc, /The Cutter/);
  assert.deepEqual(outline.batches({}, 1, 23).map(b => [b.from, b.to]), [[1, 10], [11, 20], [21, 23]]);
});

test('every chapter from the next one to the end is outlined, each batch seeing the outline before it; written chapters come from the log; nothing else changes', async () => {
  const novel = novelFixture();
  const f = fakeAsk();
  const o = await outline.generate(novel, { plan: 'PLAN TEXT', setup: SETUP, written: [{ number: 1, title: 'Storm', summary: 'Teo washes ashore.' }], from: 2, total: 25, note: 'slow burn' }, { ask: f.ask, by: 'claude' });
  assert.deepEqual(o.chapters.map(c => c.number), Array.from({ length: 25 }, (_, i) => i + 1));
  assert.deepEqual(o.chapters[0], { number: 1, title: 'Storm', summary: 'Teo washes ashore.', happens: [], purpose: '', written: true });
  assert.deepEqual(o.chapters[1].happens, ['event 2a', 'event 2b']);
  assert.equal(f.prompts.length, 4);
  assert.ok(f.prompts.every(p => p.purpose === 'outline' && p.prompt.includes('PLAN TEXT') && p.prompt.includes('Teo washes ashore') && p.prompt.includes('slow burn')));
  assert.match(f.prompts[1].prompt, /OUTLINE BEFORE THIS PART[\s\S]*11\. T11: Must happen: event 11a/);
  assert.match(f.prompts[3].prompt, /ends the book/);
  assert.ok(!/write (the )?scenes/i.test(f.prompts[0].system.replace('Do not write scenes', '')), 'no scenes are written');
  assert.deepEqual(novel.load('roadmap.json').cards.map(c => c.id), ['card-old']);
  assert.equal(outline.load(novel).follow, false, 'the writers only follow it when the author says so');
});

test('a chapter the AI skipped is kept as a gap with a warning', async () => {
  const novel = novelFixture();
  const ask = async () => ({ chapters: [{ number: 2, title: 'A', happens: ['x'] }] });
  const o = await outline.generate(novel, { setup: {}, from: 2, total: 3 }, { ask, by: 'qwen3:14b' });
  assert.equal(o.chapters.find(c => c.number === 3).title, 'Chapter 3');
  assert.match(o.warnings.join(' '), /Chapter 3/);
  await assert.rejects(outline.generate(novel, { setup: {}, from: 5, total: 3 }, { ask, by: 'x' }), /how many chapters/);
});

test('with "Writers follow this outline" on, the local writer takes chapter N from it; the old cards stay', async () => {
  const novel = novelFixture();
  const f = fakeAsk();
  await outline.generate(novel, { setup: SETUP, written: [{ number: 1, title: 'Storm', summary: 'Teo washes ashore.' }], from: 2, total: 5 }, { ask: f.ask, by: 'claude' });
  outline.edit(novel, 2, { title: 'The Lie', summary: 'Teo lies.', happens: ['Teo lies about the wound', 'Mara pretends to believe him'] });
  assert.equal(director.context(novel).card.title, 'Old card', 'off: the plan cards as before');
  outline.setFollow(novel, true);
  const ctx = director.context(novel);
  assert.equal(ctx.card.title, 'The Lie');
  assert.match(ctx.card.synopsis, /Teo lies. Must happen: Teo lies about the wound; Mara pretends to believe him./);
  assert.match(ctx.guide, /PREVIOUS CHAPTER AS PLANNED \(1\. Storm\): Teo washes ashore/);
  assert.match(ctx.guide, /NEXT CHAPTER AS PLANNED \(3\. T3; set it up, but don't make it happen now\)/);
  assert.deepEqual(novel.load('roadmap.json').cards.map(c => c.id), ['card-old']);
});

test('top-down: the story first, then the arcs from it (the plan\'s arcs kept), then each arc\'s chapters from its summary', async () => {
  const novel = novelFixture();
  const prompts = [];
  const ask = async o => {
    prompts.push(o);
    if (o.schema === outline.SCHEMA) { const [, a, b] = o.prompt.match(/Outline chapters (\d+) to (\d+)/).map(Number); return { chapters: Array.from({ length: b - a + 1 }, (_, i) => ({ number: a + i, title: `T${a + i}`, summary: `S${a + i}`, happens: ['x'] })) }; }
    if (/"arcs"/.test(o.prompt)) return { arcs: [{ name: 'The Wreck', from: 1, to: 12, summary: 'Mara hides Teo.' }, { name: 'The Cutter', from: 14, to: 30, summary: 'The revenue men close in.' }] };
    return { summary: 'Mara hides a smuggler; the cutter comes; she chooses the light.' };
  };
  await assert.rejects(outline.makeArcs(novel, { setup: SETUP, total: 25 }, { ask, by: 'claude' }), /whole story first/);
  await outline.makeStory(novel, { plan: 'PLAN', total: 25 }, { ask, by: 'claude' });
  assert.match(prompts[0].prompt, /25 chapters[\s\S]*whole story/);
  let o = await outline.makeArcs(novel, { plan: 'PLAN', setup: SETUP, total: 25 }, { ask, by: 'claude' });
  assert.match(prompts[1].prompt, /THE WHOLE STORY:\nMara hides a smuggler/);
  assert.match(prompts[1].prompt, /keep these names and chapter spans[\s\S]*The Cutter/);
  assert.deepEqual(o.arcs.map(a => [a.name, a.from, a.to]), [['The Wreck', 1, 12], ['The Cutter', 13, 25]], 'no gaps, ends at the last chapter');
  o = await outline.generate(novel, { plan: 'PLAN', setup: SETUP, from: 2, total: 25, arc: 1 }, { ask, by: 'claude' });
  assert.deepEqual(o.chapters.map(c => c.number), Array.from({ length: 13 }, (_, i) => i + 13), 'only that arc');
  assert.match(prompts.at(-1).prompt, /THE WHOLE STORY \(follow it\)[\s\S]*ARC "The Cutter" \(chapters 13–25\)[\s\S]*The revenue men close in/);
  assert.deepEqual(outline.stale(outline.load(novel)), { arcs: [], chapters: [] });
  outline.setStory(novel, 'A new story.');
  assert.deepEqual(outline.stale(outline.load(novel)).arcs, [0, 1], 'the arcs may be out of date');
  outline.editArc(novel, 1, { summary: 'The cutter sinks.' });
  assert.deepEqual(outline.stale(outline.load(novel)), { arcs: [0], chapters: Array.from({ length: 13 }, (_, i) => i + 13) }, 'an edited arc is the author\'s; its chapters may be out of date');
  outline.edit(novel, 13, { summary: 'Rewritten by hand.' });
  assert.ok(!outline.stale(outline.load(novel)).chapters.includes(13));
});

test('an outline from version 1 (chapters only) still loads; "used" means the writers follow it', () => {
  const novel = novelFixture();
  novel.store(outline.FILE, { version: 1, status: 'used', by: 'claude', total: 3, chapters: [{ number: 2, title: 'Two', happens: ['a'] }] });
  const o = outline.load(novel);
  assert.equal(o.version, 2); assert.equal(o.follow, true); assert.equal(o.story, null); assert.deepEqual(o.arcs, []);
  assert.equal(outline.guide(novel, 2).chapter.title, 'Two');
  assert.equal(outline.guide(novel, 3), null);
});

test('a long serial: 1,500 chapters are kept, not cut to 400; arcs and lengths scale with the book; over the limit is refused', async () => {
  const novel = novelFixture();
  const prompts = [];
  const ask = async o => {
    prompts.push(o);
    if (/"arcs"/.test(o.prompt)) return { arcs: [{ name: 'A', from: 1, to: 100, summary: 'a' }, { name: 'B', from: 101, to: 400, summary: 'b' }] };
    return { summary: 'The story.' };
  };
  let o = await outline.makeStory(novel, { plan: 'PLAN', total: 1500 }, { ask, by: 'claude' });
  assert.equal(o.total, 1500);
  assert.match(prompts[0].prompt, /The book has 1500 chapters[\s\S]*in 1050–2400 words/);
  o = await outline.makeArcs(novel, { plan: 'PLAN', setup: {}, total: 1500 }, { ask, by: 'claude' });
  assert.match(prompts[1].prompt, /Split the 1500 chapters into 10–30 arcs/);
  assert.deepEqual(o.arcs.map(a => [a.from, a.to]), [[1, 100], [101, 1500]], 'the last arc reaches the last chapter');
  assert.equal(outline.plannedChapters({ values: { 'plan.length': '~1,500 chapters' } }), 1500);
  await assert.rejects(outline.makeStory(novel, { total: 6000 }, { ask, by: 'claude' }), /up to 5,000 chapters/);
});
