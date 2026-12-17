// Voice Lab C5 (ADR 060): training runs driven through a fake trainer (same arguments and JSON-line events as
// tools/voice-train/train.py); the GPU queue's voice-training phase frees the card first.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const train = require('../electron/voice/train.cjs');
const { createQueue } = require('../electron/comfy/gpuQueue.cjs');

const FAKE = path.join(__dirname, 'fixtures', 'fake-train.cjs');
function setup(/** @type {string} */ mode) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-train-'));
  const r = train.create(userData, { dataset: { id: 'ds1', dir: path.join(userData, 'ds'), train: 12 }, base: { name: 'Rocinante-X-12B-v1', dir: path.join(userData, 'base') } });
  /** @type {any[]} */
  const updates = [];
  const deps = { python: process.execPath, pythonArgs: [], script: FAKE, spawn, env: { FAKE_TRAIN: mode }, onUpdate: (/** @type {any} */ x) => updates.push({ status: x.status, step: x.step }) };
  return { userData, id: r.id, deps, updates };
}

test('a run trains to the end: progress, loss, checkpoints, test loss and the adapter are recorded; log text goes to train.log', async () => {
  const { userData, id, deps, updates } = setup('done');
  assert.deepEqual(train.load(userData, id).settings, { rank: 16, epochs: 2, lr: 2e-4, seqLen: 4096 });
  const r = await train.run(userData, id, deps);
  assert.equal(r.status, 'done');
  assert.deepEqual([r.step, r.total, r.checkpoint], [6, 6, 6]);
  assert.deepEqual(r.loss.map((/** @type {number[]} */ x) => x[0]), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(r.evalLoss, [[3, 1.9]]);
  assert.ok(r.adapter.endsWith('adapter') && fs.existsSync(r.adapter));
  assert.equal(updates[0].status, 'running');
  assert.equal(updates.at(-1).status, 'done');
  const log = fs.readFileSync(path.join(userData, 'voice-lab', 'runs', id, 'train.log'), 'utf8');
  assert.match(log, /some banner text/);
  assert.match(log, /a warning on stderr/);
  assert.ok(!log.includes('"event"'));
  assert.equal(train.list(userData)[0].id, id);
});

test('pause saves and stops; resume continues from the last checkpoint with --resume', async () => {
  const { userData, id, deps } = setup('pause');
  const p = train.run(userData, id, { ...deps, onUpdate: x => { if (x.step === 2 && x.status === 'running') train.pause(userData, id); } });
  const r = await p;
  assert.equal(r.status, 'paused');
  assert.ok(r.step >= 2 && r.step < 6);
  assert.ok(!fs.existsSync(path.join(userData, 'voice-lab', 'runs', id, 'PAUSE')));
  const done = await train.run(userData, id, { ...deps, env: { FAKE_TRAIN: 'done' } });
  assert.equal(done.status, 'done');
  assert.equal(done.step, 6);
  assert.match(fs.readFileSync(path.join(userData, 'voice-lab', 'runs', id, 'train.log'), 'utf8'), /=== .* resume seq-len 4096/);
});

test('stop kills the trainer and keeps the run resumable; a crash and a missing Python fail in plain words', async () => {
  const s = setup('slow');
  const ctl = new AbortController();
  const r = await train.run(s.userData, s.id, { ...s.deps, signal: ctl.signal, onUpdate: x => { if (x.step === 1) ctl.abort(); } });
  assert.equal(r.status, 'stopped');
  const c = setup('crash');
  const crashed = await train.run(c.userData, c.id, c.deps);
  assert.equal(crashed.status, 'failed');
  assert.match(crashed.error, /stopped unexpectedly \(exit code 3\)/);
  const m = setup('done');
  const missing = await train.run(m.userData, m.id, { ...m.deps, python: path.join(m.userData, 'no-python.exe') });
  assert.equal(missing.status, 'failed');
  assert.match(missing.error, /could not start/);
  assert.throws(() => train.load(m.userData, '../x'), { code: 'VOICE_ID' });
});

test('out of memory: one retry from the checkpoint with half the training length', async () => {
  const { userData, id, deps } = setup('oom');
  const r = await train.run(userData, id, deps);
  assert.equal(r.status, 'done');
  assert.equal(r.settings.seqLen, 2048);
  assert.equal(r.retries, 1);
  assert.match(r.notes[0], /ran out of memory; continuing with a training length of 2048/);
  // still out of memory at 2048 → failed, with advice
  const again = setup('oom');
  const first = train.load(again.userData, again.id);
  first.settings.seqLen = 8192;
  fs.writeFileSync(path.join(again.userData, 'voice-lab', 'runs', again.id, 'run.json'), JSON.stringify(first));
  const failed = await train.run(again.userData, again.id, again.deps);
  assert.equal(failed.status, 'failed');
  assert.match(failed.error, /ran out of memory even with a shorter training length/);
});

test('the GPU queue’s voice-training phase unloads Ollama, frees ComfyUI and stops KoboldCpp first', async () => {
  /** @type {string[]} */
  const calls = [];
  const q = createQueue({
    unloadOllama: async () => { calls.push('ollama'); return ['writer']; },
    comfyBase: () => 'http://127.0.0.1:8188', free: async () => { calls.push('comfy'); },
    stopKobold: async () => { calls.push('kobold'); }, onStage: m => calls.push(m),
  });
  assert.equal(await q.run('train', async () => { calls.push('train'); return 7; }), 7);
  assert.deepEqual(calls, ['ollama', 'comfy', 'kobold', 'Freed the graphics card for voice training (unloaded writer)', 'train']);
  const q2 = createQueue({ unloadOllama: async () => [], comfyBase: () => 'x', free: async () => { throw new Error('not running'); } });
  assert.equal(await q2.run('train', async () => 'ok'), 'ok', 'ComfyUI not running is fine');
});

test('train.py: the script exists, is shipped next to the app, and never downloads', () => {
  const py = fs.readFileSync(path.join(__dirname, '..', 'tools', 'voice-train', 'train.py'), 'utf8');
  assert.match(py, /HF_HUB_OFFLINE/);
  assert.match(py, /local_files_only=True/);
  for (const e of ['start', 'progress', 'eval', 'checkpoint', 'paused', 'done', 'error']) assert.ok(py.includes(`event="${e}"`), e);
  assert.equal(train.scriptPath({ isPackaged: true, resourcesPath: 'R' }), path.join('R', 'voice-train', 'train.py'));
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.deepEqual(pkg.build.extraResources[0].to, 'voice-train');
});
