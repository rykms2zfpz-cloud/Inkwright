// M8 part 1 (HANDOFF Part 5.1, 5.4 step 3, 5.5, 5.7): finding ComfyUI, reading its models, running a workflow over
// /prompt + the WebSocket, and the GPU queue that empties Ollama before ComfyUI and frees ComfyUI afterwards.
import { test, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { fakeComfy, PNG } from './fakes/comfy.mjs';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const comfy = require('../electron/comfy/client.cjs');
const gpu = require('../electron/comfy/gpuQueue.cjs');

let fake;
afterEach(async () => { await fake?.close(); fake = null; });

test('detect finds a portable or venv ComfyUI folder and the Desktop app config, and ignores folders without main.py', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-comfy-'));
  const venv = path.join(root, 'A', 'ComfyUI');
  fs.mkdirSync(path.join(venv, 'venv', 'Scripts'), { recursive: true });
  fs.writeFileSync(path.join(venv, 'main.py'), '');
  fs.writeFileSync(path.join(venv, 'venv', 'Scripts', 'python.exe'), '');
  const portable = path.join(root, 'B');
  fs.mkdirSync(path.join(portable, 'ComfyUI'), { recursive: true });
  fs.mkdirSync(path.join(portable, 'python_embeded'));
  fs.writeFileSync(path.join(portable, 'ComfyUI', 'main.py'), '');
  fs.writeFileSync(path.join(portable, 'python_embeded', 'python.exe'), '');
  const desktopBase = path.join(root, 'C');
  fs.mkdirSync(path.join(desktopBase, '.venv', 'Scripts'), { recursive: true });
  fs.writeFileSync(path.join(desktopBase, '.venv', 'Scripts', 'python.exe'), '');
  const appData = path.join(root, 'appdata');
  fs.mkdirSync(path.join(appData, 'ComfyUI'), { recursive: true });
  fs.writeFileSync(path.join(appData, 'ComfyUI', 'config.json'), JSON.stringify({ basePath: desktopBase }));
  fs.mkdirSync(path.join(root, 'empty'));

  const found = comfy.detect({ folders: [venv, portable, path.join(root, 'empty')], appData, localAppData: path.join(root, 'none') });
  assert.deepEqual(found.map(f => [f.kind, f.root]), [['folder', venv], ['portable', path.join(portable, 'ComfyUI')], ['desktop', desktopBase]]);
  assert.equal(found[0].python, path.join(venv, 'venv', 'Scripts', 'python.exe'));
  assert.equal(found[1].python, path.join(portable, 'python_embeded', 'python.exe'));
  assert.equal(found[2].python, path.join(desktopBase, '.venv', 'Scripts', 'python.exe'));
});

test('probe reads the version and VRAM, and the model lists from the loader nodes (both input formats)', async () => {
  fake = await fakeComfy({ models: { checkpoints: ['juggernautXL_ragnarok.safetensors'], diffusion_models: ['krea2.safetensors'], gguf: ['z_image_turbo-Q8_0.gguf'], loras: ['painterly.safetensors'] } });
  const p = await comfy.probe(fake.base);
  assert.equal(p.running, true);
  assert.equal(p.version, '0.44.0');
  assert.equal(p.gpu, 'NVIDIA GeForce RTX 3080 Ti');
  assert.equal(p.vramFreeGB, 11);
  assert.equal(p.openToNetwork, false);
  const m = await comfy.models(fake.base);
  assert.deepEqual(m.checkpoints, ['juggernautXL_ragnarok.safetensors']);
  assert.deepEqual(m.diffusion_models, ['krea2.safetensors', 'z_image_turbo-Q8_0.gguf']);
  assert.deepEqual(m.loras, ['painterly.safetensors']);
  assert.ok(m.nodes.includes('KSampler'));
});

test('a ComfyUI listening on every network address is flagged; a host that is not this PC is refused', async () => {
  fake = await fakeComfy({ argv: ['main.py', '--listen'] });
  assert.equal((await comfy.probe(fake.base)).openToNetwork, true);
  await fake.close();
  fake = await fakeComfy({ argv: ['main.py', '--listen', '0.0.0.0', '--port', '8188'] });
  assert.equal((await comfy.probe(fake.base)).openToNetwork, true);
  await assert.rejects(comfy.probe('http://192.168.1.20:8188'), /this PC/);
  assert.deepEqual(await comfy.probe('http://127.0.0.1:1'), { running: false });
});

test('run sends the workflow, reports progress from the WebSocket and returns the image bytes', async () => {
  fake = await fakeComfy({ steps: 4 });
  const progress = [];
  const wf = { 3: { class_type: 'KSampler', inputs: { seed: 1 } }, 9: { class_type: 'SaveImage', inputs: { filename_prefix: 'inkwright' } } };
  const r = await comfy.run(fake.base, wf, { onProgress: p => progress.push(p) });
  assert.deepEqual(fake.calls.prompts[0].prompt, wf);
  assert.ok(fake.calls.prompts[0].client_id);
  assert.deepEqual(progress.map(p => p.value), [1, 2, 3, 4]);
  assert.equal(r.images.length, 1);
  assert.ok(r.images[0].bytes.equals(PNG));
  assert.match(r.images[0].filename, /^inkwright_\d+_\.png$/);
});

test('a ComfyUI error becomes a plain message; cancelling calls /interrupt', async () => {
  fake = await fakeComfy({ fail: true });
  await assert.rejects(comfy.run(fake.base, { 1: { class_type: 'KSampler', inputs: {} } }), /out of memory/i);
  await fake.close();
  fake = await fakeComfy({ steps: 2 });
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(comfy.run(fake.base, { 1: { class_type: 'KSampler', inputs: {} } }, { signal: ac.signal }), /cancel/i);
  assert.equal(fake.calls.interrupts, 1);
});

test('the GPU queue empties Ollama before ComfyUI work and frees ComfyUI after it, one job at a time', async () => {
  fake = await fakeComfy();
  const order = [];
  const q = gpu.createQueue({ unloadOllama: async () => { order.push('unload-ollama'); return ['nemo']; }, comfyBase: () => fake.base });
  const a = q.run('comfy', async () => { order.push('a-start'); await new Promise(r => setTimeout(r, 30)); order.push('a-end'); return 'A'; });
  const b = q.run('comfy', async () => { order.push('b'); return 'B'; });
  assert.deepEqual(await Promise.all([a, b]), ['A', 'B']);
  assert.deepEqual(order, ['unload-ollama', 'a-start', 'a-end', 'unload-ollama', 'b']);
  assert.deepEqual(fake.calls.frees, [{ unload_models: true, free_memory: true }, { unload_models: true, free_memory: true }]);
});

test('a failed ComfyUI job still frees the card, and the next job runs', async () => {
  fake = await fakeComfy();
  const q = gpu.createQueue({ unloadOllama: async () => [], comfyBase: () => fake.base });
  await assert.rejects(q.run('comfy', async () => { throw new Error('boom'); }), /boom/);
  assert.equal(fake.calls.frees.length, 1);
  assert.equal(await q.run('comfy', async () => 'ok'), 'ok');
});

test('a ComfyUI that stops answering in the middle of a job fails the job with a plain message instead of waiting', async () => {
  fake = await fakeComfy({ hang: true });
  const t = Date.now();
  const job = comfy.run(fake.base, { 1: { class_type: 'KSampler', inputs: {} } }, { lostMs: 600 });
  setTimeout(() => { fake.close(); fake = null; }, 150);
  await assert.rejects(job, /stopped answering/i);
  assert.ok(Date.now() - t < 8000);
});

test('ComfyUI started by Inkwright writes its log to a file; a crash while starting shows the end of it', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-fakecomfy-'));
  fs.writeFileSync(path.join(root, 'main.py'), 'console.log("Starting server"); console.error("ModuleNotFoundError: No module named \'torch\'"); process.exit(1);');
  const log = path.join(root, 'logs', 'comfyui.log');
  await assert.rejects(comfy.start({ root, python: process.execPath }, { port: 9, waitMs: 20000, logFile: log }), err => /exit code 1/.test(err.message) && /No module named 'torch'/.test(err.message));
  assert.match(fs.readFileSync(log, 'utf8'), /Starting server/);
});
