// M4 step 4: diff review. A director draft is staged (never written into a chapter), the author accepts or rejects
// each beat, and only then does a new chapter land, with a History step and a chapter-log entry (HANDOFF Part 0.4
// rule 1: nothing AI-made is written without a staging diff the author can reject).
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const staging = require('../electron/core/staging.cjs');
const director = require('../electron/core/director.cjs');
const guard = require('../electron/ai/guard.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

function novelFixture() {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-stage-')));
  novel.write('Chapters/01 Storm.md', '# Storm\n\nMara watched the sea.');
  novel.store('setup.json', { title: 'T', lists: { characters: [{ name: 'Mara Venn', fields: { age: '29', look: 'tall' } }, { name: 'Teodor Hale', fields: { age: '34', look: 'broad' } }] } });
  novel.store('roadmap.json', { nodes: [{ id: 'a', kind: 'character', title: 'Mara Venn', aliases: ['Mara'] }, { id: 'b', kind: 'character', title: 'Teodor Hale', aliases: ['Teo'] }] });
  return novel;
}
const beat = (goal, text) => ({ goal, text, words: text.split(/\s+/).length, model: 'nemo:12b', provenance: 'ai-generated' });
const DRAFT = {
  title: 'The Lamp Room', model: 'nemo:12b', words: 60, swaps: [],
  scenes: [
    { summary: 'Mara questions Teo.', mature: 'none', cast: ['Mara', 'Teo'], beats: [beat('a', 'Mara found the wound.'), beat('b', ' Teo lied about it.')] },
    { summary: 'The cutter arrives.', mature: 'violence', cast: ['Mara'], beats: [beat('c', 'Lights moved on the water.'), beat('d', ' Shots cracked.')] },
  ],
};
const chapterFiles = novel => novel.chapters().map(c => c.path).sort();

test('staging a draft keeps it out of the chapters, with every beat pending', () => {
  const novel = novelFixture();
  const before = chapterFiles(novel);
  const id = staging.stage(novel, DRAFT);
  assert.deepEqual(chapterFiles(novel), before);
  const d = staging.get(novel, id);
  assert.equal(d.status, 'open');
  assert.deepEqual(d.scenes.flatMap(s => s.beats.map(b => [b.id, b.decision])), [['s1b1', 'pending'], ['s1b2', 'pending'], ['s2b1', 'pending'], ['s2b2', 'pending']]);
  assert.ok(fs.existsSync(path.join(novel.root, '.margin', 'inkwright', 'staging', `${id}.json`)));
  assert.deepEqual(staging.list(novel).map(x => [x.id, x.title, x.pending]), [[id, 'The Lamp Room', 4]]);
});

test('landing needs a decision for every beat; nothing is written before that', async () => {
  const novel = novelFixture();
  const id = staging.stage(novel, DRAFT);
  staging.decide(novel, id, 's1b1', 'accepted');
  assert.throws(() => staging.land(novel, id), /every part/i);
  assert.deepEqual(chapterFiles(novel), ['Chapters/01 Storm.md']);
});

test('only accepted beats land; a scene with no accepted beat is left out; History and the chapter log record it', () => {
  const novel = novelFixture();
  const id = staging.stage(novel, DRAFT);
  staging.decideAll(novel, id, 'accepted');
  staging.decide(novel, id, 's1b2', 'rejected');
  staging.decide(novel, id, 's2b1', 'rejected');
  staging.decide(novel, id, 's2b2', 'rejected');
  const r = staging.land(novel, id);
  const text = novel.read(r.file);
  assert.equal(text, '# The Lamp Room\n\nMara found the wound.\n');
  assert.deepEqual([r.accepted, r.rejected], [1, 3]);
  const v = novel.versions().filter(x => x.path === r.file).at(-1);
  assert.equal(v.kind, 'claude');
  assert.match(v.summary, /ai:local:nemo:12b/);
  const log = novel.load('chapter-log.json', []);
  assert.equal(log.at(-1).path, r.file);
  assert.match(log.at(-1).summary, /Mara questions Teo/);
  assert.doesNotMatch(log.at(-1).summary, /cutter/, 'a scene that did not land is not in the log');
  assert.equal(staging.get(novel, id).status, 'landed');
  assert.deepEqual(staging.list(novel), []);
  assert.throws(() => staging.land(novel, id), /already/i);
});

test('scenes are separated by a scene break', () => {
  const novel = novelFixture();
  const id = staging.stage(novel, DRAFT);
  staging.decideAll(novel, id, 'accepted');
  const r = staging.land(novel, id);
  assert.equal(novel.read(r.file), '# The Lamp Room\n\nMara found the wound. Teo lied about it.\n\n* * *\n\nLights moved on the water. Shots cracked.\n');
});

test('rejecting everything lands nothing', () => {
  const novel = novelFixture();
  const id = staging.stage(novel, DRAFT);
  staging.decideAll(novel, id, 'rejected');
  assert.throws(() => staging.land(novel, id), /nothing/i);
  assert.deepEqual(chapterFiles(novel), ['Chapters/01 Storm.md']);
});

test('a chapter with an explicit scene is marked explicit before its text is written', () => {
  const novel = novelFixture();
  const d = structuredClone(DRAFT);
  d.scenes[1].mature = 'sexual';
  const id = staging.stage(novel, d);
  staging.decideAll(novel, id, 'accepted');
  const order = [];
  const write = novel.write.bind(novel);
  novel.write = (...a) => { order.push(['write', guard.load(novel).files[a[0]] || 'none']); return write(...a); };
  const r = staging.land(novel, id);
  assert.equal(guard.load(novel).files[r.file], 'sexual');
  assert.deepEqual(order[0], ['write', 'sexual'], 'the flag was set before the text existed');
});

test('discard keeps the draft file but closes it; it can no longer land', () => {
  const novel = novelFixture();
  const id = staging.stage(novel, DRAFT);
  staging.discard(novel, id);
  assert.equal(staging.get(novel, id).status, 'discarded');
  assert.deepEqual(staging.list(novel), []);
  staging.decideAll(novel, id, 'accepted');
  assert.throws(() => staging.land(novel, id), /already/i);
});

test('draft ids are checked (no paths), unknown beats and decisions are refused', () => {
  const novel = novelFixture();
  const id = staging.stage(novel, DRAFT);
  for (const bad of ['../setup', 'x/y', '', 'A B']) assert.throws(() => staging.get(novel, bad), /draft/i, bad);
  assert.throws(() => staging.decide(novel, id, 's9b9', 'accepted'), /part/i);
  assert.throws(() => staging.decide(novel, id, 's1b1', 'maybe'));
});

test('done when: a full chapter is drafted offline with stubs, reviewed and landed', async () => {
  const novel = novelFixture();
  const plan = { title: 'Night Watch', scenes: [1, 2].map(i => ({ summary: `Scene ${i} with Mara.`, cast: ['Mara'], mature: 'none', words: 1000, beats: [{ goal: 'x', words: 500 }, { goal: 'y', words: 500 }] })) };
  let n = 0;
  const draft = await director.draftChapter(novel, {}, { model: 'nemo:12b', direct: async () => plan, write: async () => `Beat ${++n}. ` + 'The light turned. '.repeat(150), helper: async () => ({ minorRisk: 'none' }) });
  const id = staging.stage(novel, draft);
  staging.decideAll(novel, id, 'accepted');
  const r = staging.land(novel, id);
  assert.equal(novel.read(r.file), `# Night Watch\n\n${draft.text}\n`);
  assert.ok(r.words > 1500);
});

test('a landed draft uses up the plan card it was written for; a discarded one leaves it for the next chapter', () => {
  const novel = novelFixture();
  novel.store('roadmap.json', { nodes: [], cards: [{ id: 'card-a', title: 'A', synopsis: 'x', order: 1 }, { id: 'card-b', title: 'B', synopsis: 'y', order: 2 }] });
  const keep = staging.stage(novel, { ...DRAFT, cardId: 'card-a' });
  const drop = staging.stage(novel, { ...DRAFT, cardId: 'card-b' });
  staging.discard(novel, drop);
  staging.decideAll(novel, keep, 'accepted');
  staging.land(novel, keep);
  assert.deepEqual(novel.load('roadmap.json').cards.map(c => c.id), ['card-b']);
});

test('a staged scene keeps which reference passages were shown, never their text (ADR 063)', () => {
  const novel = novelFixture();
  const ref = { id: 7, title: 'The Sand Bell', author: 'T. Author', tokens: 90, why: 'duel', at: 12, length: 300, mark: 'ab12' };
  const d = staging.get(novel, staging.stage(novel, { ...DRAFT, scenes: [{ ...DRAFT.scenes[0], references: [{ ...ref, text: 'Book text.' }] }, DRAFT.scenes[1]] }));
  assert.deepEqual(d.scenes[0].references, [ref]);
  assert.ok(!('references' in d.scenes[1]));
});

test('a scene that fades to black keeps that in the review, and its chapter is still marked explicit', () => {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-fade-')));
  const scene = { summary: 'S', mature: 'sexual', fade: true, cast: [], beats: [{ goal: 'g', text: 'She closed the door.', words: 4 }] };
  const id = staging.stage(novel, { title: 'Night', scenes: [scene, { ...scene, fade: undefined }] });
  assert.deepEqual(staging.get(novel, id).scenes.map(s => s.fade), [true, undefined]);
  staging.decideAll(novel, id, 'accepted');
  const { file } = staging.land(novel, id);
  assert.equal(require('../electron/ai/guard.cjs').load(novel).files[file], 'sexual');
});

test('drafts of one night are listed in the order of the story, so chapter 1 lands before chapter 2', () => {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-order-')));
  const one = (/** @type {string} */ title, /** @type {string} */ night) => staging.stage(novel, { title, night, model: 'm', scenes: [{ beats: [{ goal: 'g', text: 'x', words: 1 }] }] });
  const ids = [one('First', 'r#1'), one('Second', 'r#2'), one('Third', 'r#10')];
  const file = (/** @type {string} */ id) => path.join(novel.dir, 'inkwright', 'staging', `${id}.json`);
  for (const id of ids) fs.writeFileSync(file(id), JSON.stringify({ ...JSON.parse(fs.readFileSync(file(id), 'utf8')), created: '2026-12-24T20:00:00.000Z' }));   // the same moment
  assert.deepEqual(staging.list(novel).map(x => x.title), ['First', 'Second', 'Third']);
  fs.writeFileSync(file(ids[2]), JSON.stringify({ ...JSON.parse(fs.readFileSync(file(ids[2]), 'utf8')), created: '2026-12-23T20:00:00.000Z' }));
  assert.deepEqual(staging.list(novel).map(x => x.title), ['Third', 'First', 'Second']);
});

const lockedLog = fn => {
  const { io } = require('../electron/storage/io.cjs'), real = io.renameSync;
  io.renameSync = (a, b) => { if (/chapter-log\.json$/.test(b)) throw Object.assign(new Error('locked'), { code: 'EBUSY' }); return real(a, b); };
  try { assert.throws(fn); } finally { io.renameSync = real; }
};

test('a locked chapter log: pressing again finishes the same chapter, not a second one', () => {
  const novel = novelFixture();
  const id = staging.stage(novel, DRAFT);
  staging.decideAll(novel, id, 'accepted');
  lockedLog(() => staging.land(novel, id));
  assert.equal(staging.get(novel, id).status, 'open');
  assert.equal(novel.chapters().length, 2);
  const r = staging.land(novel, id);
  assert.equal(novel.chapters().length, 2);
  assert.deepEqual(novel.load('chapter-log.json').map(e => [e.path, e.number]), [[r.file, 2]]);
  assert.equal(staging.get(novel, id).status, 'landed');
});

test('a failure after the log was written adds no second entry', () => {
  const novel = novelFixture();
  const id = staging.stage(novel, DRAFT);
  staging.decideAll(novel, id, 'accepted');
  const store = novel.store.bind(novel);
  novel.store = (f, v) => { if (f.includes('continuity')) throw new Error('locked'); return store(f, v); };
  assert.throws(() => staging.land(novel, id), /locked/);
  novel.store = store;
  staging.land(novel, id);
  assert.equal(novel.chapters().length, 2);
  assert.equal(novel.load('chapter-log.json').length, 1);
});

test('between two tries the author may edit, rename or delete the chapter, or decide again', () => {
  const half = () => {
    const novel = novelFixture(), id = staging.stage(novel, DRAFT);
    staging.decideAll(novel, id, 'accepted');
    lockedLog(() => staging.land(novel, id));
    return { novel, id, rel: novel.chapters().at(-1).path };
  };
  let { novel, id, rel } = half();
  novel.write(rel, '# The Lamp Room\n\nMy own words.\n');
  assert.equal(staging.land(novel, id).file, rel);
  assert.equal(novel.read(rel), '# The Lamp Room\n\nMy own words.\n', 'the author\'s edit stays');

  ({ novel, id, rel } = half());
  const to = novel.renameChapter(rel, 'Another Name');
  assert.equal(novel.chapters().length, 2);
  staging.land(novel, id);
  assert.equal(novel.chapters().length, 2, `the renamed chapter is found (${JSON.stringify(to)})`);

  ({ novel, id, rel } = half());
  novel.removeChapter(rel);
  staging.land(novel, id);
  assert.equal(novel.chapters().length, 2, 'a deleted one is written again');

  ({ novel, id, rel } = half());
  staging.decide(novel, id, 's1b2', 'rejected');
  staging.land(novel, id);
  assert.equal(novel.chapters().length, 2);
  assert.doesNotMatch(novel.read(rel), /Teo lied/, 'the new decision counts');
});

test('a chapter of the author\'s own at the kept path is never taken for the draft\'s', () => {
  const novel = novelFixture();
  const id = staging.stage(novel, DRAFT);
  staging.decideAll(novel, id, 'accepted');
  const write = novel.write.bind(novel);
  let rel = '';
  novel.write = r => { rel = r; throw new Error('disk full'); };
  assert.throws(() => staging.land(novel, id), /disk full/);
  novel.write = write;
  novel.write(rel, '# The Lamp Room\n\nMine.\n');
  const r = staging.land(novel, id);
  assert.notEqual(r.file, rel);
  assert.equal(novel.read(rel), '# The Lamp Room\n\nMine.\n');
});

test('each part is recorded with the model that wrote the picked version', () => {
  const novel = novelFixture();
  const id = staging.stage(novel, DRAFT);
  staging.addVersion(novel, id, 's1b2', { text: ' Teo told another lie.', words: 4, model: 'qwen:14b' });
  staging.decideAll(novel, id, 'accepted');
  const r = staging.land(novel, id), text = novel.read(r.file);
  const spans = require('../electron/core/provenance.cjs').spans(novel, r.file);
  const by = m => spans.filter(s => s.model === m).map(s => text.slice(s.from, s.to)).join('|');
  assert.match(by('qwen:14b'), /Teo told another lie\./);
  assert.doesNotMatch(by('qwen:14b'), /wound|Lights|Shots/);
  assert.match(by('nemo:12b'), /wound[^]*Lights[^]*Shots/);
  assert.ok(spans.every(s => s.kind === 'ai-generated'));
  assert.equal(spans.at(-1).to, text.length);
  assert.match(novel.versions().filter(x => x.path === r.file).at(-1).summary, /ai:local:nemo:12b, ai:local:qwen:14b/);

  const all = staging.stage(novel, { ...DRAFT, title: 'Other', scenes: [{ ...DRAFT.scenes[0], beats: [beat('a', 'One.')] }] });
  staging.addVersion(novel, all, 's1b1', { text: 'Two.', words: 1, model: 'qwen:14b' });
  staging.decideAll(novel, all, 'accepted');
  const only = staging.land(novel, all);
  assert.deepEqual(require('../electron/core/provenance.cjs').share(novel, only.file).models, ['qwen:14b'], 'a model that wrote none of it is not named');
});
