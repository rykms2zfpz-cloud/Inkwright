// What a small model is told about a long story (ADR 130): the plan in every planning step, the look-up before the outline.
import { test, vi, beforeEach, afterEach } from 'vitest';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'fs';
import os from 'os';
import path from 'path';
const require = createRequire(import.meta.url);
const planner = require('../electron/core/planner.cjs');
const outline = require('../electron/core/outline.cjs');
const llm = require('../electron/ai/llm.cjs');
const settings = require('../electron/core/settings.cjs');
const { estTokens } = require('../electron/ai/fitWindow.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const filler = 'plain words about something that does not matter for this. '.repeat(6);
const NAMES = ['Arlen', 'Bodo', 'Cass', 'Dorit', 'Edda', 'Falk', 'Gesa', 'Hanno', 'Ilsa', 'Jorn', 'Kaja', 'Lute', 'Minna', 'Nils', 'Oda', 'Piet', 'Quill', 'Rike', 'Sven', 'Tilda'];
function long() {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-recall-')), 'Long');
  const s = planner.fresh('Long', { spark: 'x' });
  s.values = { 'core.premise': 'Wren lights the lamps.', 'core.ending': 'The sea takes the last lamp.' };
  s.lists = { rules: [{ name: 'Cost', fields: { rule: 'Every flame takes a memory.' } }], cast: NAMES.map(x => ({ name: x, fields: { role: `${filler}${x} keeps a secret.` } })), places: NAMES.map(x => ({ name: `${x}port`, fields: { look: `${filler}Seen from ${x}port.` } })), factions: NAMES.map(x => ({ name: `${x} League`, fields: { goal: filler } })) };
  s.started = true; s.card = { topic: 'core', question: 'What does Tilda want?' };
  n.store('setup.json', s);
  return n;
}
let seen, backend;
beforeEach(() => {
  seen = []; backend = 'ollama';
  vi.spyOn(settings, 'get').mockReturnValue({ ...settings.get(), backend: 'ollama', numCtx: 16384 });
  vi.spyOn(llm, 'backend').mockImplementation(() => backend);
  vi.spyOn(llm, 'complete').mockImplementation(async o => { seen.push(o); return { value: { react: 'ok', next: { topic: 'core', problem: 'p', question: 'What does Tilda want?', options: [] } } }; });
});
afterEach(() => vi.restoreAllMocks());

test('a model on this PC gets the plan in every step, not only the first, and it fits', async () => {
  const n = long();
  for (let i = 0; i < 6; i++) await planner.turn(n, `[ANSWER] to “What does Tilda want?”: In their own words: answer ${i}`);
  for (const o of seen) {
    for (const x of ['Wren lights the lamps', 'The sea takes the last lamp', 'Every flame takes a memory', 'Tilda keeps a secret']) assert.ok(o.prompt.includes(x), x);
    for (const x of NAMES) assert.ok(o.prompt.includes(`${x}port`), `${x}port is known by name`);
    assert.ok(estTokens(o.system) + estTokens(o.prompt) + (o.history || []).reduce((a, h) => a + estTokens(h.content), 0) + o.maxTokens <= 16384);
  }
  assert.ok(seen.at(-1).history.length > 0);
});

test('Claude is told the plan as it stands again after some answers', async () => {
  backend = 'claude';
  const n = long();
  for (let i = 0; i < 9; i++) { const s = n.load('setup.json'); const m = planner.answerAction(s, [], `answer ${i}`); n.store('setup.json', s); await planner.turn(n, m); }
  const told = seen.map(o => o.prompt.includes('THE PLAN AS IT STANDS NOW') && o.prompt.includes('Every flame takes a memory'));
  assert.deepEqual(told.map((t, i) => (t ? i : -1)).filter(i => i >= 0), [8]);
});

test('the outline looks up what did not fit, once per part, and the check sees the same notes', async () => {
  const n = long(), asked = [], prompts = [];
  let offered = [];
  outline.setStory(n, 'Wren goes from port to port.', { total: 5 });
  await outline.generate(n, { plan: planner.digest(n.load('setup.json')), setup: {}, from: 1, total: 5, budget: 11000 }, { by: 'x', ask: async o => {
    if (o.prompt.includes('NOTES YOU CAN LOOK UP')) { asked.push(o); offered = [...o.prompt.matchAll(/^- (\w+) \((?:cast|places)\)/gm)].map(m => m[1]); return { lookup: [offered.at(-1)] }; }
    prompts.push(o.prompt);
    return o.prompt.includes('TO CHECK') ? { conflicts: [] } : { chapters: [] };
  } });
  assert.equal(asked.length, 1); assert.match(asked[0].prompt, /Outline chapters 1 to 5/);
  assert.ok(offered.length > 3);
  const whole = (/** @type {string} */ x) => prompts[0].includes(`Seen from ${x}.`) || prompts[0].includes(`${x} keeps a secret.`);
  assert.ok(whole(offered.at(-1)), 'the note it asked for');
  assert.ok(!whole(offered.at(-2)), 'one it did not ask for');
  assert.ok(prompts.every(p => p.length <= 11000));
});

test('when everything fits, nothing extra is asked', async () => {
  const n = long(), prompts = [];
  outline.setStory(n, 'S.', { total: 2 });
  await outline.generate(n, { plan: planner.digest(n.load('setup.json')), setup: {}, from: 1, total: 2, check: false }, { by: 'x', ask: async o => { prompts.push(o.prompt); return { chapters: [] }; } });
  assert.equal(prompts.length, 1); assert.ok(prompts[0].includes('Seen from Bodoport'));
});
