// A fake Ollama for E2E tests: /api/version, /api/tags, /api/ps, /api/generate (load, unload and raw streaming
// completions) and /api/chat (streams the director's plan as JSON). It lives in the test process, so it keeps
// running while the app is killed and started again.
import http from 'http';

/**
 * `say`: the answer to a chat that is not about a plan (ADR 144); a function gets the request, and may answer later.
 * An answer that comes in pieces is an async generator (ADR 177).
 * `next`: the words it considers when asked for them, as [token, share] (ADR 143).
 * `embed`: a text as numbers, for search by meaning (ADR 146); /api/pull installs what is asked for.
 * @param {{ embed?: (t: string) => number[], model?: string, plan?: (n: number) => any, beat?: (n: number) => string, beatMs?: number, next?: [string, number][], say?: string | ((body: any) => string | Promise<string> | AsyncGenerator<string>) }} [o]
 */
export async function fakeOllama({ model = 'fake-writer:12b', plan, beat, beatMs = 0, next = [], say = '', embed } = {}) {
  const calls = { chat: [], checks: [], generate: [], words: [], loads: [], unloads: [], embeds: [] };
  const pulled = [];
  const loaded = new Set();
  const json = (res, v) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
  const body = req => new Promise(r => { let s = ''; req.on('data', d => (s += d)); req.on('end', () => r(s ? JSON.parse(s) : {})); });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/api/version') return json(res, { version: '0.12.0' });
    if (url.pathname === '/api/tags') return json(res, { models: [{ name: model, size: 7e9, details: { family: 'llama', parameter_size: '12B', quantization_level: 'Q5_K_M', format: 'gguf' } }, ...pulled.map(name => ({ name, size: 6e8 }))] });
    if (url.pathname === '/api/ps') return json(res, { models: [...loaded].map(m => ({ name: m, model: m, size: 7e9, size_vram: 7e9, context_length: 16384 })) });
    const b = await body(req);
    if (url.pathname === '/api/pull') { pulled.push(b.model); res.writeHead(200, { 'content-type': 'application/x-ndjson' }); return res.end('{"status":"pulling","completed":5,"total":10}\n{"status":"success"}\n'); }
    if (url.pathname === '/api/embed') { calls.embeds.push(b); return json(res, { embeddings: b.input.map(t => (embed ? embed(t) : [1, 0])) }); }
    if (url.pathname === '/api/generate' && !b.prompt) {
      if (b.keep_alive === 0) { loaded.delete(b.model); calls.unloads.push(b.model); } else { loaded.add(b.model); calls.loads.push(b.model); }
      return json(res, { model: b.model, done: true, done_reason: b.keep_alive === 0 ? 'unload' : 'load' });
    }
    if (url.pathname === '/api/generate' && b.stream === false) {   // which words come next, then each carried on to its end
      if (!b.logprobs) return json(res, { response: ' and', done: true });
      calls.words.push(b); loaded.add(b.model);
      return json(res, { response: next[0]?.[0] || '', done: true, logprobs: [{ top_logprobs: next.map(([token, p]) => ({ token, logprob: Math.log(p) })) }] });
    }
    res.writeHead(200, { 'content-type': 'application/x-ndjson' });
    if (url.pathname === '/api/chat') {
      // The director's canon check (ADR 045): no conflicts, counted apart from the plans.
      if ((b.messages || []).some(m => /You check a web novel's scene cards/.test(m.content || ''))) {
        calls.checks.push(b);
        loaded.add(b.model);
        res.write(JSON.stringify({ message: { role: 'assistant', content: JSON.stringify({ conflicts: [] }) }, done: false }) + '\n');
        return res.end(JSON.stringify({ done: true }) + '\n');
      }
      calls.chat.push(b);
      loaded.add(b.model);
      const said = typeof say === 'function' ? say(b) : say, line = (/** @type {string} */ content) => res.write(JSON.stringify({ message: { role: 'assistant', content }, done: false }) + '\n');
      if (typeof said === 'object' && Symbol.asyncIterator in said) for await (const piece of said) line(piece);
      else line(await said || JSON.stringify(plan ? plan(calls.chat.length) : { title: `Chapter ${calls.chat.length}`, scenes: [] }));
      return res.end(JSON.stringify({ done: true }) + '\n');
    }
    if (url.pathname === '/api/generate') {
      calls.generate.push(b);
      loaded.add(b.model);
      const n = calls.generate.length;
      if (beatMs) await new Promise(r => setTimeout(r, beatMs));
      if (res.destroyed) return;
      res.write(JSON.stringify({ response: beat ? beat(n) : `Beat ${n}. The lamp burned on.`, done: false }) + '\n');
      return res.end(JSON.stringify({ done: true, done_reason: 'stop', eval_count: 500, prompt_eval_count: 4000 }) + '\n');
    }
    res.writeHead(404); res.end();
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { host: `http://127.0.0.1:${server.address().port}`, calls, close: () => new Promise(r => { server.closeAllConnections?.(); server.close(r); }) };
}
