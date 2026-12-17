// Voice Lab C8 (ADR 060): a novel's preset voice — the choice, what the writer loads, the fallback, the per-scene
// opt-out. Offline: fake KoboldCpp runner, stubbed director.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const nv = require('../electron/voice/novelVoice.cjs');
const preset = require('../electron/voice/preset.cjs');
const director = require('../electron/core/director.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const tmp = (/** @type {string} */ p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const WRITER = 'E:/m/Rocinante-X-12B-v1-Q5_K_M.gguf';

function setup() {
  const userData = tmp('inkwright-nv-');
  const novel = createNovel(tmp('inkwright-nvn-'));
  novel.store('setup.json', { title: 'T', values: {}, lists: {} });
  const gguf = path.join(preset.voicesDir(userData), 'keeper', 'adapter.gguf');
  fs.mkdirSync(path.dirname(gguf), { recursive: true });
  fs.writeFileSync(gguf, 'GGUF');
  preset.save(userData, { slug: 'keeper', name: 'The Keeper voice', books: [{ title: 'The Quiet Keeper', author: 'A', sha256: 'a'.repeat(64) }], baseModel: 'Rocinante-X-12B-v1',
    adapter: { path: gguf, sha256: 'b'.repeat(64), rank: 16, epochs: 2 }, ollamaModel: null, koboldModel: WRITER, sceneTypes: [], metrics: { baseline: null, final: null }, runId: 'r' });
  return { userData, novel, gguf };
}
const KOBOLD = { writerBackend: 'koboldcpp', koboldModel: WRITER, ollamaModel: 'x' };

test('the choice lives in voice.json; "Preset voice: <name>" fills an empty style.voice only', () => {
  const { userData, novel } = setup();
  assert.deepEqual(nv.get(novel), { schemaVersion: 1, preset: null, strength: 1, used: [] });
  const r = nv.set(novel, userData, { preset: 'keeper', strength: 0.7 });
  assert.equal(r.filled, true);
  assert.deepEqual(novel.load(nv.FILE), { schemaVersion: 1, preset: 'keeper', strength: 0.7, used: [] });
  assert.equal(novel.load('setup.json').values['style.voice'], 'Preset voice: The Keeper voice');
  assert.ok(!('preset' in novel.load('setup.json')), 'not in setup.json');
  const s = novel.load('setup.json'); s.values['style.voice'] = 'wry, spare, cold'; novel.store('setup.json', s);
  assert.equal(nv.set(novel, userData, { preset: 'keeper' }).filled, false);
  assert.equal(novel.load('setup.json').values['style.voice'], 'wry, spare, cold', 'the author\'s words are kept');
  assert.equal(nv.set(novel, userData, { preset: 'keeper', strength: 5 }).choice.strength, 1);
  assert.equal(nv.set(novel, userData, { preset: 'keeper', strength: 0.01 }).choice.strength, 0.3);
  assert.throws(() => nv.set(novel, userData, { preset: 'nope' }), /not in the Voice Lab/);
  assert.equal(nv.set(novel, userData, { preset: null }).choice.preset, null);
});

test('resolve: KoboldCpp gets --lora; a missing file, another base or a remote KoboldCpp fall back with a notice', () => {
  const { userData, novel, gguf } = setup();
  nv.set(novel, userData, { preset: 'keeper', strength: 0.8 });
  const choice = nv.get(novel);
  const list = () => preset.list(userData, WRITER);
  assert.deepEqual(nv.resolve({ ...choice, preset: null }, list(), KOBOLD), { active: false, name: '', preset: null, lora: '', loramult: 1, ollamaModel: '', notice: '' });
  const ok = nv.resolve(choice, list(), KOBOLD);
  assert.deepEqual([ok.active, ok.lora, ok.loramult, ok.notice], [true, gguf, 0.8, '']);
  assert.match(nv.resolve(choice, list(), { ...KOBOLD, koboldModel: '' }).notice, /needs Inkwright to start KoboldCpp.*plain writer/);
  assert.match(nv.resolve(choice, preset.list(userData, 'E:/m/Cydonia-24B-v4.3-Q4_K_M.gguf'), KOBOLD).notice, /needs retraining\. This chapter is written with the plain writer\./);
  assert.match(nv.resolve(choice, list(), { writerBackend: 'ollama', ollamaModel: 'hf.co/x/Rocinante-X-12B-v1-GGUF:Q5_K_M' }).notice, /works with KoboldCpp/);
  const withOllama = list().map(p => ({ ...p, ollamaModel: 'inkwright-voice-keeper' }));
  assert.equal(nv.resolve(choice, withOllama, { writerBackend: 'ollama', ollamaModel: 'hf.co/x/Rocinante-X-12B-v1-GGUF:Q5_K_M' }).ollamaModel, 'inkwright-voice-keeper');
  fs.rmSync(gguf);
  const gone = nv.resolve(choice, list(), KOBOLD);
  assert.equal(gone.active, false);
  assert.match(gone.notice, /no adapter file on this PC/);
  assert.match(nv.resolve(choice, [], KOBOLD).notice, /not in the Voice Lab on this PC/);
});

test('opt-out phrases and the record of use', () => {
  for (const t of ['use preset voice for this scene: no', 'Preset voice: no', 'note. PRESET VOICE : No.']) assert.ok(nv.optOut(t), t);
  for (const t of ['preset voice: yes', 'the voice: no', '']) assert.ok(!nv.optOut(t), t);
  const { novel } = setup();
  nv.recordUse(novel, { preset: 'keeper', name: 'K', chapter: 'The Lamp Room' });
  assert.equal(nv.get(novel).used[0].chapter, 'The Lamp Room');
});

test('the writer: KoboldCpp starts with --lora at the chosen strength; an Ollama voice swaps the writer model', async () => {
  /** @type {any[]} */
  const starts = [];
  const kobold = { ensure: async (/** @type {any} */ o) => { starts.push(o); return { started: true }; }, stop: async () => false };
  const s = { ollamaHost: 'http://127.0.0.1:11434', ollamaModel: 'x', helperModel: '', writerBackend: 'koboldcpp', koboldHost: 'http://127.0.0.1:5001', koboldExe: 'k.exe', koboldModel: WRITER, director: 'claude' };
  const voice = { active: true, name: 'The Keeper voice', lora: 'V.gguf', loramult: 0.8, ollamaModel: '' };
  const d = director.realDeps(s, { kobold, unloadAll: async () => [], voice });
  assert.equal(d.voice, 'The Keeper voice');
  assert.match(d.model, /\+ The Keeper voice/);
  const r = await d.phase('writer');
  assert.deepEqual([starts[0].lora, starts[0].loramult], ['V.gguf', 0.8]);
  assert.match(r.model, /with the voice/);
  await d.phase('writer', { voice: false });
  assert.equal(starts[1].lora, undefined, 'a scene without the voice');
  const plain = director.realDeps(s, { kobold, unloadAll: async () => [] });
  await plain.phase('writer');
  assert.equal(starts[2].lora, undefined);
  assert.equal(plain.voice, '');
  const o = director.realDeps({ ...s, writerBackend: 'ollama' }, { voice: { ...voice, lora: '', ollamaModel: 'inkwright-voice-keeper' } });
  assert.equal(o.model, 'inkwright-voice-keeper');
});

test('a scene whose card says "preset voice: no" is written without the voice; the draft says which voice wrote it', async () => {
  const novel = createNovel(tmp('inkwright-nvd-'));
  novel.store('setup.json', { title: 'T', values: {}, lists: {} });
  const plan = { title: 'Two', scenes: [
    { summary: 'Mara waits.', cast: ['Mara'], mature: 'none', words: 600, beats: [{ goal: 'Waiting', words: 600 }] },
    { summary: 'A letter, read aloud. Preset voice: no', cast: ['Mara'], mature: 'none', words: 600, beats: [{ goal: 'The letter', words: 600 }] },
    { summary: 'Night.', cast: ['Mara'], mature: 'none', words: 600, beats: [{ goal: 'Night', words: 600 }] } ] };
  /** @type {any[]} */
  const phases = [];
  const w = Array.from({ length: 600 }, (_, i) => `word${i % 50}`).join(' ');
  const deps = { direct: async () => plan, write: async () => w, helper: async () => ({ minorRisk: 'none' }), model: 'K', voice: 'The Keeper voice',
    phase: async (/** @type {string} */ role, /** @type {any} */ o) => { if (role !== 'director') phases.push([role, o?.voice]); return { swapped: false }; } };
  const r = await director.draftChapter(novel, {}, /** @type {any} */ (deps));
  assert.deepEqual(phases, [['writer', true], ['writer', false], ['writer', true]]);
  assert.equal(r.voice, 'The Keeper voice');
  const all = /** @type {any[]} */ ([]);
  await director.draftChapter(novel, { note: 'preset voice: no' }, /** @type {any} */ ({ ...deps, phase: async (/** @type {string} */ role, /** @type {any} */ o) => { if (role !== 'director') all.push(o?.voice); return { swapped: false }; } }));
  assert.deepEqual(all, [false], 'the chapter note turns it off for every scene (one switch)');
});
