// Author's list (2026-12-14): KoboldCpp installed, started and stopped by Inkwright (ADR 036).
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');

const kr = require('../electron/ai/koboldRun.cjs');

const made = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-kr-')); made.push(d); return d; };
afterAll(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const HASH = 'a'.repeat(64);
const release = (assets) => async () => ({ ok: true, json: async () => ({ tag_name: 'v1.126.2', assets }) });
const ASSETS = [
  { name: 'koboldcpp.exe', size: 660626255, digest: `sha256:${HASH}`, browser_download_url: 'https://github.com/LostRuins/koboldcpp/releases/download/v1.126.2/koboldcpp.exe' },
  { name: 'koboldcpp-nocuda.exe', size: 91750726, digest: `sha256:${'b'.repeat(64)}`, browser_download_url: 'https://github.com/LostRuins/koboldcpp/releases/download/v1.126.2/koboldcpp-nocuda.exe' },
  { name: 'koboldcpp-linux-x64', size: 1, digest: '', browser_download_url: 'x' },
];

test('install downloads the build for the card, checked against GitHub\'s SHA-256, into Inkwright\'s folder', async () => {
  const ud = tmp();
  const calls = [];
  const r = await kr.install(ud, { variant: 'vulkan', fetchFn: release(ASSETS), download: async (f, o) => { calls.push({ f, o }); return 'downloaded'; } });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].f.sha256, 'b'.repeat(64));
  assert.equal(calls[0].f.size, 91750726);
  assert.equal(calls[0].f.dest, path.join(ud, 'koboldcpp', 'koboldcpp.exe'));
  assert.deepEqual(calls[0].o.allowHosts, ['github.com']);
  assert.equal(r.version, '1.126.2');
});

test('install refuses a file without a SHA-256 or from another place', async () => {
  const noHash = [{ ...ASSETS[0], digest: '' }];
  await assert.rejects(kr.install(tmp(), { fetchFn: release(noHash), download: async () => 'x' }), /SHA-256/);
  const elsewhere = [{ ...ASSETS[0], browser_download_url: 'https://example.com/koboldcpp.exe' }];
  await assert.rejects(kr.install(tmp(), { fetchFn: release(elsewhere), download: async () => 'x' }), /GitHub/);
});

test('Ollama\'s downloaded models are offered as GGUF files, with the names Ollama shows', () => {
  const dir = tmp();
  const man = (rel, digest, size) => { const p = path.join(dir, 'manifests', ...rel.split('/')); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify({ layers: [{ mediaType: 'application/vnd.ollama.image.template', digest: 'sha256:t' }, { mediaType: 'application/vnd.ollama.image.model', digest, size }] })); };
  fs.mkdirSync(path.join(dir, 'blobs'));
  fs.writeFileSync(path.join(dir, 'blobs', 'sha256-111'), 'GGUF');
  fs.writeFileSync(path.join(dir, 'blobs', 'sha256-222'), 'GGUF');
  man('registry.ollama.ai/library/mistral-nemo/12b', 'sha256:111', 7);
  man('hf.co/bartowski/Rocinante-X-12B-GGUF/Q5_K_M', 'sha256:222', 9);
  man('registry.ollama.ai/library/gone/latest', 'sha256:333', 1);   // blob missing: not offered
  const list = kr.ollamaModels(dir);
  assert.deepEqual(list.map(m => m.name), ['hf.co/bartowski/Rocinante-X-12B-GGUF:Q5_K_M', 'mistral-nemo:12b']);
  assert.equal(list[1].file, path.join(dir, 'blobs', 'sha256-111'));
  assert.deepEqual(kr.ollamaModels(path.join(dir, 'nothing')), []);
});

test('the command line starts KoboldCpp headless, on the GPU, with the model and context size', () => {
  const a = kr.args({ model: 'C:\\m.gguf', port: 5002, contextsize: 16384, gpu: 'cuda' });
  assert.deepEqual(a, ['--model', 'C:\\m.gguf', '--port', '5002', '--contextsize', '16384', '--gpulayers', '-1', '--usecuda', '--skiplauncher', '--quiet']);
  assert.ok(kr.args({ model: 'm', gpu: 'vulkan' }).includes('--usevulkan'));
  assert.equal(kr.portOf('http://127.0.0.1:5003'), 5003);
  assert.equal(kr.templateFor('qwen3:14b'), 'chatml');
  assert.equal(kr.templateFor('mistral-nemo:12b'), 'mistral');
});

/** A fake process and a fake KoboldCpp that answers once "loaded". */
function fakes({ loadAfter = 2, dies = false } = {}) {
  let up = false, polls = 0, alive = false;
  const spawned = [], killed = [];
  const deps = {
    version: async () => { if (alive && !up && !dies && ++polls >= loadAfter) up = true; return up ? '1.126.2' : null; },
    spawn: (exe, args) => { const p = new EventEmitter(); p.pid = 100 + spawned.length; p.stdout = new EventEmitter(); p.stderr = new EventEmitter(); spawned.push({ exe, args, p }); alive = true; if (dies) queueMicrotask(() => { p.stderr.emit('data', 'CUDA error: out of memory'); p.emit('exit', 1); }); return p; },
    kill: pid => { killed.push(pid); up = false; polls = 0; alive = false; },
    sleep: async () => {},
  };
  return { deps, spawned, killed, setUp: v => { up = v; } };
}

test('ensure starts KoboldCpp once, restarts it for another model, and stop frees the card', async () => {
  const dir = tmp();
  const exe = path.join(dir, 'koboldcpp.exe'); fs.writeFileSync(exe, '');
  const m1 = path.join(dir, 'a.gguf'); fs.writeFileSync(m1, '');
  const m2 = path.join(dir, 'b.gguf'); fs.writeFileSync(m2, '');
  const f = fakes();
  const r = kr.runner(f.deps);
  const host = 'http://127.0.0.1:5001';
  const a = await r.ensure({ exe, model: m1, host });
  assert.equal(a.started, true);
  assert.equal((await r.ensure({ exe, model: m1, host })).started, false);
  assert.equal(f.spawned.length, 1);
  assert.equal((await r.state(host)).state, 'inkwright');
  await r.ensure({ exe, model: m2, host });
  assert.deepEqual(f.killed, [100]);
  assert.equal(f.spawned.length, 2);
  assert.equal(await r.stop(host), true);
  assert.deepEqual(f.killed, [100, 101]);
  assert.equal(await r.stop(host), false);
});

test('a KoboldCpp started by hand is used as it is and never stopped', async () => {
  const f = fakes();
  f.setUp(true);
  const r = kr.runner(f.deps);
  const x = await r.ensure({ exe: 'nope', model: 'nope', host: 'http://127.0.0.1:5001' });
  assert.equal(x.external, true);
  assert.equal(f.spawned.length, 0);
  assert.equal((await r.state('http://127.0.0.1:5001')).state, 'external');
  assert.equal(await r.stop(), false);
});

test('a KoboldCpp that dies while loading says why; a missing exe or model is a plain message', async () => {
  const dir = tmp();
  const exe = path.join(dir, 'koboldcpp.exe'); fs.writeFileSync(exe, '');
  const m = path.join(dir, 'a.gguf'); fs.writeFileSync(m, '');
  const r = kr.runner(fakes({ dies: true }).deps);
  await assert.rejects(r.ensure({ exe, model: m, host: 'http://127.0.0.1:5001' }), /out of memory/);
  const r2 = kr.runner(fakes().deps);
  await assert.rejects(r2.ensure({ exe: path.join(dir, 'none.exe'), model: m, host: 'http://127.0.0.1:5001' }), /isn’t installed/);
  await assert.rejects(r2.ensure({ exe, model: path.join(dir, 'none.gguf'), host: 'http://127.0.0.1:5001' }), /Pick the model/);
});

// Author, 2026-12-14: "it should already be somewhere on my machine" (E:\KoboldCpp, with its models next to it).
test('a KoboldCpp the author already has is found: Inkwright\'s own copy first, then the usual folders', () => {
  const ud = tmp(); const drive = tmp(); const home = tmp();
  assert.equal(kr.find({ userData: ud, roots: [drive], home }), null);
  fs.mkdirSync(path.join(drive, 'KoboldCpp'));
  fs.writeFileSync(path.join(drive, 'KoboldCpp', 'koboldcpp.exe'), 'x');
  assert.equal(kr.find({ userData: ud, roots: [drive], home }), path.join(drive, 'KoboldCpp', 'koboldcpp.exe'));
  fs.mkdirSync(path.join(home, 'Downloads'));
  fs.writeFileSync(path.join(home, 'Downloads', 'koboldcpp-nocuda.exe'), 'x');
  assert.equal(kr.find({ userData: ud, roots: [], home }), path.join(home, 'Downloads', 'koboldcpp-nocuda.exe'));
  fs.mkdirSync(path.join(ud, 'koboldcpp'));
  fs.writeFileSync(path.join(ud, 'koboldcpp', 'koboldcpp.exe'), 'x');
  assert.equal(kr.find({ userData: ud, roots: [drive], home }), path.join(ud, 'koboldcpp', 'koboldcpp.exe'));
});

test('GGUF files next to koboldcpp.exe and in its models folder are offered too', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'koboldcpp.exe'), 'x');
  fs.writeFileSync(path.join(dir, 'Side-7B.Q4_K_M.gguf'), 'abc');
  fs.mkdirSync(path.join(dir, 'models'));
  fs.writeFileSync(path.join(dir, 'models', 'Rocinante-X-12B-v1-Q5_K_M.gguf'), 'abcd');
  fs.writeFileSync(path.join(dir, 'models', 'notes.txt'), 'no');
  const got = kr.ggufNear(path.join(dir, 'koboldcpp.exe'));
  assert.deepEqual(got.map(m => [m.name, m.size]), [['Rocinante-X-12B-v1-Q5_K_M', 4], ['Side-7B.Q4_K_M', 3]]);
  assert.equal(got[0].file, path.join(dir, 'models', 'Rocinante-X-12B-v1-Q5_K_M.gguf'));
  assert.deepEqual(kr.ggufNear(path.join(tmp(), 'nothing', 'koboldcpp.exe')), []);
});

/** A runner whose program is up, but does not answer the next `silent` version checks; `slowEnd`: checks until it has really ended. */
async function silentProgram(silent, { slowEnd = 0 } = {}) {
  const dir = tmp(), exe = path.join(dir, 'koboldcpp.exe'), model = path.join(dir, 'a.gguf');
  fs.writeFileSync(exe, ''); fs.writeFileSync(model, '');
  const host = 'http://127.0.0.1:5001', w = { alive: new Set(), most: 0, spawned: 0, killed: [], quiet: 0, sleeps: 0, ending: null };
  const r = kr.runner({
    version: async () => (w.quiet > 0 ? (w.quiet--, null) : w.alive.size ? '1.126.2' : null),
    spawn: () => { const p = Object.assign(new EventEmitter(), { pid: 100 + w.spawned++, stdout: null, stderr: null }); w.alive.add(p); w.most = Math.max(w.most, w.alive.size); return p; },
    kill: pid => { w.killed.push(pid); w.quiet = 0; w.ending = { p: [...w.alive].find(p => p.pid === pid), left: slowEnd }; if (!slowEnd) { w.alive.delete(w.ending.p); w.ending.p.emit('exit', 1); w.ending = null; } else w.quiet = 1000; },
    sleep: async () => { w.sleeps++; if (w.ending && --w.ending.left <= 0) { w.alive.delete(w.ending.p); w.ending.p.emit('exit', 1); w.ending = null; w.quiet = 0; } },
  });
  const o = { exe, model, host };
  await r.ensure(o);
  w.quiet = silent;
  return { r, w, o };
}

test('a program that is only busy and misses a version check is kept, not started a second time', async () => {
  const { r, w, o } = await silentProgram(2);
  assert.deepEqual(await r.ensure(o), { started: false, ms: 0, external: false });
  assert.deepEqual([w.spawned, w.killed.length], [1, 0]);
});

test('a program that never answers again is stopped, and gone, before a new one starts', async () => {
  const { r, w, o } = await silentProgram(1000, { slowEnd: 5 });
  assert.equal((await r.ensure(o)).started, true);
  assert.deepEqual(w.killed, [100]);
  assert.deepEqual([w.spawned, w.most], [2, 1], 'never two at once');
});

test('Stop while a silent program is asked again: nothing is stopped or started', async () => {
  const { r, w, o } = await silentProgram(1000), c = new AbortController(); c.abort();
  await assert.rejects(r.ensure({ ...o, signal: c.signal }), e => e.cancelled === true);
  assert.deepEqual([w.spawned, w.killed.length], [1, 0]);
});

test('another address in Settings: the program at the old one is stopped first', async () => {
  const { r, w, o } = await silentProgram(0);
  w.quiet = 1;   // nothing answers at the new address yet
  assert.equal((await r.ensure({ ...o, host: 'http://127.0.0.1:5009' })).started, true);
  assert.deepEqual([w.killed, w.most], [[100], 1]);
});
