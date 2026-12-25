// M4 step 5: provenance v1 (HANDOFF Part 2.3, Part 12.2 ProvenanceSpan). Every chapter save updates who wrote which
// characters; the AI share per chapter and for the book drives the platform hints (Royal Road, KDP, Scribble Hub).
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const prov = require('../electron/core/provenance.cjs');
const staging = require('../electron/core/staging.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const fresh = () => createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-prov-')));
const kinds = (novel, rel) => prov.spans(novel, rel).map(s => [s.kind, novel.read(rel).slice(s.from, s.to)]);

// ---------- span arithmetic ----------
test('apply: an edit splits spans, shifts the rest, and merges neighbours of the same kind', () => {
  const spans = [{ from: 0, to: 10, kind: 'ai-generated', model: 'm' }];
  const out = prov.apply(spans, { at: 4, removed: 2, inserted: 5 }, 'human');
  assert.deepEqual(out, [
    { from: 0, to: 4, kind: 'ai-generated', model: 'm' },
    { from: 4, to: 9, kind: 'human-edited-ai' },
    { from: 9, to: 13, kind: 'ai-generated', model: 'm' },
  ]);
  const ins = prov.apply([{ from: 0, to: 5, kind: 'human' }], { at: 5, removed: 0, inserted: 3 }, 'human');
  assert.deepEqual(ins, [{ from: 0, to: 8, kind: 'human' }]);
});

test('AI writing over human text is ai-edited; over nothing or AI text it is ai-generated', () => {
  assert.equal(prov.apply([{ from: 0, to: 6, kind: 'human' }], { at: 0, removed: 6, inserted: 6 }, 'ai', 'claude')[0].kind, 'ai-edited');
  assert.equal(prov.apply([{ from: 0, to: 6, kind: 'ai-generated' }], { at: 2, removed: 1, inserted: 3 }, 'ai', 'nemo')[1].kind, 'ai-generated');
  assert.equal(prov.apply([], { at: 0, removed: 0, inserted: 4 }, 'ai', 'nemo')[0].kind, 'ai-generated');
});

test('spans always cover the whole text exactly once', () => {
  let spans = [{ from: 0, to: 100, kind: 'ai-generated', model: 'm' }];
  let len = 100;
  const edits = [[10, 5, 0], [0, 0, 7], [50, 20, 3], ['end', 5, 9], [30, 0, 30]];   // 'end' = the last 5 characters
  for (const [where, removed, inserted] of edits) {
    const at = where === 'end' ? len - 5 : where;
    spans = prov.apply(spans, { at, removed, inserted }, at % 2 ? 'ai' : 'human', 'm');
    len += inserted - removed;
    assert.equal(spans[0].from, 0);
    assert.equal(spans.at(-1).to, len);
    for (let i = 1; i < spans.length; i++) assert.equal(spans[i].from, spans[i - 1].to);
  }
});

// ---------- tracked through Novel.write ----------
test('a chapter you type is human; your edit inside AI text is human-edited-ai', () => {
  const novel = fresh();
  novel.write('Chapters/01 A.md', 'I wrote this.');
  assert.deepEqual(kinds(novel, 'Chapters/01 A.md'), [['human', 'I wrote this.']]);
  novel.write('Chapters/02 B.md', 'The tide came in fast.', 'claude', 'AI', { provenance: { model: 'nemo:12b' } });
  novel.write('Chapters/02 B.md', 'The tide came in slow.');
  assert.deepEqual(kinds(novel, 'Chapters/02 B.md'), [['ai-generated', 'The tide came in '], ['human-edited-ai', 'slow'], ['ai-generated', '.']]);
  assert.equal(prov.spans(novel, 'Chapters/02 B.md')[0].model, 'nemo:12b');
});

test('a landed draft is ai-generated with its model', () => {
  const novel = fresh();
  novel.write('Chapters/01 A.md', '# A\n\nHuman text.');
  const id = staging.stage(novel, { title: 'B', model: 'nemo:12b', scenes: [{ summary: 's', mature: 'none', beats: [{ goal: 'g', text: 'Machine text here.', words: 3 }] }] });
  staging.decideAll(novel, id, 'accepted');
  const r = staging.land(novel, id);
  const s = prov.share(novel, r.file);
  assert.equal(s.aiShare, 1);
  assert.deepEqual(s.models, ['nemo:12b']);
});

test('an AI rewrite of a selection you accept is ai-edited (expected text, then the autosave)', () => {
  const novel = fresh();
  novel.write('Chapters/01 A.md', 'She walked slowly into the room.');
  prov.expect('Chapters/01 A.md', 'drifted', 'claude');
  novel.write('Chapters/01 A.md', 'She drifted into the room.');
  assert.deepEqual(kinds(novel, 'Chapters/01 A.md'), [['human', 'She '], ['ai-edited', 'drifted'], ['human', ' into the room.']]);
});

test('chapters from before provenance: first History step by AI counts as AI-generated, else human', () => {
  const novel = fresh();
  novel.write('Chapters/01 A.md', 'Old AI chapter.', 'claude', 'Written by Claude');
  novel.write('Chapters/02 B.md', 'Old human chapter.');
  novel.store(prov.STORE, { version: 1, chapters: {} });   // as if written by a version without provenance
  assert.equal(prov.share(novel, 'Chapters/01 A.md').aiShare, 1);
  assert.equal(prov.share(novel, 'Chapters/02 B.md').aiShare, 0);
});

test('a change made outside Inkwright (length no longer matches) is not guessed: the record is rebuilt and marked uncertain', () => {
  const novel = fresh();
  novel.write('Chapters/01 A.md', 'Machine text.', 'claude', 'AI', { provenance: { model: 'm' } });
  novel.writeRaw('Chapters/01 A.md', 'Machine text, edited in Margin.');
  novel.write('Chapters/01 A.md', 'Machine text, edited in Margin. More.');
  const rec = novel.load(prov.STORE).chapters['Chapters/01 A.md'];
  assert.equal(rec.uncertain, true);
  assert.equal(prov.share(novel, 'Chapters/01 A.md').uncertain, true);
});

test('rename and delete keep the record (movePathEverywhere)', () => {
  const novel = fresh();
  novel.write('Chapters/01 A.md', 'Machine text.', 'claude', 'AI', { provenance: { model: 'm' } });
  const next = novel.renameChapter('Chapters/01 A.md', 'Renamed');
  // Renaming adds the heading "# Renamed" (the author's); the AI text keeps its kind.
  assert.deepEqual(kinds(novel, next), [['human', '# Renamed\n\n'], ['ai-generated', 'Machine text.']]);
  const dest = novel.removeChapter(next);
  assert.deepEqual(novel.load(prov.STORE).chapters[dest]?.spans.map(s => s.kind), ['human', 'ai-generated']);
});

test('a provenance failure never breaks a save', () => {
  const novel = fresh();
  novel.writeRaw('.margin/inkwright/provenance.json', '{ broken');
  assert.doesNotThrow(() => novel.write('Chapters/01 A.md', 'Text.'));
  assert.equal(novel.read('Chapters/01 A.md'), 'Text.');
});

// ---------- shares and hints ----------
test('share: AI share counts text that came from AI (generated + human-edited AI); assisted counts AI edits of your text', () => {
  const novel = fresh();
  novel.write('Chapters/01 A.md', 'aaaaaaaaaa', 'claude', 'AI', { provenance: { model: 'm' } });   // 10 AI
  novel.write('Chapters/01 A.md', 'aaaaaaaaaa' + 'h'.repeat(10));                               // +10 human
  const s = prov.share(novel, 'Chapters/01 A.md');
  assert.equal(s.aiShare, 0.5);
  assert.equal(s.assisted, 0);
});

test('hints: none, assisted only, AI-generated, and above 50% for Scribble Hub', () => {
  const t = h => h.map(x => `${x.platform}:${x.level}`).join(' ');
  assert.match(t(prov.hints({ aiShare: 0, assisted: 0 })), /^$|none/);
  assert.match(t(prov.hints({ aiShare: 0, assisted: 0.2 })), /Royal Road:assisted/);
  assert.doesNotMatch(t(prov.hints({ aiShare: 0, assisted: 0.2 })), /KDP:disclose/);
  // pictures made with AI have to be disclosed to KDP even when every word is the author's own
  assert.match(t(prov.hints({ aiShare: 0, assisted: 0 }, 2)), /KDP:disclose/);
  assert.match(prov.hints({ aiShare: 0, assisted: 0 }, 1)[0].text, /has a picture made with AI/);
  const g = t(prov.hints({ aiShare: 0.3, assisted: 0 }));
  assert.match(g, /Royal Road:generated/); assert.match(g, /KDP:disclose/); assert.doesNotMatch(g, /Scribble Hub:warn/);
  assert.match(t(prov.hints({ aiShare: 0.51, assisted: 0 })), /Scribble Hub:warn/);
});

test('summary: per chapter and the whole book, weighted by length', () => {
  const novel = fresh();
  novel.write('Chapters/01 A.md', 'h'.repeat(300));
  novel.write('Chapters/02 B.md', 'a'.repeat(100), 'claude', 'AI', { provenance: { model: 'nemo' } });
  const s = prov.summary(novel);
  assert.deepEqual(s.chapters.map(c => [c.path, c.aiShare]), [['Chapters/01 A.md', 0], ['Chapters/02 B.md', 1]]);
  assert.equal(s.book.aiShare, 0.25);
  assert.ok(s.hints.length > 0);
});

// ---------- the smallest shares, and what the numbers don't cover (ADR 131) ----------
test('a trace of AI text in a long book is never rounded down to "no AI text"', () => {
  const novel = fresh();
  novel.write('Chapters/01 A.md', 'h'.repeat(300000));
  novel.write('Chapters/02 B.md', 'h'.repeat(300000));
  novel.write('Chapters/02 B.md', 'h'.repeat(300000) + 'a'.repeat(40), 'claude', 'AI', { provenance: { model: 'm', kind: 'ai-generated' } });
  const s = prov.summary(novel);
  assert.ok(s.chapters[1].aiShare > 0, 'the chapter');
  assert.ok(s.book.aiShare > 0, 'the book');
  assert.equal(s.chapters[0].aiShare, 0);
  assert.ok(s.hints.some(h => h.platform === 'KDP' && h.level === 'disclose'));
  assert.ok(!s.hints.some(h => /No AI text is recorded/.test(h.text)));
});

test('a trace of the author\'s own text keeps a share below 100%', () => {
  const novel = fresh();
  novel.write('Chapters/01 A.md', 'a'.repeat(300000), 'claude', 'AI', { provenance: { model: 'm', kind: 'ai-generated' } });
  novel.write('Chapters/01 A.md', 'a'.repeat(300000) + 'h'.repeat(40));
  assert.ok(prov.summary(novel).book.aiShare < 1);
});

test('hints: a small AI share names the chapters that need a note on Royal Road, and still suggests the strict tag first', () => {
  const chapters = [{ path: 'Chapters/01 A.md', aiShare: 0, uncertain: false }, { path: 'Chapters/02 B.md', aiShare: 0.04, uncertain: false }];
  const h = prov.hints({ aiShare: 0.02, assisted: 0 }, 0, chapters);
  const rr = h.filter(x => x.platform === 'Royal Road');
  assert.deepEqual(rr.map(x => x.level), ['generated', 'small', 'detector']);
  assert.match(rr[2].text, /not checked/);   // said as what it is: a report (ADR 163)
  assert.deepEqual(rr[1].chapters, ['Chapters/02 B.md']);
  assert.match(rr[1].note, /AI/);
  assert.match(rr[1].text, /no number/);
  assert.ok(!prov.hints({ aiShare: 0.3, assisted: 0 }, 0, chapters).some(x => x.level === 'small'));
});

test('hints: chapters that are only an estimate are counted and said', () => {
  const ch = (path, uncertain) => ({ path, aiShare: 0, uncertain });
  const h = prov.hints({ aiShare: 0, assisted: 0 }, 0, [ch('a', true), ch('b', false), ch('c', true)]);
  assert.match(h.find(x => x.level === 'estimate').text, /^2 of 3 chapters/);
  assert.ok(!prov.hints({ aiShare: 0, assisted: 0 }, 0, [ch('b', false)]).some(x => x.level === 'estimate'));
});
