// M4 step 3: model residency between phases (HANDOFF Part 4 P0 item 4). One local model in memory at a time:
// helper work is batched around writer phases, each switch unloads the other model first, and the swap time is shown.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const residency = require('../electron/ai/residency.cjs');
const director = require('../electron/core/director.cjs');
const gate = require('../electron/ai/minorGate.cjs');
const settings = require('../electron/core/settings.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

// ---------- residency.phases ----------
test('phases switch to the role\'s model, report the swap time, and stay quiet when nothing changes', async () => {
  const loaded = new Set();
  const calls = [];
  const ensure = async (host, model) => {
    calls.push(model);
    const unloaded = [...loaded].filter(m => m !== model);
    const had = loaded.has(model);
    loaded.clear(); loaded.add(model);
    return { unloaded, loadedMs: had ? 0 : 1200, gpu: 1 };
  };
  const stages = [], swaps = [];
  const phase = residency.phases('http://127.0.0.1:11434', { writer: 'nemo:12b', helper: 'qwen3:8b' }, { ensure, onStage: s => stages.push(s), onSwap: s => swaps.push(s) });
  const w = await phase('writer');
  assert.equal(w.swapped, true);
  assert.equal((await phase('writer')).swapped, false);
  await phase('helper');
  assert.deepEqual(calls, ['nemo:12b', 'nemo:12b', 'qwen3:8b']);
  assert.deepEqual(swaps.map(s => [s.role, s.model, s.unloaded]), [['writer', 'nemo:12b', []], ['helper', 'qwen3:8b', ['nemo:12b']]]);
  assert.ok(swaps.every(s => typeof s.ms === 'number' && s.ms >= 0));
  assert.equal(stages.filter(s => /^Switched to the (writer|helper) model/.test(s)).length, 2);
});

test('no helper model set: the helper role uses the writer model, so there is never a swap', async () => {
  const calls = [];
  const phase = residency.phases('h', { writer: 'nemo:12b', helper: '' }, { ensure: async (_h, m) => { calls.push(m); return { unloaded: [], loadedMs: 0, gpu: 1 }; } });
  await phase('helper'); await phase('writer');
  assert.deepEqual(calls, ['nemo:12b', 'nemo:12b']);
});

test('settings have a helper model, empty by default (= the writer model)', () => {
  settings.init(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-set-')));
  assert.equal(settings.get().helperModel, '');
});

// ---------- the quick gate between helper phases ----------
test('minorGate quick mode runs the bible and word checks without the helper', async () => {
  const bible = [{ name: 'Mara', aliases: [], age: '29', appearance: 'tall' }];
  const ok = await gate.check({ level: 'sexual', stage: 'after', cast: ['Mara'], bible, card: 'c', prior: '', output: 'She smiled.', quick: true });
  assert.equal(ok.ok, true);
  const bad = await gate.check({ level: 'sexual', stage: 'after', cast: ['Mara'], bible, card: 'c', prior: '', output: 'a teenager', quick: true });
  assert.equal(bad.ok, false);
  const unknown = await gate.check({ level: 'spicy', stage: 'after', cast: ['Mara'], bible, card: 'c', prior: '', quick: true });
  assert.equal(unknown.ok, false);
});

// ---------- the director batches helper work ----------
function novelFixture() {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-res-')));
  novel.store('setup.json', { title: 'T', lists: { characters: [{ name: 'Mara Venn', fields: { age: '29', look: 'tall' } }, { name: 'Teodor Hale', fields: { age: '34', look: 'broad' } }] } });
  novel.store('roadmap.json', { nodes: [{ id: 'a', kind: 'character', title: 'Mara Venn', aliases: ['Mara'] }, { id: 'b', kind: 'character', title: 'Teodor Hale', aliases: ['Teo'] }] });
  return novel;
}
const scene = (mature, n = 2) => ({ summary: `A ${mature} scene with Mara and Teo.`, cast: ['Mara', 'Teo'], mature, words: 1000, beats: Array.from({ length: n }, (_, i) => ({ goal: `g${i}`, words: 500 })) });
const PLAN = { title: 'Mixed', scenes: [scene('none'), scene('sexual', 3), scene('violence')] };

function deps(o = {}) {
  let current = null;
  const log = [];
  return {
    log,
    deps: {
      model: 'nemo:12b',
      direct: async () => o.plan || PLAN,
      phase: async role => { if (role !== current) log.push(role); current = role; return { swapped: true, ms: 1500, role, model: role === 'writer' ? 'nemo:12b' : 'qwen3:8b' }; },
      write: async () => { assert.equal(current, 'writer', 'the writer runs only in the writer phase'); log.push('w'); return 'They talked until dawn. '.repeat(125); },
      helper: async () => { assert.equal(current, 'helper', 'the helper runs only in the helper phase'); log.push('h'); return o.risk ? { minorRisk: o.risk } : { minorRisk: 'none' }; },
    },
  };
}

test('helper work is batched: the director turn first (ADR 036), then one helper check before and one after an explicit scene, writer beats in between', async () => {
  const { log, deps: d } = deps();
  const r = await director.draftChapter(novelFixture(), {}, d);
  assert.deepEqual(log, ['director', 'writer', 'w', 'w', 'helper', 'h', 'writer', 'w', 'w', 'w', 'helper', 'h', 'writer', 'w', 'w']);
  assert.equal(r.swaps.length, 5);
  assert.ok(r.swaps.every(s => s.ms === 1500 && ['writer', 'helper'].includes(s.role)));
});

test('the helper after an explicit scene sees the whole scene, and a risk discards the draft', async () => {
  const seen = [];
  const { deps: d } = deps({ plan: { title: 'x', scenes: [scene('sexual', 2)] }, risk: 'ambiguous' });
  const helper = d.helper;
  d.helper = async t => { seen.push(t); return helper(t); };
  const novel = novelFixture();
  await assert.rejects(director.draftChapter(novel, {}, d), e => e.code === 'MINOR_GATE');
  assert.equal(seen.length, 1, 'blocked at the first (before) check');
});

test('the after check of an explicit scene gets every beat of it', async () => {
  const seen = [];
  let n = 0;
  const { deps: d } = deps({ plan: { title: 'x', scenes: [scene('sexual', 3)] } });
  d.write = async () => `Beat-${++n} ` + 'They talked until dawn. '.repeat(40);
  d.phase = async () => ({ swapped: false });
  d.helper = async t => { seen.push(t); return { minorRisk: 'none' }; };
  await director.draftChapter(novelFixture(), {}, d);
  assert.equal(seen.length, 2);
  for (const b of ['Beat-1', 'Beat-2', 'Beat-3']) assert.ok(seen[1].includes(b), b);
});

// ---------- real deps from settings ----------
test('realDeps: writer and helper models from settings, each call in its own phase', async () => {
  const ensured = [], generated = [], chatted = [];
  const d = director.realDeps({ ollamaHost: 'http://127.0.0.1:11434', ollamaModel: 'nemo:12b', helperModel: 'qwen3:8b' }, {
    ensure: async (_h, m) => { ensured.push(m); return { unloaded: [], loadedMs: 10, gpu: 1 }; },
    generate: async (_h, o) => { generated.push(o.model); return { text: 'prose' }; },
    chat: async (_h, o) => { chatted.push(o.model); return '{"minorRisk":"none"}'; },
    tags: async () => [{ name: 'nemo:12b', size: 9e9 }],
    complete: async o => ({ value: { title: 't', scenes: [], purpose: o.guard.purpose } }),
  });
  assert.equal(d.model, 'nemo:12b');
  await d.phase('writer'); assert.equal(await d.write({ prompt: 'p', options: {}, private: true }), 'prose');
  await d.phase('helper'); assert.deepEqual(await d.helper('scene'), { minorRisk: 'none' });
  assert.deepEqual(ensured, ['nemo:12b', 'qwen3:8b']);
  assert.deepEqual([generated, chatted], [['nemo:12b'], ['qwen3:8b']]);
  assert.equal((await d.direct({ guard: { purpose: 'scene-cards' } })).purpose, 'scene-cards');
});

test('realDeps without a writer model explains what to do', () => {
  assert.throws(() => director.realDeps({ ollamaHost: 'http://127.0.0.1:11434', ollamaModel: '', helperModel: '' }, {}), /writer model/i);
});
