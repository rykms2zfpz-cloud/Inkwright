// The author (2026-12-15): a chat to direct the outline of the whole story, an arc or an arc's chapters by talking to
// the AI that works the outline out (ADR 054). Nothing changes until the author applies a proposed change.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const outline = require('../electron/core/outline.cjs');
const chat = require('../electron/core/outlineChat.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

function novelFixture() {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-ochat-')));
  novel.store(outline.FILE, { version: 2, total: 25, story: { text: 'Mara hides a smuggler; the cutter comes.', rev: 1 },
    arcs: [{ name: 'The Wreck', from: 1, to: 12, summary: 'Mara hides Teo.', rev: 1, basedOn: 1 }, { name: 'The Cutter', from: 13, to: 25, summary: 'The revenue men close in.', rev: 1, basedOn: 1 }],
    chapters: Array.from({ length: 25 }, (_, i) => ({ number: i + 1, title: `T${i + 1}`, summary: `S${i + 1}`, happens: ['x'], purpose: '', arc: i < 12 ? 'The Wreck' : 'The Cutter', basedOn: 1, ...(i === 13 ? { flags: ['Mara is 19.'] } : {}) })) });
  return novel;
}
const base = { plan: 'PLAN', bible: 'Mara is 34. Teo has a scar.', budget: 400000 };

test('talking about an arc: the AI sees canon, the arc, the story and the conversation; nothing changes until applied', async () => {
  const novel = novelFixture();
  const prompts = [];
  const answers = [
    { reply: 'Should Teo betray her at the midpoint, or stay loyal under pressure?', proposal: null },
    { reply: 'Here is the arc with the betrayal at chapter 18.', proposal: { arc: { name: 'The Cutter', from: 13, to: 25, summary: 'Teo sells Mara to the revenue men at chapter 18; she escapes and sinks the cutter.' } } },
  ];
  const ask = async o => { prompts.push(o); return answers.shift(); };
  let t = await chat.send(novel, { ...base, target: 'arc:1', message: 'This arc is too slow. More betrayal.' }, { ask, by: 'claude' });
  assert.deepEqual(t.map(m => m.role), ['author', 'ai']);
  assert.equal(t[1].proposal, undefined);
  t = await chat.send(novel, { ...base, target: 'arc:1', message: 'Betrayal, at the midpoint.' }, { ask, by: 'claude' });
  const p = prompts[1];
  assert.equal(p.purpose, 'outline');
  assert.match(p.prompt, /THE STORY BIBLE \(canon[\s\S]*Mara is 34/);
  assert.match(p.prompt, /THE WHOLE STORY[\s\S]*Mara hides a smuggler/);
  assert.match(p.prompt, /"The Cutter" \(chapters 13–25\)[\s\S]*The revenue men close in/);
  assert.match(p.prompt, /THE CONVERSATION SO FAR[\s\S]*Author: This arc is too slow[\s\S]*You: Should Teo betray her[\s\S]*THE AUTHOR NOW SAYS:\nBetrayal, at the midpoint\./);
  assert.equal(outline.load(novel).arcs[1].summary, 'The revenue men close in.', 'not applied yet');
  const id = t.at(-1).id;
  assert.ok(t.at(-1).proposal.arc);
  const o = chat.apply(novel, 'arc:1', id);
  assert.match(o.arcs[1].summary, /Teo sells Mara/);
  assert.equal(o.arcs[1].edited, true);
  assert.ok(outline.stale(o).chapters.includes(13), 'its chapters may be out of date now');
  assert.equal(chat.thread(novel, 'arc:1').at(-1).applied, true);
  assert.throws(() => chat.apply(novel, 'arc:1', id), /already applied/);
  assert.throws(() => chat.apply(novel, 'arc:1', t[1].id), /no change to apply/);
});

test('talking about an arc\'s chapters: only that arc\'s chapters can change, and a hand-fixed chapter loses its flags', async () => {
  const novel = novelFixture();
  const ask = async () => ({ reply: 'Two chapters changed.', proposal: { chapters: [
    { number: 14, title: 'The Price', summary: 'Mara, 34, pays the boatman.', happens: ['Mara pays', 'Teo watches'], purpose: 'Shows her cost.' },
    { number: 3, title: 'Not in this arc', summary: 'x', happens: [] },
  ] } });
  const t = await chat.send(novel, { ...base, target: 'chapters:1', message: 'Fix chapter 14, she is 34.' }, { ask, by: 'qwen3:14b' });
  assert.deepEqual(t.at(-1).proposal.chapters.map(c => c.number), [14], 'chapter 3 is outside the arc');
  const o = chat.apply(novel, 'chapters:1', t.at(-1).id);
  const c = o.chapters.find(x => x.number === 14);
  assert.equal(c.title, 'The Price'); assert.equal(c.edited, true); assert.equal(c.flags, undefined);
  assert.equal(o.chapters.find(x => x.number === 3).title, 'T3');
});

test('talking about the whole story: applying it marks the arcs as possibly out of date', async () => {
  const novel = novelFixture();
  const ask = async o => { assert.match(o.prompt, /THE WHOLE STORY[\s\S]*Mara hides a smuggler/); return { reply: 'Done.', proposal: { story: 'Mara hides a smuggler, falls for him, and burns the light to save him.' } }; };
  const t = await chat.send(novel, { ...base, target: 'story', message: 'Give it a tragic ending.' }, { ask, by: 'claude' });
  const o = chat.apply(novel, 'story', t.at(-1).id);
  assert.match(o.story.text, /burns the light/);
  assert.deepEqual(outline.stale(o).arcs, [0, 1]);
});

test('each part has its own conversation; only the last 12 messages go to the AI; it can be cleared; unknown parts are refused', async () => {
  const novel = novelFixture();
  const prompts = [];
  const ask = async o => { prompts.push(o.prompt); return { reply: `r${prompts.length}` }; };
  for (let i = 1; i <= 8; i++) await chat.send(novel, { ...base, target: 'arc:0', message: `m${i}` }, { ask, by: 'claude' });
  assert.equal(chat.thread(novel, 'arc:0').length, 16);
  assert.deepEqual(chat.thread(novel, 'arc:1'), []);
  assert.ok(!/Author: m1\n/.test(prompts.at(-1)) && /Author: m2\n/.test(prompts.at(-1)), 'm1 dropped, m2 kept');
  chat.clear(novel, 'arc:0');
  assert.deepEqual(chat.thread(novel, 'arc:0'), []);
  await assert.rejects(chat.send(novel, { ...base, target: 'arc:9', message: 'x' }, { ask, by: 'claude' }), /no arc/);
  await assert.rejects(chat.send(novel, { ...base, target: 'story', message: '  ' }, { ask, by: 'claude' }), /Write something/);
  const fresh = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-ochat-')));
  await assert.rejects(chat.send(fresh, { ...base, target: 'arc:0', message: 'x' }, { ask, by: 'claude' }), /no arc/);
  const t = await chat.send(fresh, { ...base, target: 'story', message: 'Help me find the story.' }, { ask: async () => ({ reply: 'Here is a start.', proposal: { story: 'A keeper and a smuggler.' } }), by: 'claude' });
  assert.equal(chat.apply(fresh, 'story', t.at(-1).id).story.text, 'A keeper and a smuggler.', 'the story can be talked out before any outline exists');
});
