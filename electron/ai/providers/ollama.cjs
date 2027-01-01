// Free, local alternative to Claude: any model in Ollama (ported from Webnovel Writer).
const http = require('http');
const https = require('https');
const { spawn } = require('child_process');

const cancelled = () => Object.assign(new Error('Cancelled'), { cancelled: true });

/**
 * One HTTP call to Ollama. With `onLine` the reply is read as JSON lines (streaming); otherwise it resolves to the parsed body.
 * @param {string} host @param {string} pathName @param {unknown} body
 * @param {{ signal?: AbortSignal | undefined, timeout?: number, onLine?: (o: any) => void }} [o]
 * @returns {Promise<any>}
 */
function request(host, pathName, body, { signal, timeout = 3600000, onLine } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(cancelled());
    const u = new URL(pathName, host);
    const lib = u.protocol === 'https:' ? https : http;
    const data = body ? Buffer.from(JSON.stringify(body)) : null;
    const req = lib.request(u, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(data ? { 'Content-Length': data.length } : {}) }, timeout }, res => {
      let buf = '', all = '';
      res.setEncoding('utf8');
      res.on('data', d => {
        if (!onLine) { all += d; return; }
        buf += d;
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
          if (line) { try { onLine(JSON.parse(line)); } catch (e) { if (/** @type {any} */ (e)?.ollama) return req.destroy(/** @type {Error} */ (e)); } }
        }
      });
      res.on('end', () => {
        if ((res.statusCode ?? 0) >= 400) {
          // a streamed request's error body lands in the line buffer; Ollama's {"error": …} is said as its text
          const raw = (all || buf).trim();
          let msg = raw;
          try { msg = JSON.parse(raw).error || raw; } catch { /* plain text */ }
          return reject(new Error(`Ollama error ${res.statusCode}: ${String(msg).slice(0, 300)}`));
        }
        if (onLine) { if (buf.trim()) { try { onLine(JSON.parse(buf)); } catch { /* tail */ } } return resolve(undefined); }
        try { resolve(JSON.parse(all)); } catch { resolve(all); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('Ollama timed out.')));
    req.on('error', e => reject(/** @type {any} */ (e).ollama || /** @type {any} */ (e).cancelled ? e : new Error(`Can't reach Ollama at ${host} (${e.message}). Is Ollama running?`)));
    if (signal) signal.addEventListener('abort', () => req.destroy(cancelled()), { once: true });
    if (data) req.write(data);
    req.end();
  });
}

/** @param {string} host */
async function version(host) {
  try { return (await request(host, '/api/version', null, { timeout: 3000 })).version || null; } catch { return null; }
}

/** @param {string} host */
async function models(host) {
  return (await tags(host)).map(m => m.name);
}

/** Installed models with size and quantisation (GET /api/tags). [] when Ollama can't be reached. */
/** @param {string} host @returns {Promise<{ name: string, size: number, family: string, params: string, quant: string, format: string }[]>} */
async function tags(host) {
  try {
    return ((await request(host, '/api/tags', null, { timeout: 5000 })).models || []).map((/** @type {any} */ m) => ({
      name: m.name, size: Number(m.size) || 0, family: m.details?.family || '', params: m.details?.parameter_size || '',
      quant: m.details?.quantization_level || '', format: m.details?.format || '',
    }));
  } catch { return []; }
}

/** Models loaded in memory right now (GET /api/ps); gpu = share of the model in VRAM (1 = "100% GPU"). */
/** @param {string} host @returns {Promise<{ name: string, size: number, vram: number, gpu: number, context: number | null, expires: string | null }[]>} */
async function ps(host) {
  const r = await request(host, '/api/ps', null, { timeout: 5000 });
  return (r.models || []).map((/** @type {any} */ m) => ({ name: m.name || m.model, size: Number(m.size) || 0, vram: Number(m.size_vram) || 0,
    gpu: m.size ? Math.min(1, (Number(m.size_vram) || 0) / Number(m.size)) : 0, context: m.context_length || null, expires: m.expires_at || null }));
}

/** Loads a model without generating (empty prompt) and keeps it for `keepAlive`. */
/** @param {string} host @param {string} model @param {string} [keepAlive] @param {AbortSignal | undefined} [signal] */
async function load(host, model, keepAlive = '30m', signal) {
  await request(host, '/api/generate', { model, keep_alive: keepAlive, stream: false }, { signal, timeout: 600000 });
}

/** Unloads a model from memory now (keep_alive 0). */
/** @param {string} host @param {string} model */
async function unload(host, model) {
  await request(host, '/api/generate', { model, keep_alive: 0, stream: false }, { timeout: 60000 });
}

/**
 * Raw text completion (POST /api/generate with raw: true): the app built the whole prompt with the chat template
 * itself, so Ollama applies none, and the model continues the pre-filled prose. Thinking is off for prose.
 * @param {string} host
 * @param {{ model: string, prompt: string, options?: Record<string, unknown>, onToken?: ((t: string) => void) | undefined, signal?: AbortSignal | undefined, keepAlive?: string | undefined }} o
 * @returns {Promise<{ text: string, evalCount: number | null, promptEvalCount: number | null, doneReason: string | null }>}
 */
async function generate(host, { model, prompt, options, onToken, signal, keepAlive = '30m' }) {
  let text = '';
  /** @type {any} */
  let last = {};
  await request(host, '/api/generate', { model, prompt, raw: true, think: false, stream: true, options, keep_alive: keepAlive }, {
    signal,
    onLine: o => {
      if (o.error) throw Object.assign(new Error('Ollama: ' + o.error), { ollama: true });
      if (o.response) { text += o.response; onToken?.(o.response); }
      if (o.done) last = o;
    },
  });
  return { text, evalCount: last.eval_count ?? null, promptEvalCount: last.prompt_eval_count ?? null, doneReason: last.done_reason ?? null };
}

/**
 * The words the model considers next (ADR 143). The same context size as for writing: another one would load the model again.
 * @param {string} host @param {{ model: string, prompt: string, options?: Record<string, unknown>, signal?: AbortSignal | undefined }} o
 */
const nextWords = (host, { model, prompt, options, signal }) => require('../nextWords.cjs').nextWords(async (p, n, top) => {
  const r = await request(host, '/api/generate', { model, prompt: p, raw: true, think: false, stream: false, keep_alive: '30m', options: { ...options, num_predict: n, temperature: 0 }, ...(top ? { logprobs: true, top_logprobs: 20 } : {}) }, { signal, timeout: 600000 });
  return { text: String(r.response || ''), top: r.logprobs?.[0]?.top_logprobs };
}, prompt, 'Ollama');

/**
 * Texts as lists of numbers (POST /api/embed), for search by meaning (ADR 146). `cpu`: leave the graphics card alone.
 * @param {string} host @param {{ model: string, input: string[], cpu?: boolean, keepAlive?: string | number, signal?: AbortSignal | undefined }} o @returns {Promise<number[][]>}
 */
async function embed(host, { model, input, cpu = false, keepAlive = '5m', signal }) {
  return (await request(host, '/api/embed', { model, input, keep_alive: keepAlive, options: { num_ctx: 2048, ...(cpu ? { num_gpu: 0 } : {}) } }, { signal, timeout: 300000 })).embeddings;
}

/**
 * messages: [{role, content}] → full reply text.
 * @param {string} host
 * @param {{ model: string, messages: { role: string, content: string }[], options?: Record<string, unknown>, format?: unknown, think?: boolean, onToken?: ((t: string) => void) | undefined, onEnd?: (e: { doneReason: string | null, promptTokens: number | null }) => void, signal?: AbortSignal | undefined }} o
 *   onEnd: why the answer ended ('length': it ran out of room and is unfinished).
 *   think: false stops a thinking model (qwen3) from spending the token budget on thoughts before the answer.
 */
async function chat(host, { model, messages, options, format, think, onToken, onEnd, signal }) {
  let out = '';
  await request(host, '/api/chat', { model, messages, stream: true, options, keep_alive: '30m', ...(format ? { format } : {}), ...(think === undefined ? {} : { think }) }, {
    signal,
    onLine: o => {
      if (o.error) throw Object.assign(new Error('Ollama: ' + o.error), { ollama: true });
      const t = o.message?.content || '';
      if (t) { out += t; onToken?.(t); }
      if (o.done) onEnd?.({ doneReason: o.done_reason ?? null, promptTokens: o.prompt_eval_count ?? null });
    },
  });
  return out;
}

/**
 * @param {string} host @param {string} model
 * @param {{ onProgress?: (p: { status: string, completed: number, total: number }) => void, signal?: AbortSignal | undefined }} o
 */
async function pull(host, model, { onProgress, signal }) {
  await request(host, '/api/pull', { model, stream: true }, {
    signal, timeout: 7200000,
    onLine: o => {
      if (o.error) throw Object.assign(new Error('Ollama: ' + o.error), { ollama: true });
      onProgress?.({ status: o.status || '', completed: o.completed || 0, total: o.total || 0 });
    },
  });
}

// How Inkwright starts Ollama (HANDOFF Part 4 #4, #5): one model at a time (12 GB cards can't hold writer and
// helper together), one request at a time, flash attention so the q8_0 KV cache works, and no cloud models.
const SERVE_ENV = { OLLAMA_MAX_LOADED_MODELS: '1', OLLAMA_NUM_PARALLEL: '1', OLLAMA_FLASH_ATTENTION: '1', OLLAMA_KV_CACHE_TYPE: 'q8_0', OLLAMA_NO_CLOUD: '1' };

/** Starts `ollama serve` on its own, so it goes on when Inkwright closes. Rejects with a sentence when Ollama is not there. @returns {Promise<void>} */
function ensureRunning() {
  return new Promise((done, fail) => {
    const p = spawn('ollama', ['serve'], { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, ...SERVE_ENV } });
    p.on('error', () => fail(new Error('Ollama was not found on this PC. Install it from ollama.com, then try again.')));
    p.on('spawn', () => { p.unref(); done(); });
  });
}

/** Only this PC: the host Ollama is reached at (explicit chapters may not go anywhere else). @param {string} host */
function isLocalHost(host) {
  try { return ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(new URL(host).hostname); } catch { return false; }
}

/**
 * A model whose weights are on this PC. Ollama doesn't document how cloud models are marked, so this fails closed:
 * the model must be installed (in /api/tags), weigh at least 500 MB (a cloud entry is a tiny stub) and not be
 * named like a cloud model.
 * @param {{ name: string, size: number }[]} installed @param {string} model
 */
function isLocalModel(installed, model) {
  const m = installed.find(x => x.name === model || x.name === `${model}:latest`);
  return !!m && m.size >= 500 * 1024 * 1024 && !/cloud/i.test(m.name);
}

const capabilities = Object.freeze({ jsonSchema: true, sessions: false, fileTools: false, rawCompletion: true, minP: true, dry: false, xtc: false, phraseBan: false, logitBias: false, local: true });

module.exports = { id: 'ollama', capabilities, request, version, models, tags, ps, load, unload, chat, pull, ensureRunning, isLocalHost, isLocalModel, SERVE_ENV, generate, nextWords, embed };
