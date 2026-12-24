// What the writing AI is told about a long story (ADR 130): the chapter director, the scene writer, the whole-chapter writer, the notes desk and the rule check.
import { test, vi, beforeEach, afterEach } from 'vitest';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'fs';
import os from 'os';
import path from 'path';
const require = createRequire(import.meta.url);
const planner = require('../electron/core/planner.cjs');
const director = require('../electron/core/director.cjs');
const pipeline = require('../electron/core/pipeline.cjs');
const reconcile = require('../electron/core/reconcile.cjs');
const notes = require('../electron/core/notes.cjs');
const llm = require('../electron/ai/llm.cjs');
const settings = require('../electron/core/settings.cjs');
const { estTokens } = require('../electron/ai/fitWindow.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const filler = 'plain words about something that does not matter for this. '.repeat(4);
const NAMES = 'Arlen Bodo Cass Dorit Edda Falk Gesa Hanno Ilsa Jorn Kaja Lute Minna Nils Oda Piet Quill Rike Sven Tilda'.split(' ').flatMap(x => [x, `${x}ric`]);
const LAST = NAMES.at(-1);
/** 40 people, places and groups, 200 chapters. */
function long() {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-recall-')), 'Long');
  const s = planner.fresh('Long', { spark: 'x' });
  s.values = { 'core.premise': 'Wren lights the lamps.', 'core.ending': 'The sea takes the last lamp.', 'style.pov': 'Close third, past tense.', 'style.dialogue': 'Nobody explains a joke.' };
  s.lists = { rules: [{ name: 'Cost', fields: { rule: 'Every flame takes a memory.' } }], cast: NAMES.map(x => ({ name: x, fields: { role: `${x} works. ${filler}`, voice: `${x} whispers.` } })),
    places: NAMES.map(x => ({ name: `${x}port`, fields: { look: `${x}port has blue doors. ${filler}` } })), factions: NAMES.map(x => ({ name: `${x} League`, fields: { goal: `${x} League wants salt. ${filler}`, secrets: `${x} League is broke.` } })) };
  s.started = true;
  n.store('setup.json', s); planner.writeDocs(n, s);
  n.store('chapter-log.json', Array.from({ length: 200 }, (_, i) => ({ number: i + 1, path: `C/${i + 1}.md`, title: `T${i + 1}`, summary: i === 30 ? `Wren hides the brass key in ${LAST}port.` : `${filler} Event ${i + 1}.` })));
  return n;
}
beforeEach(() => { vi.spyOn(settings, 'get').mockReturnValue({ ...settings.get(), backend: 'ollama', numCtx: 16384 }); vi.spyOn(llm, 'backend').mockReturnValue('ollama'); });
afterEach(() => vi.restoreAllMocks());

test('the director’s prompt fits, and holds the place named in the note, the rules, the last chapters and the old one that matters', async () => {
  const seen = [];
  await assert.rejects(director.draftChapter(long(), { note: `Wren goes back to ${LAST}port for the brass key.` }, { model: 'm', write: async () => '', direct: async o => { seen.push(o); throw new Error('stop'); } }), /stop/);
  const p = seen[0].prompt;
  assert.ok(estTokens(p) + estTokens(seen[0].system) <= 16384 - 4096, String(estTokens(p)));
  for (const x of [`${LAST}port has blue doors`, 'Every flame takes a memory', 'The sea takes the last lamp', 'Event 200.', 'hides the brass key', `${NAMES[20]} League`]) assert.ok(p.includes(x), x);
});

test('a director with a large window gets everything', async () => {
  const seen = [];
  await assert.rejects(director.draftChapter(long(), {}, { model: 'm', window: 180000, write: async () => '', direct: async o => { seen.push(o.prompt); throw new Error('stop'); } }), /stop/);
  for (const x of NAMES) assert.ok(seen[0].includes(`${x}port has blue doors`));
  assert.ok(!seen[0].includes('NOT SHOWN HERE'));
});

test('the scene writer’s codex knows places and groups too, but not their secrets', () => {
  const c = director.context(long());
  assert.match(c.codex.find(e => e.name === `${LAST}port`).text, /blue doors/);
  const g = c.codex.find(e => e.name === `${LAST} League`);
  assert.ok(/wants salt/.test(g.text) && !/broke/.test(g.text));
  assert.match(c.rules, /Every flame takes a memory/);
});

test('when the last two chapters are too long for the writer, the older one is shortened, not the newest', () => {
  const n = long(), log = n.load('chapter-log.json');
  log.at(-1).summary = `${'New things happen here. '.repeat(40)}THE NEWEST END.`; log.at(-2).summary = `${'Older things. '.repeat(200)}THE OLDER END.`;
  n.store('chapter-log.json', log);
  const s = director.context(n).summary;
  assert.ok(s.includes('THE NEWEST END.') && !s.includes('THE OLDER END.') && s.includes('Chapter 199'));
});

test('the whole-chapter writer: brief, Story Bible and log fit the window, by what the chapter is about', () => {
  const n = long();
  const r = pipeline.packReference(pipeline.referenceBlocks(n, pipeline.nextInfo(n, 'auto'), ''), 7000, `Wren goes back to ${LAST}port for the brass key.`);
  assert.ok(estTokens(r.text) <= 7000, String(estTokens(r.text)));
  assert.ok(r.shortened.length > 0);
  for (const x of [`${LAST}port`, 'Every flame takes a memory', 'Event 200.', 'Close third, past tense', 'Nobody explains a joke']) assert.ok(r.text.includes(x), x);
});

test('the notes desk and Muse fit the window and know what the author writes about', async () => {
  const seen = [];
  vi.spyOn(llm, 'complete').mockImplementation(async o => { seen.push(o); return { value: { answer: 'ok' } }; });
  const n = long();
  await notes.send(n, `What do we know about ${LAST}port?`);
  await notes.museSend(n, `Tell me about ${LAST} League.`);
  for (const o of seen) assert.ok(estTokens(o.system) + estTokens(o.prompt) <= 16384 - 4096, String(estTokens(o.prompt)));
  assert.ok(seen[0].prompt.includes(`${LAST}port has blue doors`)); assert.ok(seen[1].prompt.includes(`${LAST} League wants salt`));
});

test('checking a whole long plan against the rules happens in parts; every entry is checked once', async () => {
  const seen = [];
  const run = await reconcile.check(long(), { all: true, room: 40000 }, async o => { seen.push(o.prompt); return { conflicts: [{ entry: 'field:core.premise', rule: 'list:rules:Cost:rule', evidence: 'e' }] }; });
  assert.ok(seen.length > 1);
  for (const p of seen) { assert.ok(p.length <= 40000, String(p.length)); assert.ok(p.includes('Every flame takes a memory')); }
  const checked = seen.map(p => p.split('THE ESTABLISHED PLAN')[0]).join('\n');
  for (const x of NAMES) assert.equal(checked.split(`[list:places:${x}port:look]`).length, 2, x);
  assert.equal(run.conflicts.length, 1, 'the same conflict from several parts counts once');
});

test('taking over a novel: every document goes in, whole for a large model, and it fits a small one', () => {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-recall-')), 'Old');
  n.write('Story Bible.md', `# Story Bible\n\n## Cast\n${NAMES.map(x => `- **${x}**: ${x} works. ${filler}`).join('\n')}\n`);
  n.write('Reference Material/Zones.md', `# Zones\n\n${NAMES.map(x => `- **${x}zone**: ${x} fog. ${filler}`).join('\n')}\n`);
  const all = planner.adoptMessage(n), small = planner.adoptMessage(n, { room: 9000 });
  for (const x of NAMES) assert.ok(all.includes(`${x} works`) && all.includes(`${x} fog`), x);
  assert.ok(small.length < 9300, String(small.length));
  assert.ok(small.includes('Story Bible.md') && small.includes('Zones.md'));
});

test('rewriting a passage knows the people it names and the rules, not the secrets', async () => {
  const seen = [];
  vi.spyOn(llm, 'complete').mockImplementation(async o => { seen.push(o.prompt); return { value: 'New text.' }; });
  const n = long();
  await pipeline.rewritePassage(n, `${LAST} waited in ${LAST}port with the ${LAST} League.`, 'tighten', { facts: t => director.factsFor(n, t) });
  assert.match(seen[0], /blue doors/); assert.match(seen[0], /Every flame takes a memory/);
  assert.doesNotMatch(seen[0], /is broke/); assert.ok(!seen[0].includes(`${NAMES[0]}port has`));
});

test('a large roadmap is sent as the entries the chapter names', () => {
  const roadmap = require('../electron/core/roadmap.cjs');
  const map = roadmap.normalize({ nodes: NAMES.concat('Zed').map((x, i) => ({ id: `n${i}`, kind: 'character', title: `${x} Voss` })), links: [] });
  const p = roadmap.packet(map, [], { includeProposed: true, about: 'Bodoric opens the door.' });
  assert.ok(p.includes('Bodoric Voss `n3`') && !p.includes('Zed Voss')); assert.match(p, /and \d+ others/);
  assert.ok(roadmap.packet(map, [], { includeProposed: true }).includes('Zed Voss'), 'without a text: all');
});
