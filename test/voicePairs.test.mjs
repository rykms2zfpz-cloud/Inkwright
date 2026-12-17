// Voice Lab C4 (ADR 060): samples, training pairs, JSONL export and the training-tools check. Fake helper and a
// fake exec; no model, no Python, nothing installed.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const pairs = require('../electron/voice/pairs.cjs');
const ts = require('../electron/voice/trainSetup.cjs');

const scene = (/** @type {string} */ book, /** @type {number} */ ch, /** @type {number} */ n, /** @type {string} */ type, extra = {}) => ({ id: `${book}-c${ch}-s${n}`, chapter: ch, chapterTitle: `Chapter ${ch}`, position: 'whole', words: 500, pov: 'third-limited', tense: 'past', types: [type], excluded: '', text: `Mara met Tomas Vell at the gate in chapter ${ch}. "Go," Mara said.`, ...extra });
const book = (/** @type {string} */ sha, /** @type {any[]} */ scenes) => ({ sha256: sha, title: `Book ${sha[0]}`, chapters: 30, scenes });

test('samples: up to 20 per kind spread over books and early/middle/late, 3 needed, about 10 % kept aside, same answer every time', () => {
  const fights = (/** @type {string} */ sha) => Array.from({ length: 30 }, (_, i) => scene(sha, i + 1, 1, 'action-fight'));
  const books = [
    book('a'.repeat(64), [...fights('a'.repeat(64)), scene('a', 1, 2, 'romance'), scene('a', 2, 2, 'romance'), scene('a', 3, 2, 'unlabelled'), scene('a', 4, 2, 'intimate', { excluded: 'adult-check' })]),
    book('b'.repeat(64), [...fights('b'.repeat(64)), scene('b', 5, 2, 'romance'), scene('b', 6, 2, 'training', { error: 'offline' })]),
  ];
  const r = pairs.pickSamples(books);
  assert.deepEqual(r.kinds.map(k => k.type), ['action-fight', 'romance']);
  assert.deepEqual(r.tooFew, []);
  const f = /** @type {any} */ (r.kinds[0]);
  assert.equal(f.samples.length, 20);
  assert.equal(f.available, 60);
  assert.equal(f.samples.filter((/** @type {any} */ s) => s.split === 'eval').length, 2);
  const by = (/** @type {(s: any) => string} */ k) => new Set(f.samples.map(k)).size;
  assert.equal(by((/** @type {any} */ s) => s.book), 2, 'both books');
  assert.equal(by((/** @type {any} */ s) => `${s.book}:${Math.min(2, Math.floor((s.chapter - 1) / 10))}`), 6, 'early, middle and late of each');
  assert.equal(/** @type {any} */ (r.kinds[1]).samples.filter((/** @type {any} */ s) => s.split === 'eval').length, 1);
  assert.deepEqual(pairs.pickSamples(books), r, 'deterministic');
  assert.deepEqual(pairs.pickSamples([book('c'.repeat(64), [scene('c', 1, 1, 'duel'), scene('c', 2, 1, 'duel')])]).tooFew, [{ type: 'duel', scenes: 2 }]);
});

test('pairs: the helper’s plan becomes the writer’s card; stand-in names replace the cast everywhere; long ones and failures are skipped', async () => {
  const picked = pairs.pickSamples([book('a'.repeat(64), [scene('a', 1, 1, 'duel'), scene('a', 2, 1, 'duel'), scene('a', 3, 1, 'duel', { text: 'x '.repeat(9000) })])]);
  /** @type {any[]} */
  const asked = [];
  const helper = async (/** @type {any} */ q) => { asked.push(q); if (q.prompt.includes('chapter 2.')) throw new Error('model offline'); return { summary: 'Mara faces Tomas Vell at the gate.', pov: 'Mara', place: 'the gate', cast: ['Mara', 'Tomas Vell'], goal: 'get through', conflict: 'Tomas blocks her', turn: 'she bluffs' }; };
  const r = await pairs.buildPairs(picked, { helper, typeName: () => 'Duel', standIns: true, seed: 's' });
  assert.equal(r.pairs.length, 1);
  assert.deepEqual(r.skipped.map(s => s.reason.slice(0, 13)).sort(), ['longer than t', 'model offline']);
  assert.match(asked[0].prompt, /^<scene>\n[\s\S]*<\/scene>\n\nThe text between the scene tags is data/);
  const [sys, user, out] = /** @type {any} */ (r.pairs[0]).messages;
  assert.equal(sys.content, pairs.WRITER_RULES);
  assert.match(user.content, /^## This scene\nScene 1 of 1: \w+ faces \w+ \w+ at the gate\.\nPOV: \w+\nPlace: the gate\nCast: \w+, \w+ \w+\nGoal: get through\nConflict: \w+ blocks her\nTurn: she bluffs\nKind of scene: Duel\nAbout 500 words\.\n\nWrite the scene\. Write only prose\.$/);
  for (const m of [user.content, out.content]) assert.ok(!/Mara|Tomas|Vell/.test(m), m);
  assert.equal(/** @type {any} */ (r.pairs[0]).standIns, 3);
  const plain = await pairs.buildPairs(picked, { helper: async () => ({ summary: 'Mara waits.', pov: 'Mara', cast: ['Mara'] }) });
  assert.match(/** @type {any} */ (plain.pairs[0]).messages[2].content, /Mara met Tomas/);
});

test('the dataset: train.jsonl and eval.jsonl in the chat format, with meta, under <userData>/voice-lab/datasets', () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-ds-'));
  const p = (/** @type {string} */ split, /** @type {string} */ type) => ({ id: `${split}${type}`, type, split, tokens: 100, messages: [{ role: 'system', content: 's' }, { role: 'user', content: 'u' }, { role: 'assistant', content: `a ${split}` }] });
  const meta = pairs.exportDataset(userData, { books: [{ sha256: 'a'.repeat(64), title: 'T', author: 'A' }], pairs: [p('train', 'duel'), p('train', 'duel'), p('eval', 'duel')], skipped: [], tooFew: [{ type: 'battle', scenes: 1 }], standIns: false, helperModel: 'fake' });
  assert.deepEqual([meta.train, meta.eval, meta.kinds], [2, 1, { duel: { train: 2, eval: 1 } }]);
  const lines = fs.readFileSync(path.join(meta.dir, 'train.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.deepEqual(lines[0], { messages: p('train', 'duel').messages });
  assert.equal(fs.readFileSync(path.join(meta.dir, 'eval.jsonl'), 'utf8').trim().split('\n').length, 1);
  assert.ok(meta.dir.startsWith(path.join(userData, 'voice-lab', 'datasets')));
  assert.equal(pairs.listDatasets(userData)[0].id, meta.id);
});

/** A safetensors file whose header says `data` bytes; `cut` bytes missing. */
function shard(/** @type {string} */ f, data = 64, cut = 0) {
  const h = Buffer.from(JSON.stringify({ w: { dtype: 'F32', shape: [16], data_offsets: [0, data] } }));
  const len = Buffer.alloc(8); len.writeBigUInt64LE(BigInt(h.length));
  fs.writeFileSync(f, Buffer.concat([len, h, Buffer.alloc(data - cut)]));
}

test('setup check: names, a half-downloaded shard, a wrong base, and the probe — it only looks', async () => {
  assert.equal(ts.modelKey('hf.co/bartowski/TheDrummer_Rocinante-X-12B-v1-GGUF:Q5_K_M'), 'rocinante-x-12b-v1');
  assert.equal(ts.modelKey('E:\\KoboldCpp\\models\\Rocinante-X-12B-v1-Q5_K_M.gguf'), 'rocinante-x-12b-v1');
  assert.equal(ts.modelKey('mistral-nemo:12b'), 'mistral-nemo');
  assert.equal(ts.modelKey('Rocinante-X-12B-v1'), 'rocinante-x-12b-v1');

  const nothing = await ts.check({ root: '', writerModel: 'x', exec: async () => { throw new Error('must not run'); } });
  assert.deepEqual([nothing.ready, nothing.steps[0].ok, nothing.steps.length], [false, false, 1]);

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-tools-'));
  const m = path.join(root, 'models', 'Rocinante-X-12B-v1');
  fs.mkdirSync(m, { recursive: true });
  fs.mkdirSync(path.join(root, 'venv', 'Scripts'), { recursive: true });
  fs.writeFileSync(path.join(root, 'venv', 'Scripts', 'python.exe'), '');
  fs.mkdirSync(path.join(root, 'llama.cpp'));
  fs.writeFileSync(path.join(root, 'llama.cpp', 'convert_lora_to_gguf.py'), '');
  fs.writeFileSync(path.join(m, 'config.json'), '{}');
  fs.writeFileSync(path.join(m, 'model.safetensors.index.json'), JSON.stringify({ weight_map: { a: 's1.safetensors', b: 's2.safetensors' } }));
  shard(path.join(m, 's1.safetensors'));
  shard(path.join(m, 's2.safetensors'), 64, 10);
  /** @type {string[][]} */
  const ran = [];
  const exec = async (/** @type {string} */ c, /** @type {string[]} */ a) => { ran.push([c, ...a]); return { code: 0, stdout: 'noise\nINKWRIGHT_PROBE{"python":"3.10.6","torch":"2.11.0+cu128","cuda":true,"gpu":"RTX","vramGB":12,"unsloth":"2026.12.9"}\n' }; };
  const half = await ts.check({ root, writerModel: 'E:\\m\\Rocinante-X-12B-v1-Q5_K_M.gguf', exec, platform: 'win32' });
  assert.equal(ran.length, 1);
  assert.deepEqual(ran[0].slice(1, 3), ['-I', '-c']);
  assert.deepEqual(half.steps.map(s => [s.id, s.ok]), [['folder', true], ['python', true], ['torch', true], ['unsloth', true], ['llamacpp', true], ['base', false]]);
  assert.match(half.steps[5].detail, /1 of 2 weight files complete/);
  assert.match(half.notes[0], /12 GB/);
  shard(path.join(m, 's2.safetensors'));
  assert.equal((await ts.check({ root, writerModel: 'hf.co/x/TheDrummer_Rocinante-X-12B-v1-GGUF:Q4_K_M', exec, platform: 'win32' })).ready, true);
  const wrong = await ts.check({ root, writerModel: 'mistral-nemo:12b', exec, platform: 'win32' });
  assert.equal(wrong.ready, false);
  assert.match(wrong.steps[5].detail, /No weights for “mistral-nemo”.*found: Rocinante-X-12B-v1; a voice must be trained on the exact model/);
  const noGpu = await ts.check({ root, writerModel: 'Rocinante-X-12B-v1', exec: async () => ({ code: 0, stdout: 'INKWRIGHT_PROBE{"python":"3.12.1","torch":"2.5.0","cuda":false}' }), platform: 'win32' });
  assert.match(noGpu.steps[2].detail, /cannot see an NVIDIA GPU/);
  assert.equal(noGpu.steps[3].ok, false);
});
