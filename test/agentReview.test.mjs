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

test('the agent works on a copy: the novel folder is unchanged until a change is accepted', async () => {
  const { n, a, base } = novel();
  const work = review.prepare(n, null, base);
  assert.notEqual(work.dir, n.root);
  fs.writeFileSync(inCopy(work, a), '# A\n\nTomas walked to the harbour.\n');
  const r = review.collect(n, work, { prompt: 'rename Tobin to Tomas', summary: 'Renamed in one chapter.' });
  assert.equal(r.changes.length, 1);
  assert.equal(n.read(a), '# A\n\nTobin walked to the harbour.\n', 'nothing reached the novel yet');
  assert.ok(!fs.existsSync(work.dir), 'the copy is removed');
  await review.decide(n, r.changes[0].id, 'accept');
  assert.equal(n.read(a), '# A\n\nTomas walked to the harbour.\n');
  assert.ok(n.versions().some(v => v.path === a && v.summary.includes('Claude agent')), 'a history step');
});

test('rejecting keeps the original, also for a file Inkwright never saved', async () => {
  const { n, base } = novel();
  const work = review.prepare(n, null, base);
  fs.writeFileSync(inCopy(work, 'Story Bible.md'), '# Story Bible\n\nTomas: a courier.\n');
  const r = review.collect(n, work, { prompt: 'p', summary: '' });
  await review.decide(n, r.changes[0].id, 'reject');
  assert.equal(n.read('Story Bible.md'), '# Story Bible\n\nTobin: a courier.\n');
  assert.equal(review.open(n), null);
});

test('accepting a change to a never-saved file records its original first (it can be restored)', async () => {
  const { n, base } = novel();
  const work = review.prepare(n, null, base);
  fs.writeFileSync(inCopy(work, 'Story Bible.md'), '# Story Bible\n\nTomas: a courier.\n');
  const r = review.collect(n, work, { prompt: 'p', summary: '' });
  await review.decide(n, r.changes[0].id, 'accept');
  const steps = n.versions().filter(v => v.path === 'Story Bible.md');
  assert.equal(n.versionText(steps[0]), '# Story Bible\n\nTobin: a courier.\n');
  assert.equal(n.versionText(steps.at(-1)), '# Story Bible\n\nTomas: a courier.\n');
});

test('accepted agent text counts as AI in provenance', async () => {
  const { n, b, base } = novel();
  const work = review.prepare(n, null, base);
  fs.writeFileSync(inCopy(work, b), '# B\n\nTobin slept. The storm broke over the harbour before dawn and woke the whole street.\n');
  const r = review.collect(n, work, { prompt: 'p', summary: '' });
  await review.decide(n, r.changes[0].id, 'accept');
  const s = prov.share(n, b);
  // the tracker decides generated vs. edited (ADR 008); before ADR 033 agent text wasn't counted at all
  assert.ok(s.aiShare + s.assisted > 0.5, `AI share ${s.aiShare}, assisted ${s.assisted}`);
  assert.deepEqual(s.models, ['claude']);
});

test('new files are added on accept; removed files move to Deleted, never vanish', async () => {
  const { n, b, base } = novel();
  const work = review.prepare(n, null, base);
  fs.writeFileSync(inCopy(work, 'Glossary.md'), '# Glossary\n');
  fs.unlinkSync(inCopy(work, b));
  const r = review.collect(n, work, { prompt: 'p', summary: '' });
  assert.deepEqual(r.changes.map(c => c.status).sort(), ['added', 'removed']);
  await review.decideAll(n, 'accept');
  assert.equal(n.read('Glossary.md'), '# Glossary\n');
  assert.ok(!n.exists(b));
  assert.ok(n.allMarkdown().some(p => p.startsWith('Reference Material/Deleted/')));
});

test('an edit the author made while the agent worked is never overwritten', async () => {
  const { n, a, base } = novel();
  const work = review.prepare(n, null, base);
  fs.writeFileSync(inCopy(work, a), '# A\n\nTomas walked.\n');
  const r = review.collect(n, work, { prompt: 'p', summary: '' });
  n.write(a, '# A\n\nTobin walked to the harbour at night.\n');
  await assert.rejects(() => review.decide(n, r.changes[0].id, 'accept'), e => e.code === 'AGENT_REVIEW_STALE');
  assert.equal(n.read(a), '# A\n\nTobin walked to the harbour at night.\n');
});

test('a new run waits until the last review is decided', async () => {
  const { n, a, base } = novel();
  const work = review.prepare(n, null, base);
  fs.writeFileSync(inCopy(work, a), 'x');
  review.collect(n, work, { prompt: 'p', summary: '' });
  assert.throws(() => review.prepare(n, null, base), e => e.code === 'AGENT_REVIEW_OPEN');
  await review.decideAll(n, 'reject');
  review.discard(review.prepare(n, null, base));
});

test('explicit chapters (and files carrying their text) are never copied, and never overwritten', async () => {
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

test('copies left by a crash are swept after a day', async () => {
  const base = tmp();
  const old = path.join(base, `${review.PREFIX}old`); fs.mkdirSync(old);
  const t = (Date.now() - 2 * 86400000) / 1000; fs.utimesSync(old, t, t);
  const { n } = novel();
  review.discard(review.prepare(n, null, base));
  assert.ok(!fs.existsSync(old));
});

test('diff: paragraphs, then words inside a changed paragraph', async () => {
  const blocks = diffBlocks('One.\nTobin walked to the harbour.\nThree.', 'One.\nTomas walked to the harbour.\nThree.\nFour.');
  assert.deepEqual(blocks.map(b => b.kind), ['same', 'changed', 'same', 'added']);
  const parts = blocks[1].parts;
  assert.equal(parts.filter(p => p.op !== '+').map(p => p.t).join(''), 'Tobin walked to the harbour.');
  assert.equal(parts.filter(p => p.op !== '-').map(p => p.t).join(''), 'Tomas walked to the harbour.');
  assert.deepEqual(diffCount(blocks), { added: 2, removed: 1 });
});

test('diff: a whole chapter stays fast', async () => {
  const para = i => `Paragraph ${i} has some words in it that repeat for a while and then stop.`;
  const a = Array.from({ length: 400 }, (_, i) => para(i)).join('\n');
  const b = a.replace('Paragraph 200 has', 'Paragraph 200 now has');
  const t = Date.now();
  const blocks = diffBlocks(a, b);
  assert.ok(Date.now() - t < 1000);
  assert.equal(blocks.filter(x => x.kind === 'changed').length, 1);
});

// The age check on agent text (ADR 005, plan step 1.2). The agent never sees chapters marked explicit, so the check
// also starts when the proposed text itself is explicit.
const HOT = '# A\n\nTobin kissed her breasts and they made love until dawn.\n';
function proposed(/** @type {string} */ text, /** @type {string} */ age = '24') {
  const s = novel();
  s.n.store('setup.json', { lists: { characters: [{ name: 'Tobin', fields: { age, look: 'a tall, bearded courier' } }] } });
  const work = review.prepare(s.n, null, s.base);
  fs.writeFileSync(inCopy(work, s.a), text);
  return { ...s, change: review.collect(s.n, work, { prompt: 'p', summary: 's' }).changes[0], before: s.n.read(s.a) };
}
const none = async () => ({ minorRisk: 'none' });

test('explicit agent text about someone under 18 is never written, one by one or with "Accept all"', async () => {
  const { n, a, change, before } = proposed(HOT, '16');
  for (const go of [() => review.decide(n, change.id, 'accept', { helper: none }), () => review.decideAll(n, 'accept', { helper: none })]) {
    await assert.rejects(go, e => e.code === 'MINOR_GATE' && /stays in the review/.test(e.message) && !e.message.includes('kissed'));
    assert.equal(n.read(a), before);
    assert.equal(review.state(n).pending, 1);
  }
  assert.ok(!JSON.stringify(n.load('inkwright/minor-gate-log.json', null)).includes('Tobin'));
  assert.equal((await review.decide(n, change.id, 'reject')).changes[0].decision, 'rejected');
});

test('explicit agent text needs the local helper: missing, failing or unsure means blocked', async () => {
  for (const helper of [undefined, async () => { throw new Error('off'); }, async () => ({ minorRisk: 'ambiguous' })]) {
    const { n, a, change, before } = proposed(HOT);
    await assert.rejects(() => review.decide(n, change.id, 'accept', helper ? { helper } : {}), e => e.code === 'MINOR_GATE');
    assert.equal(n.read(a), before);
  }
  const ok = proposed(HOT);
  await review.decide(ok.n, ok.change.id, 'accept', { helper: none });
  assert.equal(ok.n.read(ok.a), HOT);
});

test('ordinary agent text passes without the helper, also with children and fights in it', async () => {
  const text = '# A\n\nTobin cocks his head, then thrust his sword at the wolf while the children, ten years old at most, hid in the school.\n';
  const { n, a, change } = proposed(text, '');
  await review.decide(n, change.id, 'accept', { helper: async () => { throw new Error('not needed'); } });
  assert.equal(n.read(a), text);
});

test('a file edited while the helper was checking is not overwritten', async () => {
  const { n, a, change } = proposed(HOT);
  await assert.rejects(() => review.decide(n, change.id, 'accept', { helper: async () => { n.write(a, '# A\n\nMine.\n'); return { minorRisk: 'none' }; } }), e => e.code === 'AGENT_REVIEW_STALE');
  assert.equal(n.read(a), '# A\n\nMine.\n');
});

test('a changed file can be taken in part: the text the author put together is written, and the age check reads that text (ADR 149)', async () => {
  const { n, a, base } = novel(), work = review.prepare(n, null, base);
  fs.writeFileSync(inCopy(work, a), '# A\n\nTomas walked to the pier.\n');
  const r = review.collect(n, work, { prompt: 'p', summary: '' });
  await review.decide(n, r.changes[0].id, 'accept', { text: '# A\n\nTobin walked to the pier.\n' });
  assert.equal(n.read(a), '# A\n\nTobin walked to the pier.\n');
  assert.equal(review.state(n).changes[0].decision, 'accepted');
});

test('“only point out, never rewrite”: what the agent did to a chapter is left out, its other changes are kept (ADR 163)', () => {
  const run = (/** @type {boolean} */ chaptersStay) => {
    const { n, a, b, base } = novel();
    const work = review.prepare(n, null, base);
    fs.writeFileSync(inCopy(work, a), '# A\n\nPolished.\n');
    fs.rmSync(inCopy(work, b));
    fs.writeFileSync(inCopy(work, 'Story Bible.md'), '# Story Bible\n\nTomas: a courier.\n');
    return review.collect(n, work, { prompt: 'p', summary: 's', chaptersStay });
  };
  const r = run(true);
  assert.deepEqual(r.changes.map((/** @type {any} */ c) => c.path), ['Story Bible.md']);
  assert.equal(r.kept, 2);
  assert.equal(run(false).changes.length, 3);
});
