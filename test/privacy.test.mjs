// What the audit of 24 December found (docs/OVERNIGHT-PLAN.md, P1 to P3): three ways explicit text could leave this PC.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createNovel } = require('../electron/core/novel.cjs');
const { Jobs } = require('../electron/core/jobs.cjs');
const guard = require('../electron/ai/guard.cjs');
const pipeline = require('../electron/core/pipeline.cjs');
const summary = require('../electron/core/summary.cjs');
const roadmap = require('../electron/core/roadmap.cjs');
const director = require('../electron/core/director.cjs');

const EXPLICIT = 'Her breath caught as he traced the line of her collarbone, slow and certain, and she pulled him closer in the dark of the cabin.';
/** Chapter 1 is explicit and has a log entry with telling words, chapter 2 is not. */
function novel(source) {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-privacy-')), 'P');
  const hot = n.nextChapterPath('Cabin'); n.write(hot, `# Cabin\n\n${EXPLICIT}\n`);
  const calm = n.nextChapterPath('Harbour'); n.write(calm, '# Harbour\n\nMara bought rope and salt.\n');
  guard.setLevel(n, hot, 'sexual');
  n.store('chapter-log.json', [{ number: 1, path: hot, title: 'Cabin', summary: source === 'local' ? 'Mara and Teo grow closer.' : 'SECRET summary', summarySource: source, plantsPayoffs: ['SECRET plant'], openThreads: 'SECRET thread', newNames: ['SECRETNAME'] },
    { number: 2, path: calm, title: 'Harbour', summary: 'Mara buys rope.', plantsPayoffs: ['a rope'], openThreads: 'the salt', newNames: [] }]);
  n.store('roadmap.json', { nodes: [{ id: 'e1', kind: 'event', title: 'SECRET night', summary: 'SECRET event', chapter: hot, states: [] }, { id: 'e2', kind: 'event', title: 'Rope', summary: 'She buys it.', chapter: calm, states: [] }], links: [] });
  return { n, hot, calm };
}

test('P1: a novel is not left while a task works on it, because its explicit chapters are only known while it is open', () => {
  const jobs = new Jobs(null), here = path.resolve('a'), there = path.resolve('b');
  jobs.mayLeave(here, there);
  jobs.start('download', () => new Promise(() => {}));
  jobs.mayLeave(here, there);   // a download reads no novel
  jobs.start('map', () => new Promise(() => {}));
  assert.throws(() => jobs.mayLeave(here, there), /still working on this novel/);
  assert.throws(() => jobs.mayLeave(here), /still working on this novel/);
  jobs.mayLeave(here, here);    // the window was loaded again
  jobs.mayLeave(null, there);   // no novel is open: nothing to protect
});

for (const source of [undefined, 'card', 'local']) test(`P2: an earlier explicit chapter stays out of what "Write next chapter" reads (summary: ${source || 'unknown'})`, () => {
  const { n } = novel(source);
  const info = pipeline.nextInfo(n, 'auto'), text = pipeline.referenceBlocks(n, info, '').map(b => b.text).join('\n');
  assert.doesNotMatch(text + JSON.stringify(info), /SECRET (summary|plant|thread|event|night)/);
  assert.match(text, /Mara buys rope\./); assert.match(text, /She buys it\./);
  if (source === 'local') assert.match(text, /Mara and Teo grow closer\./);
});

test('P2: the director and the outline see no plants or threads of an explicit chapter either', () => {
  const { n } = novel('card');
  const [hot, calm] = summary.forClaude(n, n.load('chapter-log.json', []));
  assert.doesNotMatch(JSON.stringify(hot), /SECRET/);
  assert.deepEqual([calm.plantsPayoffs, calm.openThreads], [['a rope'], 'the salt']);
});

test('P2: the roadmap says nothing about events of an explicit chapter', () => {
  const { n, hot } = novel('card'), map = roadmap.normalize(n.load('roadmap.json', null));
  assert.match(roadmap.packet(map, n.chapterPaths()), /SECRET event/);
  assert.doesNotMatch(roadmap.packet(map, n.chapterPaths(), { hidden: new Set([hot]) }), /SECRET/);
});

test('P3: the end of an explicit chapter does not go to an Ollama on another computer, even when the new scene is harmless', async () => {
  const plan = { title: 'Day', scenes: [{ summary: 'Mara walks to the harbour.', cast: ['Mara'], mature: 'none', words: 300, beats: [{ goal: 'g', words: 300 }] }] };
  const draft = (/** @type {any} */ n, /** @type {string} */ host) => {
    let sent = '';
    const write = director.localWriter({ host, model: 'm', generate: async (/** @type {any} */ _h, /** @type {any} */ o) => { sent += o.prompt; return { text: ` ${'She walked on. '.repeat(120)}` }; }, tags: async () => [{ name: 'm', size: 7e9 }] });
    return director.draftChapter(n, {}, { model: 'm', direct: async () => structuredClone(plan), helper: async () => ({ minorRisk: 'none' }), write }).then(() => sent, (/** @type {any} */ e) => ({ code: e.code, sent }));
  };
  const last = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-privacy-')), 'P'), hot = last.nextChapterPath('Cabin');
  last.write(hot, `# Cabin\n\n${EXPLICIT}\n`);
  assert.match(await draft(last, 'http://10.0.0.9:11434'), /collarbone/);   // not marked: as before
  guard.setLevel(last, hot, 'sexual');
  assert.deepEqual(await draft(last, 'http://10.0.0.9:11434'), { code: 'MATURE_REMOTE', sent: '' });
  assert.match(await draft(last, 'http://127.0.0.1:11434'), /collarbone/);
});
