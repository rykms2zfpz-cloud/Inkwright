// M6: KoboldCpp as an optional writer backend (HANDOFF Part 14: Ollama default, KoboldCpp optional; Part 4 P1 #8).
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const http = require('http');

const kobold = require('../electron/ai/providers/koboldcpp.cjs');
const director = require('../electron/core/director.cjs');
const slop = require('../electron/ai/slop.cjs');

/** A fake KoboldCpp: records the bodies it gets and streams the tokens as SSE. */
function fake(tokens = ['The ', 'plate ', 'rang.']) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', d => { body += d; });
    req.on('end', () => {
      seen.push({ url: req.url, body: body ? JSON.parse(body) : null });
      if (req.url === '/api/extra/version') return res.end(JSON.stringify({ result: 'KoboldCpp', version: '1.99' }));
      if (req.url === '/api/v1/model') return res.end(JSON.stringify({ result: 'koboldcpp/Rocinante-X-12B-v1-Q5_K_M' }));
      if (req.url === '/api/extra/abort') return res.end(JSON.stringify({ success: true }));
      if (req.url === '/api/extra/generate/stream') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        for (const t of tokens) res.write(`event: message\ndata: ${JSON.stringify({ token: t, finish_reason: null })}\n\n`);
        res.write(`event: message\ndata: ${JSON.stringify({ token: '', finish_reason: 'stop' })}\n\n`);
        return res.end();
      }
      res.statusCode = 404; res.end('{}');
    });
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ host: `http://127.0.0.1:${server.address().port}`, seen, close: () => server.close() })));
}

test('streams the SSE tokens and maps the sampler to KoboldCpp names, with DRY, XTC and the banned phrases', async () => {
  const f = await fake();
  const got = [];
  const r = await kobold.generate(f.host, { prompt: 'P', options: { num_ctx: 16384, num_predict: 600, temperature: 0.9, min_p: 0.05, top_p: 1, top_k: 0, repeat_penalty: 1.03, stop: ['[INST]'] }, onToken: t => got.push(t) });
  f.close();
  assert.equal(r.text, 'The plate rang.');
  assert.deepEqual(got, ['The ', 'plate ', 'rang.']);
  assert.equal(r.doneReason, 'stop');
  const b = f.seen.find(x => x.url === '/api/extra/generate/stream').body;
  assert.equal(b.prompt, 'P');
  assert.equal(b.max_context_length, 16384);
  assert.equal(b.max_length, 600);
  assert.equal(b.rep_pen, 1.03);
  assert.equal(b.min_p, 0.05);
  assert.deepEqual(b.stop_sequence, ['[INST]']);
  assert.ok(b.dry_multiplier > 0 && b.dry_allowed_length >= 2);
  assert.ok(b.xtc_probability > 0 && b.xtc_threshold > 0);
  assert.ok(b.banned_strings.includes('a testament to'));
  assert.ok(typeof b.genkey === 'string' && b.genkey.length > 4);
});

test('version and model name; a stopped job sends abort with its genkey', async () => {
  const f = await fake();
  assert.equal(await kobold.version(f.host), '1.99');
  assert.equal(await kobold.model(f.host), 'Rocinante-X-12B-v1-Q5_K_M');
  assert.equal(await kobold.version('http://127.0.0.1:1'), null);
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(kobold.generate(f.host, { prompt: 'P', options: {}, signal: ac.signal }), /Cancelled/);
  await new Promise(r => setTimeout(r, 50));
  f.close();
  assert.ok(f.seen.some(x => x.url === '/api/extra/abort' && typeof x.body.genkey === 'string'));
  assert.equal(kobold.capabilities.dry, true);
  assert.equal(kobold.capabilities.phraseBan, true);
});

test('the director writes with KoboldCpp when it is the writer backend; explicit beats need it on this PC', async () => {
  const f = await fake(['Ink.']);
  const s = { ollamaHost: 'http://127.0.0.1:11434', ollamaModel: 'x', helperModel: 'h', writerBackend: 'koboldcpp', koboldHost: f.host };
  const deps = director.realDeps(s, { ensure: async () => ({ unloaded: [], loadedMs: 0, gpu: 1 }), unloadAll: async () => [] });
  assert.equal(await deps.write({ prompt: 'P', options: { num_predict: 10 } }), 'Ink.');
  assert.equal(await deps.write({ prompt: 'P', options: { num_predict: 10 }, private: true }), 'Ink.');
  assert.match(deps.model, /koboldcpp/i);
  f.close();
  const remote = director.realDeps({ ...s, koboldHost: 'http://192.168.1.20:5001' }, {});
  await assert.rejects(remote.write({ prompt: 'P', options: {}, private: true }), /this PC/);
});

test('the writer phase frees Ollama for KoboldCpp; the helper phase loads only the helper', async () => {
  const calls = [];
  const s = { ollamaHost: 'http://127.0.0.1:11434', ollamaModel: '', helperModel: 'h', writerBackend: 'koboldcpp', koboldHost: 'http://127.0.0.1:5001' };
  const deps = director.realDeps(s, { ensure: async (_h, m) => { calls.push(['ensure', m]); return { unloaded: [], loadedMs: 5, gpu: 1 }; }, unloadAll: async () => { calls.push(['unloadAll']); return ['h']; } });
  await deps.phase('helper');
  await deps.phase('writer');
  assert.deepEqual(calls, [['ensure', 'h'], ['unloadAll']]);
});

test('the slop list: phrases are lower-case, unique, and found in text', () => {
  assert.equal(new Set(slop.PHRASES).size, slop.PHRASES.length);
  assert.ok(slop.PHRASES.every(p => p === p.toLowerCase()));
  const hits = slop.find('Her voice was barely above a whisper. It was a testament to the years.');
  assert.deepEqual(hits.map(h => h.phrase).sort(), ['a testament to', 'barely above a whisper']);
});

test('with a KoboldCpp model picked, Inkwright starts KoboldCpp for the writer and stops it before Ollama loads a model', async () => {
  const calls = [];
  const kobold = {
    ensure: async o => { calls.push(['kobold.start', o.model, o.contextsize, o.gpu]); return { started: true, ms: 9, external: false }; },
    stop: async () => { calls.push(['kobold.stop']); return true; },
  };
  const s = { ollamaHost: 'http://127.0.0.1:11434', ollamaModel: 'x', helperModel: 'h', writerBackend: 'koboldcpp', koboldHost: 'http://127.0.0.1:5001',
    koboldExe: 'C:\\k\\koboldcpp.exe', koboldModel: 'C:\\m\\nemo.gguf', koboldContext: 16384, koboldGpu: 'cuda' };
  const deps = director.realDeps(s, { kobold, localDirector: true, ensure: async (_h, m) => { calls.push(['ollama', m]); return { unloaded: [], loadedMs: 5, gpu: 1 }; }, unloadAll: async () => { calls.push(['unloadAll']); return []; } });
  const w = await deps.phase('writer');
  assert.equal(w.swapped, true);
  await deps.phase('helper');
  await deps.phase('director');
  assert.deepEqual(calls, [['unloadAll'], ['kobold.start', 'C:\\m\\nemo.gguf', 16384, 'cuda'], ['kobold.stop'], ['ollama', 'h'], ['kobold.stop']]);
  // without a picked model, KoboldCpp is the author's own (started by hand): never started or stopped
  calls.length = 0;
  const own = director.realDeps({ ...s, koboldModel: '' }, { kobold, ensure: async () => ({ unloaded: [], loadedMs: 0, gpu: 1 }), unloadAll: async () => [] });
  await own.phase('writer'); await own.phase('helper');
  assert.deepEqual(calls, []);
});
