// M7: a non-explicit local summary per chapter (HANDOFF Part 4 P0 item 1). The local helper writes 3–6 sentences of
// plot events and character changes; explicit chapters use only this summary wherever Claude could see it.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const summary = require('../electron/core/summary.cjs');
const guard = require('../electron/ai/guard.cjs');
const director = require('../electron/core/director.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const SCENE = 'Mara closed the shutters of the lamp room and turned to Teo, and the storm hammered the glass while they talked late into the night about the wreck.';
function novelFixture() {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-sum-')));
  novel.write('Chapters/01 Storm.md', '# Storm\n\nMara watched the sea.');
  novel.write('Chapters/02 Night.md', `# Night\n\n${SCENE}`);
  novel.store('setup.json', { title: 'T', lists: { characters: [] } });
  novel.store('chapter-log.json', [
    { number: 1, path: 'Chapters/01 Storm.md', title: 'Storm', summary: 'Teo washes ashore.' },
    { number: 2, path: 'Chapters/02 Night.md', title: 'Night', summary: 'Mara and Teo, finally.' },
  ]);
  return novel;
}

test('the local summary replaces the chapter-log summary and is marked local', async () => {
  const novel = novelFixture();
  const seen = [];
  const r = await summary.summarizeChapter(novel, 'Chapters/02 Night.md', { summarize: async t => { seen.push(t); return 'Mara hides Teo in the lamp room. They talk about the wreck. Teo admits he was the pilot.'; } });
  assert.equal(r.source, 'local');
  assert.ok(seen[0].includes('storm hammered'), 'the helper reads the chapter text');
  assert.ok(!seen[0].startsWith('# Night'), 'without the heading');
  const e = novel.load('chapter-log.json', []).find(x => x.path === 'Chapters/02 Night.md');
  assert.equal(e.summarySource, 'local');
  assert.equal(e.summary, 'Mara hides Teo in the lamp room. They talk about the wreck. Teo admits he was the pilot.');
});

test('sentences with sexual detail are dropped, and the summary is capped at 6 sentences', () => {
  const s = summary.clean('Mara hides Teo. They have sex in the lamp room. Sie schlafen miteinander. A. B. C. D. E. F.');
  assert.ok(!/sex|schlafen/i.test(s));
  assert.equal(s.split(/(?<=[.!?])\s+/).length, 6);
  assert.ok(s.startsWith('Mara hides Teo.'));
});

test('a summary that quotes the explicit chapter is withheld, never stored for Claude', async () => {
  const novel = novelFixture();
  guard.setLevel(novel, 'Chapters/02 Night.md', 'sexual');
  const r = await summary.summarizeChapter(novel, 'Chapters/02 Night.md', { summarize: async () => `Teo and Mara talk. ${SCENE}` });
  assert.equal(r.source, 'withheld');
  const e = novel.load('chapter-log.json', []).find(x => x.path === 'Chapters/02 Night.md');
  assert.equal(e.summarySource, 'withheld');
  assert.ok(!e.summary.includes('storm hammered'));
});

test('an empty or failed helper answer leaves the old summary and says why', async () => {
  const novel = novelFixture();
  await assert.rejects(summary.summarizeChapter(novel, 'Chapters/02 Night.md', { summarize: async () => '   ' }), /no summary/i);
  await assert.rejects(summary.summarizeChapter(novel, 'Chapters/02 Night.md', { summarize: async () => { throw new Error('connect ECONNREFUSED'); } }), /ECONNREFUSED|helper/i);
  assert.equal(novel.load('chapter-log.json', [])[1].summary, 'Mara and Teo, finally.');
});

test('the local summarizer refuses a host or model that is not on this PC', async () => {
  await assert.rejects(summary.localSummarizer({ host: 'http://10.0.0.5:11434', model: 'nemo', chat: async () => 'x' })('text'), /this PC/);
  await assert.rejects(summary.localSummarizer({ host: 'http://127.0.0.1:11434', model: 'gpt-oss:120b-cloud', chat: async () => 'x' })('text'), /downloaded/);
  let req;
  const out = await summary.localSummarizer({ host: 'http://127.0.0.1:11434', model: 'nemo', chat: async (h, o) => { req = o; return ' Mara hides Teo. '; } })('CHAPTER');
  assert.equal(out, 'Mara hides Teo.');
  assert.match(req.messages[0].content, /no sexual detail/i);
  assert.equal(req.messages[1].content, 'CHAPTER');
});

test('the director shows Claude only the local summary of an explicit chapter, or a neutral line', () => {
  const novel = novelFixture();
  guard.setLevel(novel, 'Chapters/02 Night.md', 'sexual');
  let ctx = director.context(novel);
  assert.ok(!ctx.logText.includes('Mara and Teo, finally.'));
  assert.ok(!ctx.summary.includes('Mara and Teo, finally.'));
  assert.match(ctx.logText, /explicit chapter/i);
  assert.ok(ctx.logText.includes('Teo washes ashore.'), 'other chapters are unchanged');
  const log = novel.load('chapter-log.json', []);
  log[1] = { ...log[1], summary: 'They spend the night together; Teo admits he was the pilot.', summarySource: 'local' };
  novel.store('chapter-log.json', log);
  ctx = director.context(novel);
  assert.ok(ctx.logText.includes('Teo admits he was the pilot.'));
});

test('live check 2026-12-14: thinking models (qwen3) spent the token budget thinking and cut the summary off', async () => {
  let req;
  await summary.localSummarizer({ host: 'http://127.0.0.1:11434', model: 'qwen3:14b', chat: async (h, o) => { req = o; return 'x.'; } })('CHAPTER');
  assert.equal(req.think, false);
});

test('a summary cut off mid-sentence loses the broken end', () => {
  assert.equal(summary.clean('Wren finds the lamp. She doubts her role. Then she discovers an inconsistency in the lamplighters'), 'Wren finds the lamp. She doubts her role.');
  assert.equal(summary.clean('Wren discovers an inconsistency in the lamplighters'), 'Wren discovers an inconsistency in the lamplighters…', 'a lone fragment is kept, marked as cut');
});

test('ollama.chat passes think only when asked', async () => {
  const http = require('http');
  const bodies = [];
  const srv = await new Promise(resolve => { const v = http.createServer((req, res) => {
    let b = ''; req.on('data', d => (b += d));
    req.on('end', () => { bodies.push(JSON.parse(b)); res.writeHead(200, { 'content-type': 'application/x-ndjson' }); res.end('{"message":{"content":"ok"},"done":true}\n'); });
  }).listen(0, '127.0.0.1', () => resolve(v)); });
  const host = `http://127.0.0.1:${srv.address().port}`;
  const ollama = require('../electron/ai/providers/ollama.cjs');
  try {
    await ollama.chat(host, { model: 'm', messages: [], think: false });
    await ollama.chat(host, { model: 'm', messages: [] });
  } finally { srv.close(); }
  assert.equal(bodies[0].think, false);
  assert.ok(!('think' in bodies[1]));
});
