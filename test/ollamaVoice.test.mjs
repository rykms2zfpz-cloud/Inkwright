// An Ollama version of a preset voice (ADR 060): merge → f16 GGUF → llama-quantize → Ollama. Fake tools, fake Ollama.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const ov = require('../electron/voice/ollamaVoice.cjs');
const ollama = require('../electron/ai/providers/ollama.cjs');

test('Ollama parameters text becomes the object /api/create takes', () => {
  assert.deepEqual(ov.parseParameters('stop                           "[INST]"\nstop "[/INST]"\ntemperature 0.7\nnum_ctx 16384\npenalize_newline false\n'),
    { stop: ['[INST]', '[/INST]'], temperature: 0.7, num_ctx: 16384, penalize_newline: false });
  assert.deepEqual(ov.parseParameters(''), {});
});

test('llama-quantize: the training tools\' copy first, else the one Ollama ships', () => {
  const has = (/** @type {string[]} */ l) => (/** @type {string} */ f) => l.includes(f);
  const exe = process.platform === 'win32' ? 'llama-quantize.exe' : 'llama-quantize';
  const vl = path.join('E:', 'VL'), od = path.join('C:', 'Ollama');
  assert.equal(ov.findQuantize({ voiceLabRoot: vl, ollamaDir: od, exists: has([path.join(od, 'lib', 'ollama', exe)]) }), path.join(od, 'lib', 'ollama', exe));
  assert.equal(ov.findQuantize({ voiceLabRoot: vl, ollamaDir: od, exists: has([path.join(od, 'lib', 'ollama', exe), path.join(vl, 'llama.cpp', 'build', 'bin', exe)]) }), path.join(vl, 'llama.cpp', 'build', 'bin', exe));
  assert.equal(ov.findQuantize({ voiceLabRoot: vl, ollamaDir: '', exists: () => false }), null);
});

async function fakeOllama(/** @type {{ refuse?: string, refuse400?: string }} */ o = {}) {
  /** @type {any[]} */
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = Buffer.alloc(0);
    req.on('data', d => { body = Buffer.concat([body, d]); });
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, body: req.url?.startsWith('/api/blobs') ? body.length : body.length ? JSON.parse(String(body)) : null });
      if (req.url?.startsWith('/api/blobs')) { res.statusCode = req.method === 'HEAD' ? 404 : 201; return res.end(); }
      if (req.url === '/api/show') return res.end(JSON.stringify({ template: '[INST] {{ .Prompt }} [/INST]', parameters: 'stop "[INST]"\ntemperature 0.8' }));
      if (req.url === '/api/create') {
        if (o.refuse400) { res.statusCode = 400; return res.end(JSON.stringify({ error: o.refuse400 })); }   // no newline, like Ollama
        res.write('{"status":"parsing GGUF"}\n'); return res.end(o.refuse ? `{"error":"${o.refuse}"}\n` : '{"status":"success"}\n');
      }
      res.statusCode = 404; res.end();
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', () => r(undefined)));
  return { host: `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`, seen, close: () => new Promise(r => server.close(() => r(undefined))) };
}

function tools() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-ov-'));
  const llama = path.join(root, 'llama.cpp');
  fs.mkdirSync(llama);
  fs.copyFileSync(path.join(__dirname, 'fixtures', 'fake-convert.cjs'), path.join(llama, 'convert_hf_to_gguf.py'));
  const work = path.join(root, 'voices', 'k', 'ollama-work');
  return { root, llama, work, opts: (/** @type {string} */ host) => ({ python: process.execPath, quantizeExe: process.execPath,
    pythonArgs: { merge: [], convert: [], quantize: [path.join(__dirname, 'fixtures', 'fake-quantize.cjs')] }, mergeScript: path.join(__dirname, 'fixtures', 'fake-merge.cjs'),
    llamaCpp: llama, base: 'B', adapter: 'A', work, logFile: path.join(root, 'train.log'), host, name: 'inkwright-voice-k', request: ollama.request, spawn }) };
}

test('make: merged, converted, compressed to Q5_K_M, created with the writer\'s template; the work folder goes', async () => {
  const t = tools();
  const f = await fakeOllama();
  try {
    /** @type {string[]} */
    const stages = [];
    /** @type {number[]} */
    const prog = [];
    const r = await ov.make({ ...t.opts(f.host), from: 'hf.co/x/R-GGUF:Q5_K_M', onStage: m => stages.push(m), onProgress: p => prog.push(p) });
    assert.deepEqual(r, { model: 'inkwright-voice-k', quant: 'Q5_K_M', bytes: 24 });
    const create = f.seen.find(s => s.url === '/api/create').body;
    assert.deepEqual(Object.keys(create), ['model', 'files', 'template', 'parameters', 'stream']);
    assert.match(create.files['model.gguf'], /^sha256:[a-f0-9]{64}$/);
    assert.deepEqual(create.parameters, { stop: ['[INST]'], temperature: 0.8 });
    assert.equal(f.seen.find(s => s.method === 'POST' && s.url.startsWith('/api/blobs')).body, 24, 'only the small file goes to Ollama');
    assert.deepEqual(stages.filter(s => /^[A-Z][^:]*\(step \d of 4\)…$/.test(s)), ['Folding the voice into the writer model (step 1 of 4)…', 'Turning it into one model file (step 2 of 4)…', 'Compressing it to Q5_K_M (step 3 of 4)…', 'Handing it to Ollama (step 4 of 4)…']);
    assert.deepEqual([prog.at(-1), prog.every((p, i) => i === 0 || p >= prog[i - 1])], [1, true]);
    assert.ok(!fs.existsSync(t.work), 'work folder removed');
    assert.match(fs.readFileSync(path.join(t.root, 'train.log'), 'utf8'), /merge for Ollama[\s\S]*some log text[\s\S]*convert for Ollama[\s\S]*quantize Q5_K_M[\s\S]*as Q5_K_M/);
  } finally { await f.close(); }
});

test('make: each failing step says what failed in plain words; the work folder still goes', async () => {
  const t = tools();
  const f = await fakeOllama({ refuse400: 'unsupported architecture' });
  const env = async (/** @type {string} */ k, /** @type {string} */ v, /** @type {RegExp | ((e: any) => boolean)} */ want) => {
    process.env[k] = v;
    try { await assert.rejects(ov.make(t.opts(f.host)), /** @type {any} */ (want)); } finally { delete process.env[k]; }
    assert.ok(!fs.existsSync(t.work));
  };
  try {
    await env('FAKE_MERGE', 'space', (/** @type {any} */ e) => e.code === 'MERGE_SPACE' && /about 25 GB free/.test(e.message));
    await env('FAKE_CONVERT', 'fail', /Making the model file failed \(exit code 1\)\. KeyError: lm_head/);
    await env('FAKE_QUANTIZE', 'fail', /Compressing the model failed \(exit code 1\)\. llama_model_quantize: failed to quantize/);
    await assert.rejects(ov.make(t.opts(f.host)), /Ollama could not create the voice: unsupported architecture/);
  } finally { await f.close(); }
  const late = await fakeOllama({ refuse: 'out of disk space' });
  try { await assert.rejects(ov.make(t.opts(late.host)), /Ollama could not create the voice: out of disk space/); } finally { await late.close(); }
  await assert.rejects(ov.make(t.opts('http://192.168.1.5:11434')), /only given to an Ollama on this PC/);
  await assert.rejects(ov.make({ ...t.opts('http://127.0.0.1:1'), name: 'qwen3:14b' }), /Not an Inkwright voice name/);
  await assert.rejects(ov.make({ ...t.opts('http://127.0.0.1:1'), quantizeExe: null }), /llama-quantize was not found/);
  fs.rmSync(path.join(t.llama, 'convert_hf_to_gguf.py'));
  await assert.rejects(ov.make(t.opts('http://127.0.0.1:1')), /convert_hf_to_gguf\.py was not found/);
});

test('the job behind “Make an Ollama version” shows how far it is and ends with the model in the preset', async () => {
  const Module = require('node:module'), load = Module._load, root = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-voice-job-'));
  const run = { id: 'run-1', adapter: path.join(root, 'adapter'), base: { dir: path.join(root, 'base'), name: 'Base-12B' } };
  for (const d of [run.adapter, run.base.dir]) fs.mkdirSync(d);
  /** @type {any} */
  const saved = {};
  /** @type {Record<string, any>} */
  const fakes = {
    electron: { app: { getPath: () => root }, dialog: {} },
    '../voice/preset.cjs': { list: () => [{ id: 'quiet', name: 'Quiet', runId: run.id, baseModel: 'Base-12B' }], voicesDir: () => root, ollamaBaseFor: () => null, update: (/** @type {any} */ _u, /** @type {any} */ _s, /** @type {any} */ p) => Object.assign(saved, p) },
    '../voice/train.cjs': { load: () => run, runsDir: () => root, scriptPath: () => path.join(root, 'train.py') },
    '../ai/providers/ollama.cjs': { tags: async () => [], request: async () => null },
    '../voice/ollamaVoice.cjs': { findQuantize: () => 'q', make: async (/** @type {any} */ o) => { o.onStage('Step 1'); o.onProgress(0.3); await new Promise(r => setTimeout(r, 200)); o.onProgress(1); return { model: o.name, quant: 'Q5_K_M', bytes: 1e9 }; } },
  };
  /** @type {number[]} */
  const shown = [];
  const { Jobs } = require('../electron/core/jobs.cjs'), jobs = new Jobs((/** @type {any} */ s) => shown.push(s.progress));
  const file = require.resolve('../electron/ipc/voice.cjs');
  Module._load = function (/** @type {string} */ id, /** @type {any} */ ...rest) { return fakes[id] && (id === 'electron' || rest[0]?.filename === file) ? fakes[id] : load.call(this, id, ...rest); };
  try {
    const api = require(file)({ jobs, need: () => null, stream: null, koboldExe: null });
    api['voiceLab.ollamaVoice']('quiet');
    while (jobs.current.status === 'running') await new Promise(r => setTimeout(r, 5));
  } finally { Module._load = load; delete require.cache[file]; fs.rmSync(root, { recursive: true, force: true }); }
  assert.equal(jobs.current.error, '');
  assert.equal(jobs.current.status, 'done');
  assert.equal(saved.ollamaModel, 'inkwright-voice-quiet');
  assert.ok(shown.includes(0.3) && shown.at(-1) === 1, 'the bar moves');
});
