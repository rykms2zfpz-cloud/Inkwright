// ADR 033: Claude agent runs work on a copy and go through review (AGENTS.md rule 1). No real Claude here: the
// "agent" is a function that edits the copy the way Claude's file tools would.
import { test } from 'vitest';
import { createRequire } from 'node:module';
import { diffBlocks, diffCount } from '../src/diff.js';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createNovel } = require('../electron/core/novel.cjs');
const guard = require('../electron/ai/guard.cjs');
const review = require('../electron/core/agentReview.cjs');
const prov = require('../electron/core/provenance.cjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-agentrv-'));
const EXPLICIT = 'Her breath caught as he traced the line of her collarbone, slow and certain, and she pulled him closer in the dark of the cabin while the storm hammered the shutters outside.';

function novel() {
  const n = createNovel(tmp(), 'Agent');
  const a = n.nextChapterPath('A'); n.write(a, '# A\n\nTobin walked to the harbour.\n');
  const b = n.nextChapterPath('B'); n.write(b, '# B\n\nTobin slept.\n');
  // a file Inkwright never saved: its original must survive a rejected or accepted change
  fs.writeFileSync(n.abs('Story Bible.md'), '# Story Bible\n\nTobin: a courier.\n');
  return { n, a, b, base: tmp() };
}
const inCopy = (/** @type {any} */ work, /** @type {string} */ rel) => path.join(work.dir, ...rel.split('/'));

test('the agent works on a copy: the novel folder is unchanged until a change is accepted', () => {
  const { n, a, base } = novel();
  const work = review.prepare(n, null, base);
  assert.notEqual(work.dir, n.root);
  fs.writeFileSync(inCopy(work, a), '# A\n\nTomas walked to the harbour.\n');
  const r = review.collect(n, work, { prompt: 'rename Tobin to Tomas', summary: 'Renamed in one chapter.' });
  assert.equal(r.changes.length, 1);
  assert.equal(n.read(a), '# A\n\nTobin walked to the harbour.\n', 'nothing reached the novel yet');
  assert.ok(!fs.existsSync(work.dir), 'the copy is removed');
  review.decide(n, r.changes[0].id, 'accept');
  assert.equal(n.read(a), '# A\n\nTomas walked to the harbour.\n');
  assert.ok(n.versions().some(v => v.path === a && v.summary.includes('Claude agent')), 'a history step');
});

test('rejecting keeps the original, also for a file Inkwright never saved', () => {
  const { n, base } = novel();
  const work = review.prepare(n, null, base);
  fs.writeFileSync(inCopy(work, 'Story Bible.md'), '# Story Bible\n\nTomas: a courier.\n');
  const r = review.collect(n, work, { prompt: 'p', summary: '' });
  review.decide(n, r.changes[0].id, 'reject');
  assert.equal(n.read('Story Bible.md'), '# Story Bible\n\nTobin: a courier.\n');
  assert.equal(review.open(n), null);
});

test('accepting a change to a never-saved file records its original first (it can be restored)', () => {
  const { n, base } = novel();
  const work = review.prepare(n, null, base);
  fs.writeFileSync(inCopy(work, 'Story Bible.md'), '# Story Bible\n\nTomas: a courier.\n');
  const r = review.collect(n, work, { prompt: 'p', summary: '' });
  review.decide(n, r.changes[0].id, 'accept');
  const steps = n.versions().filter(v => v.path === 'Story Bible.md');
  assert.equal(n.versionText(steps[0]), '# Story Bible\n\nTobin: a courier.\n');
  assert.equal(n.versionText(steps.at(-1)), '# Story Bible\n\nTomas: a courier.\n');
});

test('accepted agent text counts as AI in provenance', () => {
  const { n, b, base } = novel();
  const work = review.prepare(n, null, base);
  fs.writeFileSync(inCopy(work, b), '# B\n\nTobin slept. The storm broke over the harbour before dawn and woke the whole street.\n');
  const r = review.collect(n, work, { prompt: 'p', summary: '' });
  review.decide(n, r.changes[0].id, 'accept');
  const s = prov.share(n, b);
  // the tracker decides generated vs. edited (ADR 008); before ADR 033 agent text wasn't counted at all
  assert.ok(s.aiShare + s.assisted > 0.5, `AI share ${s.aiShare}, assisted ${s.assisted}`);
  assert.deepEqual(s.models, ['claude']);
});

test('new files are added on accept; removed files move to Deleted, never vanish', () => {
  const { n, b, base } = novel();
  const work = review.prepare(n, null, base);
  fs.writeFileSync(inCopy(work, 'Glossary.md'), '# Glossary\n');
  fs.unlinkSync(inCopy(work, b));
  const r = review.collect(n, work, { prompt: 'p', summary: '' });
  assert.deepEqual(r.changes.map(c => c.status).sort(), ['added', 'removed']);
  review.decideAll(n, 'accept');
  assert.equal(n.read('Glossary.md'), '# Glossary\n');
  assert.ok(!n.exists(b));
  assert.ok(n.allMarkdown().some(p => p.startsWith('Reference Material/Deleted/')));
});

test('an edit the author made while the agent worked is never overwritten', () => {
  const { n, a, base } = novel();
  const work = review.prepare(n, null, base);
  fs.writeFileSync(inCopy(work, a), '# A\n\nTomas walked.\n');
  const r = review.collect(n, work, { prompt: 'p', summary: '' });
  n.write(a, '# A\n\nTobin walked to the harbour at night.\n');
  assert.throws(() => review.decide(n, r.changes[0].id, 'accept'), e => e.code === 'AGENT_REVIEW_STALE');
  assert.equal(n.read(a), '# A\n\nTobin walked to the harbour at night.\n');
});

test('a new run waits until the last review is decided', () => {
  const { n, a, base } = novel();
  const work = review.prepare(n, null, base);
  fs.writeFileSync(inCopy(work, a), 'x');
  review.collect(n, work, { prompt: 'p', summary: '' });
  assert.throws(() => review.prepare(n, null, base), e => e.code === 'AGENT_REVIEW_OPEN');
  review.decideAll(n, 'reject');
  review.discard(review.prepare(n, null, base));
});

test('explicit chapters (and files carrying their text) are never copied, and never overwritten', () => {
  const { n, base } = novel();
  const hot = n.nextChapterPath('Hot'); n.write(hot, `# Hot\n\n${EXPLICIT}\n`);
  guard.setLevel(n, hot, 'sexual');
  fs.writeFileSync(n.abs('Reference Material/notes.md'), `Quote: ${EXPLICIT}`);
  const work = review.prepare(n, guard.Firewall.forNovel(n), base);
  assert.ok(!fs.existsSync(inCopy(work, hot)));
  assert.ok(!fs.existsSync(inCopy(work, 'Reference Material/notes.md')));
  fs.mkdirSync(path.dirname(inCopy(work, hot)), { recursive: true });
  fs.writeFileSync(inCopy(work, hot), 'overwritten');
  const r = review.collect(n, work, { prompt: 'p', summary: '' });
  assert.equal(r.changes.length, 0, 'a file the agent was not shown is not offered as a change');
});

test('copies left by a crash are swept after a day', () => {
  const base = tmp();
  const old = path.join(base, `${review.PREFIX}old`); fs.mkdirSync(old);
  const t = (Date.now() - 2 * 86400000) / 1000; fs.utimesSync(old, t, t);
  const { n } = novel();
  review.discard(review.prepare(n, null, base));
  assert.ok(!fs.existsSync(old));
});

test('diff: paragraphs, then words inside a changed paragraph', () => {
  const blocks = diffBlocks('One.\nTobin walked to the harbour.\nThree.', 'One.\nTomas walked to the harbour.\nThree.\nFour.');
  assert.deepEqual(blocks.map(b => b.kind), ['same', 'changed', 'same', 'added']);
  const parts = blocks[1].parts;
  assert.equal(parts.filter(p => p.op !== '+').map(p => p.t).join(''), 'Tobin walked to the harbour.');
  assert.equal(parts.filter(p => p.op !== '-').map(p => p.t).join(''), 'Tomas walked to the harbour.');
  assert.deepEqual(diffCount(blocks), { added: 2, removed: 1 });
});

test('diff: a whole chapter stays fast', () => {
  const para = i => `Paragraph ${i} has some words in it that repeat for a while and then stop.`;
  const a = Array.from({ length: 400 }, (_, i) => para(i)).join('\n');
  const b = a.replace('Paragraph 200 has', 'Paragraph 200 now has');
  const t = Date.now();
  const blocks = diffBlocks(a, b);
  assert.ok(Date.now() - t < 1000);
  assert.equal(blocks.filter(x => x.kind === 'changed').length, 1);
});
