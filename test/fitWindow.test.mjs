// Nothing is cut without a trace (ADR 129): Ollama drops the start of a prompt that is too long, silently.
import { test, vi, beforeEach, afterEach } from 'vitest';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { fitWindow } = require('../electron/ai/fitWindow.cjs');
const { estTokens } = require('../electron/ai/promptBuilder.cjs');
const settings = require('../electron/core/settings.cjs');
const ollama = require('../electron/ai/providers/ollama.cjs');
const residency = require('../electron/ai/residency.cjs');
const llm = require('../electron/ai/llm.cjs');
const { deps } = require('../electron/ai/brainstormDeps.cjs');

const text = (word, tokens) => `${word} line of words\n`.repeat(Math.ceil(tokens * 3.6 / (word.length + 15)));
const size = ms => ms.reduce((n, m) => n + estTokens(m.content), 0);
const S = { role: 'system', content: 'RULES' };

test('what fits is sent as it is', () => {
  const ms = [S, { role: 'user', content: 'Hi' }];
  assert.deepEqual(fitWindow(ms, 8192, 1000), { messages: ms, cut: 0, forgot: 0 });
});

test('the oldest messages of the conversation go first; the rules and the new message stay whole', () => {
  const talk = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `${i}: ${text('talk', 1000)}` }));
  const r = fitWindow([S, ...talk, { role: 'user', content: 'NOW' }], 8192, 2000);
  assert.ok(size(r.messages) <= 8192 - 2000);
  assert.equal(r.messages[0].content, 'RULES'); assert.equal(r.messages.at(-1).content, 'NOW');
  assert.ok(r.messages.at(-2).content.startsWith('9:'), 'the newest stays'); assert.ok(r.forgot >= 4); assert.equal(r.cut, 0);
});

test('a message that is too long keeps its start and its end, with a mark in between', () => {
  const r = fitWindow([S, { role: 'user', content: `START\n${text('plan', 20000)}THE TASK` }], 8192, 2000);
  const p = r.messages[1].content;
  assert.ok(size(r.messages) <= 8192 - 2000);
  assert.ok(p.startsWith('START') && p.endsWith('THE TASK') && p.includes('left out here')); assert.ok(r.cut > 10000);
});

let sent;
beforeEach(() => {
  sent = [];
  vi.spyOn(settings, 'get').mockReturnValue({ ...settings.get(), backend: 'ollama', ollamaModel: 'm', helperModel: 'h', numCtx: 8192, ollamaHost: 'http://127.0.0.1:1' });
  vi.spyOn(residency, 'ensureOnly').mockResolvedValue({});
});
afterEach(() => vi.restoreAllMocks());
const reply = list => vi.spyOn(ollama, 'chat').mockImplementation(async (_h, o) => { sent.push(structuredClone({ messages: o.messages, options: o.options })); const [t, reason] = list[Math.min(sent.length, list.length) - 1]; o.onEnd?.({ doneReason: reason }); return t; });

test('every local call goes through it, and the author is told', async () => {
  reply([['{"a":1}', 'stop']]);
  const said = [];
  const r = await llm.complete({ guard: { purpose: 'test' }, system: 'RULES', prompt: `${text('plan', 20000)}TASK`, schema: {}, maxTokens: 1000, onStage: m => said.push(m) });
  assert.ok(size(sent[0].messages) <= 7192); assert.equal(sent[0].options.num_ctx, 8192);
  assert.ok(r.cut > 0); assert.match(said.join(), /too long for m/);
});

test('an answer that ran out of room is asked again with more room, not the same way again', async () => {
  reply([['{"a": "unfin', 'length'], ['{"a":1}', 'stop']]);
  const r = await llm.complete({ guard: { purpose: 'test' }, prompt: 'P', schema: {}, maxTokens: 1000 });
  assert.deepEqual(r.value, { a: 1 });
  assert.equal(sent[0].options.num_predict, 1000); assert.equal(sent[1].options.num_predict, 2000);
});

test('the brainstorm helper uses the same window and has room for a whole merged entry', async () => {
  reply([['{"a":1}', 'stop']]);
  await deps().local({ purpose: 'brainstorm.merge', system: 'RULES', prompt: `${text('bible', 20000)}TASK`, schema: {} });
  assert.equal(sent[0].options.num_ctx, 8192); assert.ok(sent[0].options.num_predict >= 1800);
  assert.ok(size(sent[0].messages) <= 8192 - 1800); assert.ok(sent[0].messages[1].content.endsWith('TASK'));
});
