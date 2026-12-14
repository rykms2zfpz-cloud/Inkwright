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

test('every chapter from the next one to the end is outlined, each batch seeing the outline before it; nothing changes until it is used', async () => {
  const novel = novelFixture();
  const f = fakeAsk();
  const o = await outline.generate(novel, { plan: 'PLAN TEXT', setup: SETUP, written: [{ number: 1, title: 'Storm', summary: 'Teo washes ashore.' }], from: 2, total: 25, note: 'slow burn' }, { ask: f.ask, by: 'claude' });
  assert.deepEqual(o.chapters.map(c => c.number), Array.from({ length: 24 }, (_, i) => i + 2));
  assert.deepEqual(o.chapters[0].happens, ['event 2a', 'event 2b']);
  assert.equal(f.prompts.length, 4);
  assert.ok(f.prompts.every(p => p.purpose === 'outline' && p.prompt.includes('PLAN TEXT') && p.prompt.includes('Teo washes ashore') && p.prompt.includes('slow burn')));
  assert.match(f.prompts[1].prompt, /OUTLINE SO FAR[\s\S]*11\. T11: event 11a/);
  assert.match(f.prompts[3].prompt, /ends the book/);
  assert.ok(!/write (the )?scenes/i.test(f.prompts[0].system.replace('Do not write scenes', '')), 'no scenes are written');
  assert.deepEqual(novel.load('roadmap.json').cards.map(c => c.id), ['card-old']);
  assert.equal(outline.load(novel).status, 'draft');
});

test('a chapter the AI skipped is kept as a gap with a warning', async () => {
  const novel = novelFixture();
  const ask = async () => ({ chapters: [{ number: 2, title: 'A', happens: ['x'] }] });
  const o = await outline.generate(novel, { setup: {}, from: 2, total: 3 }, { ask, by: 'qwen3:14b' });
  assert.equal(o.chapters[1].title, 'Chapter 3');
  assert.match(o.warnings.join(' '), /Chapter 3/);
  await assert.rejects(outline.generate(novel, { setup: {}, from: 5, total: 3 }, { ask, by: 'x' }), /how many chapters/);
});

test('using the outline makes one chapter card per chapter, keeps the old cards, and the local writer follows them', async () => {
  const novel = novelFixture();
  const f = fakeAsk();
  await outline.generate(novel, { setup: SETUP, from: 2, total: 5 }, { ask: f.ask, by: 'claude' });
  outline.edit(novel, 3, { title: 'The Lie', happens: ['Teo lies about the wound', 'Mara pretends to believe him'] });
  const r = outline.apply(novel);
  assert.deepEqual(r, { cards: 4, replaced: 1 });
  const cards = novel.load('roadmap.json').cards;
  assert.deepEqual(cards.map(c => c.order), [2, 3, 4, 5]);
  assert.equal(cards[1].title, 'The Lie');
  assert.match(cards[1].synopsis, /Must happen: Teo lies about the wound; Mara pretends to believe him\./);
  assert.equal(director.context(novel).card.title, 'T2');
  outline.restore(novel);
  assert.deepEqual(novel.load('roadmap.json').cards.map(c => c.id), ['card-old']);
});
