// First-start check (ADR 030): what is installed, what is missing for this PC, and installs only from a fixed list.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sc = require('../electron/core/setupCheck.cjs');

const ADVICE = { writer: { model: 'mistral-nemo:12b-instruct-2407-q5_K_M', label: 'Mistral Nemo 12B', size: '8.7 GB' } };
const base = {
  platform: 'win32', winget: true, hw: { gpus: [{ vramMB: 12288 }] }, advice: ADVICE,
  ollama: { running: false, installed: false, models: [] }, claude: { installed: false, loggedIn: false }, comfy: { installed: false, imageModels: [] },
};
const byId = (r) => Object.fromEntries(r.items.map(i => [i.id, i]));

test('a fresh PC with a strong graphics card: everything is missing and recommended, with winget installs', () => {
  const r = sc.check(base);
  const i = byId(r);
  assert.equal(r.missing, 5);
  assert.deepEqual(i.ollama.action, { kind: 'winget', id: 'Ollama.Ollama' });
  assert.deepEqual(i.claude.action, { kind: 'winget', id: 'Anthropic.ClaudeCode' });
  assert.deepEqual(i.comfyui.action, { kind: 'winget', id: 'Comfy.ComfyUI-Desktop' });
  assert.deepEqual(i.writer.action, { kind: 'after', what: 'Ollama' });   // a model needs Ollama first
  assert.deepEqual(i.image.action, { kind: 'after', what: 'ComfyUI' });
  assert.match(r.pc, /12 GB/);
});

test('a ready PC says so; running Ollama without a model offers the model for this card; Claude not signed in offers sign-in', () => {
  const ready = sc.check({ ...base, ollama: { running: true, installed: true, models: ['qwen3:14b'] }, claude: { installed: true, loggedIn: true }, comfy: { installed: true, root: 'E:/ComfyUI', imageModels: ['Z-Image Turbo'] } });
  assert.equal(ready.missing, 0);
  assert.match(ready.summary, /ready/);
  const r = byId(sc.check({ ...base, ollama: { running: true, installed: true, models: [] }, claude: { installed: true, loggedIn: false }, comfy: { installed: true, root: 'E:/C', imageModels: [] } }));
  assert.deepEqual(r.writer.action, { kind: 'pull', model: ADVICE.writer.model });
  assert.deepEqual(r.claude.action, { kind: 'login' });
  assert.deepEqual(r.image.action, { kind: 'model', id: 'z-image-turbo' });
});

test('without a strong card the local programs are optional; without winget (or not on Windows) installs open the download page', () => {
  const weak = sc.check({ ...base, hw: { gpus: [] } });
  assert.equal(weak.missing, 1);   // only Claude stays recommended
  assert.equal(byId(weak).comfyui.need, 'optional');
  assert.equal(byId(weak).comfyui.action.kind, 'link');
  const mac = byId(sc.check({ ...base, platform: 'darwin' }));
  assert.deepEqual(mac.ollama.action, { kind: 'link', url: 'https://ollama.com/download' });
  assert.equal(byId(sc.check({ ...base, winget: false })).claude.action.kind, 'link');
});

test('install runs winget only for the fixed ids, silently, and explains a failure', async () => {
  /** @type {any[]} */ const calls = [];
  const runner = async (exe, args) => { calls.push([exe, ...args]); return { code: 0, out: 'Successfully installed' }; };
  await sc.install('ollama', { runner });
  assert.deepEqual(calls[0].slice(0, 5), ['winget', 'install', '--id', 'Ollama.Ollama', '--exact']);
  assert.ok(calls[0].includes('--silent'));
  await assert.rejects(sc.install('writer', { runner }), /own list/);
  await assert.rejects(sc.install('evil; rm -rf', { runner }), /own list/);
  assert.equal(calls.length, 1);
  await sc.install('claude', { runner: async () => ({ code: -1978335189, out: 'Found an existing package already installed.' }) });   // already there: fine
  await assert.rejects(sc.install('comfyui', { runner: async () => ({ code: 1, out: 'Installer failed with exit code: 1603' }) }), /1603.*comfy[.]org/s);
});

test('image models are found in an installed ComfyUI by the catalog names', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-setup-'));
  fs.mkdirSync(path.join(root, 'models', 'diffusion_models', 'zimage'), { recursive: true });
  fs.writeFileSync(path.join(root, 'models', 'diffusion_models', 'zimage', 'z_image_turbo_int8_convrot.safetensors'), '');
  fs.mkdirSync(path.join(root, 'models', 'checkpoints'), { recursive: true });
  fs.writeFileSync(path.join(root, 'models', 'checkpoints', 'notes.txt'), '');
  assert.deepEqual(sc.imageModelsIn(root), ['Z-Image Turbo']);
  assert.deepEqual(sc.imageModelsIn(path.join(root, 'nope')), []);
});

test('models in a folder shared through extra_model_paths.yaml count too (a Forge folder, as on many PCs)', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-setup-'));
  const forge = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-forge-'));
  fs.mkdirSync(path.join(forge, 'Stable-diffusion'), { recursive: true });
  fs.writeFileSync(path.join(forge, 'Stable-diffusion', 'juggernautXL_ragnarok.safetensors'), '');
  fs.mkdirSync(path.join(forge, 'more'), { recursive: true });
  fs.writeFileSync(path.join(forge, 'more', 'novaAnimeXL_ilV190.safetensors'), '');
  fs.writeFileSync(path.join(forge, 'Lora.safetensors'), '');
  fs.writeFileSync(path.join(root, 'extra_model_paths.yaml'), [
    '# shared with Forge',
    'forge:',
    `    base_path: ${forge.replace(/\\/g, '/')}/`,
    '    checkpoints: Stable-diffusion   # the big ones',
    '    loras: Lora',
    '    diffusion_models: |',
    '        more',
    '        Stable-diffusion',
    '',
  ].join('\n'));
  assert.deepEqual(sc.imageModelsIn(root).sort(), ['Juggernaut XL', 'Nova Anime XL'].sort());
});
