// Voice Lab C7 (ADR 060): preset voices. A fake converter, a fake Ollama (local HTTP server); no real model.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const preset = require('../electron/voice/preset.cjs');
const ollama = require('../electron/ai/providers/ollama.cjs');
const kobold = require('../electron/ai/koboldRun.cjs');

const tmp = (/** @type {string} */ p) => fs.mkdtempSync(path.join(os.tmpdir(), p));

test('names: slugs, a free slug, and the matching Ollama base', () => {
  assert.equal(preset.slugify('The Quiet Keeper — Rocinante-X-12B-v1'), 'the-quiet-keeper-rocinante-x-12b-v1');
  assert.equal(preset.slugify('Ça, «Été»!'), 'ca-ete');
  assert.equal(preset.slugify('***'), 'voice');
  const installed = ['qwen3:14b', 'hf.co/bartowski/TheDrummer_Rocinante-X-12B-v1-GGUF:Q5_K_M', 'mistral-nemo:12b'];
  assert.equal(preset.ollamaBaseFor('Rocinante-X-12B-v1', installed, 'hf.co/bartowski/TheDrummer_Rocinante-X-12B-v1-GGUF:Q5_K_M'), installed[1]);
  assert.equal(preset.ollamaBaseFor('Rocinante-X-12B-v1', installed, 'qwen3:14b'), installed[1], 'found even when the writer setting is another model');
  assert.equal(preset.ollamaBaseFor('Cydonia-24B-v4.3', installed, ''), null);
});

test('convert: the converter writes adapter.gguf with its hash; a failure says why', async () => {
  const root = tmp('inkwright-conv-');
  const llama = path.join(root, 'llama.cpp');
  fs.mkdirSync(llama);
  fs.copyFileSync(path.join(__dirname, 'fixtures', 'fake-convert.cjs'), path.join(llama, 'convert_lora_to_gguf.py'));
  const o = { python: process.execPath, pythonArgs: [], llamaCpp: llama, base: 'B', adapter: 'A', out: path.join(root, 'v', 'adapter.gguf'), spawn, logFile: path.join(root, 'log.txt') };
  const r = await preset.convert(o);
  assert.equal(r.bytes, 64);
  assert.match(r.sha256, /^[a-f0-9]{64}$/);
  assert.equal(r.sha256, await preset.sha256File(r.file));
  assert.match(fs.readFileSync(o.logFile, 'utf8'), /convert to GGUF\nINFO:lora-to-gguf:Loading base model/);
  fs.rmSync(o.out);
  process.env.FAKE_CONVERT = 'fail';
  try { await assert.rejects(preset.convert(o), /Converting the voice to GGUF failed \(exit code 1\)\. KeyError: lm_head/); } finally { delete process.env.FAKE_CONVERT; }
  await assert.rejects(preset.convert({ ...o, llamaCpp: root }), /convert_lora_to_gguf\.py was not found/);
});

/** A fake Ollama: blobs, create (streamed), delete. */
async function fakeOllama(/** @type {{ have?: boolean, createError?: string }} */ o = {}) {
  /** @type {any[]} */
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = Buffer.alloc(0);
    req.on('data', d => { body = Buffer.concat([body, d]); });
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, body: req.url?.startsWith('/api/blobs') ? body.length : body.length ? JSON.parse(String(body)) : null });
      if (req.url?.startsWith('/api/blobs')) { res.statusCode = req.method === 'HEAD' ? (o.have ? 200 : 404) : 201; return res.end(); }
      if (req.url === '/api/create') { res.write('{"status":"using existing layer"}\n'); res.end(o.createError ? `{"error":"${o.createError}"}\n` : '{"status":"success"}\n'); return; }
      if (req.url === '/api/delete') { res.statusCode = 200; return res.end(); }
      res.statusCode = 404; res.end();
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', () => r(undefined)));
  const host = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
  return { host, seen, close: () => new Promise(r => server.close(() => r(undefined))) };
}

test('Ollama: the adapter is uploaded once, the model created FROM the writer with that ADAPTER; errors and remote hosts refused', async () => {
  const dir = tmp('inkwright-oll-');
  const file = path.join(dir, 'adapter.gguf');
  fs.writeFileSync(file, Buffer.alloc(100, 7));
  const sha = /** @type {string} */ (await preset.sha256File(file));
  const f = await fakeOllama();
  try {
    /** @type {string[]} */
    const stages = [];
    assert.equal(await preset.ollamaCreate({ host: f.host, name: 'inkwright-voice-keeper', from: 'hf.co/x/R-GGUF:Q5_K_M', file, sha256: sha, request: ollama.request, onStage: m => stages.push(m) }), 'inkwright-voice-keeper');
    assert.deepEqual(f.seen.map(s => `${s.method} ${s.url}`), [`HEAD /api/blobs/sha256:${sha}`, `POST /api/blobs/sha256:${sha}`, 'POST /api/create']);
    assert.equal(f.seen[1].body, 100);
    assert.deepEqual(f.seen[2].body, { model: 'inkwright-voice-keeper', from: 'hf.co/x/R-GGUF:Q5_K_M', adapters: { 'adapter.gguf': `sha256:${sha}` }, stream: true });
    assert.ok(stages.includes('Ollama: using existing layer'));
    assert.equal(await preset.ollamaDelete(f.host, 'inkwright-voice-keeper'), true);
    assert.deepEqual(f.seen.at(-1), { method: 'DELETE', url: '/api/delete', body: { model: 'inkwright-voice-keeper' } });
  } finally { await f.close(); }
  const old = await fakeOllama({ createError: 'LoRA adapters are no longer supported' });
  try { await assert.rejects(preset.ollamaCreate({ host: old.host, name: 'n', from: 'f', file, sha256: sha, request: ollama.request }), (/** @type {any} */ e) => e.code === 'OLLAMA_NO_LORA' && /works with KoboldCpp/.test(e.message)); } finally { await old.close(); }
  const has = await fakeOllama({ have: true, createError: 'unsupported architecture' });
  try {
    await assert.rejects(preset.ollamaCreate({ host: has.host, name: 'n', from: 'f', file, sha256: sha, request: ollama.request }), /Ollama could not create the voice: unsupported architecture/);
    assert.ok(!has.seen.some(s => s.method === 'POST' && s.url.startsWith('/api/blobs')), 'already there: not uploaded again');
  } finally { await has.close(); }
  await assert.rejects(preset.ollamaCreate({ host: 'http://192.168.1.20:11434', name: 'n', from: 'f', file, sha256: sha, request: ollama.request }), /only saved to an Ollama on this PC/);
  assert.equal(await preset.ollamaDelete('http://192.168.1.20:11434', 'n'), false);
  assert.equal(await preset.ollamaDelete('http://127.0.0.1:1', 'qwen3:14b'), false, 'never a model Inkwright did not make');
});

test('the preset store: the HANDOFF shape, ready and needs-retraining flags, remove takes the adapter too', () => {
  const userData = tmp('inkwright-presets-');
  const slug = preset.freeSlug(userData, 'The Quiet Keeper — Rocinante-X-12B-v1');
  const gguf = path.join(preset.voicesDir(userData), slug, 'adapter.gguf');
  fs.mkdirSync(path.dirname(gguf), { recursive: true });
  fs.writeFileSync(gguf, 'GGUF');
  const v = preset.save(userData, { slug, name: 'The Quiet Keeper — Rocinante-X-12B-v1', books: [{ title: 'The Quiet Keeper', author: 'A', sha256: 'a'.repeat(64) }], baseModel: 'Rocinante-X-12B-v1',
    adapter: { path: gguf, sha256: 'b'.repeat(64), rank: 16, epochs: 2 }, ollamaModel: `inkwright-voice-${slug}`, koboldModel: 'E:/m/Rocinante-X-12B-v1-Q5_K_M.gguf', sceneTypes: ['action-fight'], metrics: { baseline: { delta: 1.4 }, final: { delta: 0.8 } }, runId: 'r1' });
  assert.deepEqual(Object.keys(v), ['schemaVersion', 'id', 'name', 'books', 'baseModel', 'adapter', 'ollamaModel', 'koboldModel', 'sceneTypes', 'metrics', 'runId', 'createdAt', 'accepted']);
  assert.equal(preset.freeSlug(userData, 'The Quiet Keeper — Rocinante-X-12B-v1'), `${slug}-2`);
  const [l] = preset.list(userData, 'hf.co/bartowski/TheDrummer_Rocinante-X-12B-v1-GGUF:Q5_K_M');
  assert.deepEqual([l.ready, l.matches], [true, true]);
  assert.equal(preset.list(userData, 'mistral-nemo:12b')[0].matches, false, 'another writer base: needs retraining');
  assert.deepEqual([preset.update(userData, slug, { ollamaModel: 'inkwright-voice-x', ollamaQuant: 'q5_K_M', id: 'evil' }).id, preset.list(userData)[0].ollamaQuant], [slug, 'q5_K_M']);
  assert.throws(() => preset.update(userData, 'nope', {}), { code: 'VOICE_ID' });
  fs.rmSync(gguf);
  assert.equal(preset.list(userData)[0].ready, false, 'adapter missing (another PC)');
  assert.equal(preset.remove(userData, slug).id, slug);
  assert.deepEqual(preset.list(userData), []);
  assert.ok(!fs.existsSync(path.join(preset.voicesDir(userData), slug)));
  assert.throws(() => preset.remove(userData, '../x'), { code: 'VOICE_ID' });
});

test('KoboldCpp: --lora goes next to the model; a different voice restarts it; a missing adapter is refused', async () => {
  assert.deepEqual(kobold.args({ model: 'M.gguf', lora: 'V.gguf' }).slice(0, 4), ['--model', 'M.gguf', '--lora', 'V.gguf']);
  assert.ok(!kobold.args({ model: 'M.gguf' }).includes('--lora'));
  const dir = tmp('inkwright-kb-');
  const exe = path.join(dir, 'koboldcpp.exe'), model = path.join(dir, 'M.gguf'), lora = path.join(dir, 'V.gguf');
  for (const f of [exe, model, lora]) fs.writeFileSync(f, '');
  /** @type {string[][]} */
  const spawned = [];
  let up = false;
  const fakeProc = () => { const { EventEmitter } = require('events'); const p = Object.assign(new EventEmitter(), { pid: 1, stdout: new EventEmitter(), stderr: new EventEmitter(), kill() {} }); return p; };
  const r = kobold.runner({ spawn: /** @type {any} */ ((/** @type {string} */ _e, /** @type {string[]} */ a) => { spawned.push(a); up = true; return fakeProc(); }), version: async () => (up ? '1.0' : null), sleep: async () => {}, kill: () => { up = false; } });
  await r.ensure({ exe, model, lora, host: 'http://127.0.0.1:5001' });
  await r.ensure({ exe, model, lora, host: 'http://127.0.0.1:5001' });
  assert.equal(spawned.length, 1, 'same model and voice: kept');
  await r.ensure({ exe, model, host: 'http://127.0.0.1:5001' }).catch(() => {});
  assert.ok(spawned.length >= 2 && !spawned.at(-1)?.includes('--lora'), 'no voice: restarted without --lora');
  const fresh = kobold.runner({ spawn: /** @type {any} */ (() => fakeProc()), version: async () => null, sleep: async () => {}, kill: () => {} });
  await assert.rejects(fresh.ensure({ exe, model, lora: path.join(dir, 'gone.gguf'), host: 'http://127.0.0.1:5002' }), { code: 'KOBOLD_LORA' });
});
