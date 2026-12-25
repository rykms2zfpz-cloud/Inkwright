// A revised chapter waits for the author, change by change (ADR 168).
import { test, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { changesOf, withChanges } from '../src/diff.js';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { createNovel, Novel } = require('../electron/core/novel.cjs');
const pipeline = require('../electron/core/pipeline.cjs'), revision = require('../electron/core/chapterRevision.cjs'), llm = require('../electron/ai/llm.cjs'), guard = require('../electron/ai/guard.cjs'), prov = require('../electron/core/provenance.cjs');

const real = llm.complete;
afterEach(() => { llm.complete = real; });
const job = () => ({ signal: new AbortController().signal, stages: [], setStage(s) { this.stages.push(s); }, token() {}, say() {} });
/** The model gives every scene back with `change`. */
const model = change => { const seen = []; llm.complete = async o => { const p = /"""\n([\s\S]*?)\n"""\s*$/.exec(o.prompt)?.[1] ?? ''; seen.push(p); return { value: change(p), usage: null }; }; return seen; };
const TEXT = '# A\n\nMara walked home. It rained.\n\n\n***\n\nShe slept. The sea was dark.\n\n* * *\n\n';
function book(text = TEXT) { const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-revise-'))), rel = n.nextChapterPath('A'); n.write(rel, text); return { n, rel }; }
const swap = t => t.replace('walked', 'ran').replace('slept', 'dozed').replace('dark', 'black');

test('the chapter stays as it is until the author accepts, also after a restart', async () => {
  const { n, rel } = book(), seen = model(swap), j = job();
  assert.equal((await pipeline.reviseChapter(n, rel, j, '', undefined, 'fake-writer')).changed, true);
  assert.equal(n.read(rel), TEXT);
  assert.equal(seen.length, 2, 'an empty scene is not sent to the model');
  const again = new Novel(n.root), w = revision.state(again, rel);
  assert.deepEqual(revision.waiting(again), [rel]);
  assert.equal(w.after, swap(TEXT), 'only words change: blank lines and the lines between scenes stay as typed');
  assert.equal(await revision.decide(again, rel, { id: w.id, take: true, base: w.base, text: w.after }), true);
  assert.equal(again.read(rel), swap(TEXT));
  assert.deepEqual([revision.state(again, rel), revision.waiting(again)], [null, []]);
  const step = again.versions().at(-1);
  assert.deepEqual([step.path, step.kind], [rel, 'claude']); assert.match(step.summary, /^Revised by/);
  assert.ok(prov.spans(again, rel).some(s => s.model === 'fake-writer'), 'the record names the model that wrote');
});

test('single changes: what is left out stays the author’s', async () => {
  const { n, rel } = book(); model(swap);
  await pipeline.reviseChapter(n, rel, job());
  const w = revision.state(n, rel), list = changesOf(w.now, w.after), changes = list.flatMap((s, i) => (s.change ? [i] : []));
  assert.equal(changes.length, 2);
  await revision.decide(n, rel, { id: w.id, take: true, base: w.base, text: withChanges(list, new Set([changes[1]])) });
  assert.equal(n.read(rel), TEXT.replace('walked', 'ran'));
});

test('thrown away: nothing changes, and nothing waits', async () => {
  const { n, rel } = book(); model(swap);
  await pipeline.reviseChapter(n, rel, job());
  assert.equal(await revision.decide(n, rel, { id: revision.state(n, rel).id, take: false }), false);
  assert.deepEqual([n.read(rel), revision.waiting(n)], [TEXT, []]);
});

test('nothing to change: nothing waits', async () => {
  const { n, rel } = book(), j = job(); model(t => t);
  assert.equal((await pipeline.reviseChapter(n, rel, j)).changed, false);
  assert.deepEqual(revision.waiting(n), []); assert.match(j.stages.at(-1), /nothing to change/);
});

test('a chapter that changed while the author looked is not overwritten', async () => {
  const { n, rel } = book(); model(swap);
  await pipeline.reviseChapter(n, rel, job());
  const w = revision.state(n, rel), mine = `${TEXT}A new end.\n`;
  n.write(rel, mine);
  await assert.rejects(revision.decide(n, rel, { id: w.id, take: true, base: w.base, text: w.after }), e => e.code === 'REVISION_STALE');
  assert.equal(n.read(rel), mine);
  const now = revision.state(n, rel);
  assert.match(now.after, /Mara ran home[\s\S]*A new end\./);
  // changed during the age check: found as well
  guard.setLevel(n, rel, 'sexual');
  n.store('setup.json', { values: {}, lists: { characters: [{ name: 'Mara', fields: { age: '34', look: 'tall, grey at the temples' } }] } });
  const o = { helper: async () => { n.writeRaw(rel, 'other'); return { minorRisk: 'none' }; } };
  await assert.rejects(revision.decide(n, rel, { id: now.id, take: true, base: now.base, text: now.after }, o), e => e.code === 'REVISION_STALE');
  assert.equal(n.read(rel), 'other');
  assert.equal(revision.waiting(n).length, 1);
});

test('the gates: “Only point out”, and the age check, keep it waiting', async () => {
  const { n, rel } = book(); model(swap);
  await pipeline.reviseChapter(n, rel, job());
  const w = revision.state(n, rel), take = { id: w.id, take: true, base: w.base, text: w.after };
  await assert.rejects(revision.decide(n, rel, take, { stays: true }), e => e.code === 'POINT_OUT');
  guard.setLevel(n, rel, 'sexual');   // no local helper: the check cannot run, so it blocks
  await assert.rejects(revision.decide(n, rel, take), e => e.code === 'MINOR_GATE');
  assert.deepEqual([n.read(rel), revision.waiting(n)], [TEXT, [rel]]);
});

test('it follows a renamed chapter, and a file with nonsense in it is no revision', async () => {
  const { n, rel } = book(); model(swap);
  await pipeline.reviseChapter(n, rel, job());
  const to = n.renameChapter(rel, 'B');
  assert.deepEqual(revision.waiting(n), [to]);
  n.store(revision.STORE, { version: 1, chapters: { [to]: 'x' } });
  assert.deepEqual([revision.waiting(n), revision.state(n, to)], [[], null]);
});
