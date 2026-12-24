// Stop also works while a local model is still being loaded: nothing more is asked, and it counts as stopped, not as an error.
import { test, onTestFinished } from 'vitest';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ollama = require('../electron/ai/providers/ollama.cjs');
const residency = require('../electron/ai/residency.cjs');

/** A small Ollama that holds back its answer to one path. */
async function fake({ loaded = [], slow = '', body = { done: true } } = {}) {
  const seen = [], cut = [];
  let hit = () => {};
  const server = http.createServer((req, res) => { let s = ''; req.on('data', c => (s += c)); req.on('end', () => {
    const b = s ? JSON.parse(s) : {}, name = req.url === '/api/generate' && b.prompt === undefined ? (b.keep_alive === 0 ? 'unload' : 'load') : req.url;
    seen.push(name);
    res.on('close', () => { if (!res.writableEnded) cut.push(name); });
    if (name === slow) { hit(); setTimeout(() => res.end(JSON.stringify(body)), 120); return; }
    res.end(JSON.stringify(req.url === '/api/ps' ? { models: loaded.map(n => ({ name: n })) } : body));
  }); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  onTestFinished(() => { server.closeAllConnections(); server.close(); });
  return { host: `http://127.0.0.1:${server.address().port}`, seen, cut, reached: new Promise(r => { hit = r; }) };
}
const stopped = e => e.cancelled === true && !/reach Ollama/.test(e.message);
const later = ms => new Promise(r => setTimeout(r, ms));

test('a request that was stopped before it began is never sent', async () => {
  const f = await fake(), c = new AbortController(); c.abort();
  await assert.rejects(ollama.chat(f.host, { model: 'm', messages: [], signal: c.signal }), stopped);
  await assert.rejects(ollama.generate(f.host, { model: 'm', prompt: 'x', signal: c.signal }), stopped);
  await later(30);
  assert.deepEqual(f.seen, []);
});

test('a request stopped on its way says it was stopped, not that Ollama is missing', async () => {
  const f = await fake({ slow: '/api/chat' }), c = new AbortController();
  const p = ollama.chat(f.host, { model: 'm', messages: [], signal: c.signal });
  f.reached.then(() => c.abort());
  await assert.rejects(p, stopped);
  await assert.rejects(ollama.chat('http://127.0.0.1:1', { model: 'm', messages: [] }), /Can't reach Ollama/);
});

test('Stop in the middle of an answer', async () => {
  const server = http.createServer((_q, res) => { res.write('{"message":{"content":"A "}}\n'); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  onTestFinished(() => { server.closeAllConnections(); server.close(); });
  const c = new AbortController();
  await assert.rejects(ollama.chat(`http://127.0.0.1:${server.address().port}`, { model: 'm', messages: [], signal: c.signal, onToken: () => c.abort() }), stopped);
});

test('Stop while the model loads ends the loading, and nothing is asked afterwards', async () => {
  const f = await fake({ slow: 'load' }), c = new AbortController();
  const p = residency.ensureOnly(f.host, 'm', { signal: c.signal });
  f.reached.then(() => c.abort());
  await assert.rejects(p, stopped);
  await later(30);
  assert.deepEqual(f.seen, ['/api/ps', 'load']);
  assert.deepEqual(f.cut, ['load']);
});

test('Stop while another model is unloaded: the unloading is finished, and nothing is loaded', async () => {
  const f = await fake({ loaded: ['old:12b', 'older:12b'], slow: 'unload' }), c = new AbortController();
  const p = residency.ensureOnly(f.host, 'm', { signal: c.signal });
  f.reached.then(() => c.abort());
  await assert.rejects(p, stopped);
  assert.deepEqual(f.seen, ['/api/ps', 'unload']);
  assert.deepEqual(f.cut, [], 'an unload is never cut off');
});

test('the phases of a draft pass Stop on', async () => {
  const c = new AbortController(), got = [];
  const phase = residency.phases('h', { writer: 'w' }, { signal: c.signal, ensure: async (_h, _m, o) => { got.push(o.signal); return { unloaded: [], loadedMs: 0, gpu: 1 }; } });
  await phase('writer');
  const { realDeps } = require('../electron/core/director.cjs');
  for (const s of [{ ollamaModel: 'w' }, { ollamaModel: 'w', writerBackend: 'koboldcpp' }]) {
    await realDeps({ ollamaHost: 'h', ...s }, { signal: c.signal, unloadAll: async () => [], ensure: async (_h, _m, o) => { got.push(o.signal); return { unloaded: [], loadedMs: 0, gpu: 1 }; } }).phase('helper');
  }
  assert.deepEqual(got.map(x => x === c.signal), [true, true, true]);
});
