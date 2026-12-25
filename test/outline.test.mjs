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
  f.prompts.splice(0, Infinity, ...f.prompts.filter(p => p.schema === outline.SCHEMA));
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
  assert.match(prompts.filter(p => p.schema === outline.SCHEMA).at(-1).prompt, /THE WHOLE STORY \(follow it\)[\s\S]*ARC "The Cutter" \(chapters 13–25\)[\s\S]*The revenue men close in/);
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

// The author (2026-12-15): the chapter outlines drifted from the Story Bible and the arcs above them.
const isCheck = o => o.schema === outline.CHECK_SCHEMA;
function chaptersFor(o, extra = () => ({})) {
  const [, a, b] = o.prompt.match(/Outline chapters (\d+) to (\d+)/).map(Number);
  return { chapters: Array.from({ length: b - a + 1 }, (_, i) => ({ number: a + i, title: `T${a + i}`, summary: `S${a + i}`, happens: ['x'], ...extra(a + i) })) };
}

test('drift: every level sees the Story Bible as canon, not only the plan', async () => {
  const novel = novelFixture();
  const prompts = [];
  const ask = async o => {
    prompts.push(o);
    if (isCheck(o)) return { conflicts: [] };
    if (o.schema === outline.SCHEMA) return chaptersFor(o);
    if (/"arcs"/.test(o.prompt)) return { arcs: [{ name: 'The Wreck', from: 1, to: 25, summary: 'Mara hides Teo.' }] };
    return { summary: 'The story.' };
  };
  const input = { plan: 'PLAN', bible: 'Mara is 34. Teo has a scar on his left hand.', setup: SETUP, from: 2, total: 12 };
  await outline.makeStory(novel, input, { ask, by: 'claude' });
  await outline.makeArcs(novel, input, { ask, by: 'claude' });
  await outline.generate(novel, input, { ask, by: 'claude' });
  assert.ok(prompts.length >= 3);
  for (const p of prompts) assert.match(p.prompt, /THE STORY BIBLE \(canon[^\n]*\n[\s\S]*Teo has a scar on his left hand/, `${p.schema === outline.SCHEMA ? 'chapters' : 'other'} prompt`);
});

test('drift: a batch late in a long book stays inside the budget and keeps the arc summary right before the task', async () => {
  const novel = novelFixture();
  const chapters = Array.from({ length: 1400 }, (_, i) => ({ number: i + 1, title: `Earlier chapter ${i + 1}`, summary: 'Something happened.', happens: ['a'], purpose: '' }));
  novel.store(outline.FILE, { version: 2, total: 1500, story: { text: 'THE STORY TEXT', rev: 1 }, arcs: [{ name: 'Old', from: 1, to: 1400, summary: 'old', rev: 1 }, { name: 'The Last War', from: 1401, to: 1500, summary: 'ARC SUMMARY: the war ends at the Gate.', rev: 1 }], chapters });
  const prompts = [];
  const ask = async o => { prompts.push(o); return isCheck(o) ? { conflicts: [] } : chaptersFor(o); };
  await outline.generate(novel, { plan: 'P'.repeat(60000), bible: 'B'.repeat(60000), setup: {}, from: 2, total: 1500, arc: 1, budget: 30000 }, { ask, by: 'qwen3:14b' });
  const gen = prompts.filter(p => !isCheck(p));
  assert.equal(gen.length, 10);
  for (const p of gen) {
    assert.ok(p.prompt.length + p.system.length <= 30000, `prompt is ${p.prompt.length} characters`);
    assert.ok(!/Earlier chapter 12\b/.test(p.prompt), 'not every earlier title');
    assert.match(p.prompt, /THE STORY TEXT/);
    assert.match(p.prompt, /ARC SUMMARY: the war ends at the Gate\.[^]*\n\nOutline chapters \d+ to \d+/, 'the arc comes last before the task');
  }
});

test('drift: a check after each batch redoes chapters that contradict the arc or the Story Bible, and flags what is left', async () => {
  const novel = novelFixture();
  const prompts = [];
  let checks = 0;
  const ask = async o => {
    prompts.push(o);
    if (isCheck(o)) {
      checks++;
      if (checks === 1) return { conflicts: [{ number: 3, problem: 'Mara is 19 here; the Story Bible says 34.', fix: 'Make her 34.' }, { number: 4, problem: 'Teo dies, but the arc needs him in chapter 10.', fix: 'He is wounded.' }] };
      if (checks === 2) return { conflicts: [{ number: 4, problem: 'Teo still dies.', fix: 'He is wounded.' }] };
      return { conflicts: [] };
    }
    return chaptersFor(o, n => ({ title: prompts.filter(p => !isCheck(p)).length > 1 ? `Fixed ${n}` : `T${n}` }));
  };
  const o = await outline.generate(novel, { plan: 'PLAN', bible: 'Mara is 34.', setup: SETUP, from: 2, total: 11 }, { ask, by: 'claude' });
  const redo = prompts.filter(p => !isCheck(p))[1];
  assert.match(redo.prompt, /CONTRADICTIONS[\s\S]*Chapter 3: Mara is 19 here; the Story Bible says 34\. Fix: Make her 34\./);
  assert.match(prompts.find(isCheck).prompt, /Mara is 34\.[\s\S]*"number":3/);
  assert.equal(o.chapters.find(c => c.number === 3).title, 'Fixed 3');
  assert.deepEqual(o.chapters.find(c => c.number === 4).flags, ['Teo still dies.']);
  assert.equal(o.chapters.find(c => c.number === 3).flags, undefined);
  const failing = await outline.generate(novelFixture(), { plan: 'PLAN', setup: SETUP, from: 2, total: 5 }, { ask: async q => { if (isCheck(q)) throw new Error('offline'); return chaptersFor(q); }, by: 'claude' });
  assert.deepEqual(failing.chapters.map(c => c.number), [2, 3, 4, 5], 'a failed check does not stop the outline');
});

test('drift: editing a flagged chapter by hand clears its flags', () => {
  const novel = novelFixture();
  novel.store(outline.FILE, { version: 2, total: 3, chapters: [{ number: 2, title: 'Two', happens: ['a'], flags: ['Mara is 19.'] }] });
  assert.equal(outline.edit(novel, 2, { summary: 'Mara, 34, lies.' }).chapters[0].flags, undefined);
});

test('a long book: every level and the outline chat see the early chapters through the story memory, and it goes first when space is short', async () => {
  const chat = require('../electron/core/outlineChat.cjs');
  const written = Array.from({ length: 60 }, (_, i) => ({ number: i + 1, title: `W${i + 1}`, summary: `Written ${i + 1}.` }));
  const earlier = '- Arc 1 – The Wreck (chapters 1–20): EARLY-MEMORY.';
  const plan = 'PLAN-START ' + 'p'.repeat(3000);
  const run = async (/** @type {any} */ extra) => {
    const novel = novelFixture();
    const seen = [];
    const ask = async o => { seen.push(o.prompt); return /Outline chapters/.test(o.prompt) ? { chapters: [] } : { summary: 'S', arcs: [{ name: 'A', from: 1, to: 61, summary: 'x' }], reply: 'ok' }; };
    const input = { plan, setup: {}, written, earlier, from: 61, total: 61, check: false, ...extra };
    await outline.makeStory(novel, input, { ask, by: 'x' });
    await outline.makeArcs(novel, input, { ask, by: 'x' });
    await outline.generate(novel, input, { ask, by: 'x' });
    await chat.send(novel, { target: 'story', message: 'Hi', ...input }, { ask, by: 'x' });
    assert.equal(seen.length, 4);
    return seen;
  };
  for (const p of await run({})) {
    assert.ok(p.includes('EARLY-MEMORY') && p.includes('Written 60.') && p.includes('Written 21.') && !p.includes('Written 20.'));
    assert.ok(p.indexOf('EARLY-MEMORY') < p.indexOf('Written 21.'), 'early before recent');
  }
  // a budget that fits everything except the memory: only the memory goes
  const full = await run({ earlier: '' });
  const budget = Math.max(...full.map(p => p.length)) + 2100;
  for (const p of await run({ earlier: `${'m'.repeat(9000)} EARLY-END`, budget })) {
    assert.ok(p.includes(plan) && p.includes('Written 21.'), 'nothing else was shortened');
    assert.ok(!p.includes('m'.repeat(3000)));
  }
});

test('what the author changes while the AI outlines an arc stays: other chapters, their scenes, and a chapter of the arc itself', async () => {
  const novel = novelFixture(), ch = n => ({ number: n, title: `Old${n}`, summary: `S${n}`, happens: [], purpose: '' });
  outline.save(novel, { version: 2, story: { text: 'Story.', rev: 1 }, arcs: [{ name: 'One', from: 1, to: 3, summary: 'x', rev: 1 }, { name: 'Two', from: 4, to: 6, summary: 'y', rev: 1 }], total: 6,
    chapters: [2, 3, 4, 5, 6].map(ch).map(c => (c.number === 2 ? { ...c, scenes: [{ title: 'Boat' }] } : c)) });
  const f = fakeAsk(); let first = true;
  const ask = async o => {
    if (first) { first = false; outline.edit(novel, 3, { summary: 'MY OWN PLAN' }); require('../electron/core/outlineScenes.cjs').move(novel, { from: 2, index: 0, to: 3 }); outline.edit(novel, 5, { title: 'MY TITLE' }); }
    return f.ask(o);
  };
  const o = await outline.generate(novel, { setup: {}, from: 2, total: 6, arc: 1, check: false }, { ask, by: 'claude' }), of = n => o.chapters.find(c => c.number === n);
  assert.equal(of(3).summary, 'MY OWN PLAN'); assert.deepEqual(of(3).scenes, [{ title: 'Boat' }]); assert.equal(of(2).scenes, undefined);
  assert.equal(of(5).title, 'MY TITLE'); assert.match(o.warnings.join(' '), /Chapter 5.*you changed/);
  assert.notEqual(of(4).title, 'Old4'); assert.notEqual(of(6).title, 'Old6');
});
