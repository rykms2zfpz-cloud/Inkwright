// "Only point out, never rewrite" (ADR 163) holds on every way into a chapter, and the notes desk changes planning files only.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createNovel } = require('../electron/core/novel.cjs'), notes = require('../electron/core/notes.cjs'), review = require('../electron/core/agentReview.cjs'), lint = require('../electron/core/lint.cjs'), style = require('../electron/core/style.cjs');

const ONE = 'Chapters/01 Arrival.md', TEXT = '# Arrival\n\nMara counted the boats twice before she spoke to him.\n';
const make = () => { const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'ink-point-'))); n.write(ONE, TEXT); n.write('Story Bible.md', '# Story Bible\n\nMara is nine and twenty.\n'); return n; };
const run = (n, change) => { const w = review.prepare(n, null); change((rel, text) => (text == null ? fs.rmSync(path.join(w.dir, rel)) : fs.writeFileSync(path.join(w.dir, rel), text)), w); return w; };

test('a card of the notes desk that would rewrite a chapter becomes a note on the passage', () => {
  const n = make();
  assert.deepEqual(notes.tame(n, { kind: 'edit', file: 'chapters\\01 arrival.md', find: 'Mara counted', text: 'Mara counted slowly', why: 'pace' }), { kind: 'chapterNote', file: ONE, find: 'Mara counted', text: 'Suggested instead: Mara counted slowly', why: 'pace' });
  assert.equal(notes.tame(n, { kind: 'edit', file: 'Story Bible.md', text: 'x', why: '' }).kind, 'edit');
  for (const file of [ONE, `./${ONE}`, 'Story Bible.md']) {   // cards from before, and a file typed into the card
    n.store('notes-desk.json', { proposals: [{ id: 'a', status: 'open', kind: 'edit', file, find: 'Mara', text: 'Teo', why: 'x' }] });
    if (file === 'Story Bible.md') notes.applyProposal(n, 'a'); else assert.throws(() => notes.applyProposal(n, 'a'), /planning files/);
  }
  assert.equal(n.read(ONE), TEXT); assert.match(n.read('Story Bible.md'), /Teo is nine/);
});

test('an agent run from before the switch was turned on: its changes to chapters can only be rejected', async () => {
  const n = make();
  review.collect(n, run(n, put => { put(ONE, TEXT.replace('twice', 'once')); put('Story Bible.md', '# Story Bible\n\nMara is thirty.\n'); }), { prompt: 'x', summary: 'y' });
  await assert.rejects(review.decideAll(n, 'accept', { chaptersStay: true }), /Only point out/);
  assert.equal(n.read(ONE), TEXT);
  const c = review.state(n).changes.find(x => x.path === ONE);
  await review.decide(n, c.id, 'reject', { chaptersStay: true }); await review.decideAll(n, 'accept', { chaptersStay: true });
  assert.match(n.read('Story Bible.md'), /thirty/);
});

test('a chapter the agent renamed is not offered as a second one', () => {
  const n = make();
  const r = review.collect(n, run(n, put => { put(ONE, null); put('Chapters/01 The Boats.md', TEXT.replace('# Arrival', '# The Boats')); }), { prompt: 'x', summary: 'y', chaptersStay: true });
  assert.deepEqual([r.changes.length, r.kept], [0, 1]);
});

test('system windows are no prose: no hints because of their words, their dashes or their class names', () => {
  const n = make(), box = '┌──────────┐\n│ Strength — 12 │\n│ Endurance — 9 │\n│ Class — Sage │\n└──────────┘\n', text = `# A\n\n${box}\nHer strength had grown, and with it her endurance on the long road.\n`;
  assert.deepEqual(style.run(n, text, { only: ['echo'] }).map(f => f.excerpt), []);
  assert.deepEqual(lint.check(text, 0).map(i => i.rule), []);
  const bad = lint.check(`${text}\nSage came in.\n`, 0).find(i => i.rule === 'banned name');
  assert.match(bad.excerpt, /Sage came in/); assert.equal(bad.index, `${text}\n`.length, 'the place is still the one in the chapter');
});
