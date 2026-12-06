// KoboldCpp as an optional writer (HANDOFF Part 14: Ollama first, KoboldCpp optional). KoboldCpp runs one GGUF
// that the author started it with, and its samplers are what Ollama lacks: DRY (stops repeated phrases), XTC
// (skips the most likely word now and then, so the prose is less flat) and banned_strings (it backtracks when a
// slop phrase appears). API fields checked against koboldcpp.py: POST /api/extra/generate/stream sends
// "data: {token, finish_reason}" events; /api/extra/abort stops a generation by its genkey.
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const slop = require('../slop.cjs');

/** Defaults for prose (DRY and XTC values from the KoboldCpp and SillyTavern docs' recommended starting points). */
const PROSE = { dry_multiplier: 0.8, dry_base: 1.75, dry_allowed_length: 2, dry_penalty_last_n: 0, dry_sequence_breakers: ['\n', ':', '"', '*'], xtc_threshold: 0.1, xtc_probability: 0.5, rep_pen_range: 1024 };

/** @param {string} host @param {string} p @param {any} body @param {{ signal?: AbortSignal, timeout?: number, onEvent?: (o: any) => void }} [o] */
function request(host, p, body, { signal, timeout = 3600000, onEvent } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(Object.assign(new Error('Cancelled'), { cancelled: true }));
    const u = new URL(p, host);
    const lib = u.protocol === 'https:' ? https : http;
    const data = body ? Buffer.from(JSON.stringify(body)) : null;
    const req = lib.request(u, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(data ? { 'Content-Length': data.length } : {}) }, timeout }, res => {
      let buf = '', all = '';
      res.setEncoding('utf8');
      res.on('data', d => {
        if (!onEvent) { all += d; return; }
        buf += d;
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2);
          const line = block.split('\n').find(l => l.startsWith('data:'));
          if (line) { try { onEvent(JSON.parse(line.slice(5).trim())); } catch { /* keep-alive or partial */ } }
        }
      });
      res.on('end', () => {
        if (/** @type {number} */ (res.statusCode) >= 400) return reject(new Error(`KoboldCpp error ${res.statusCode}: ${all.slice(0, 300)}`));
        if (onEvent) return resolve(undefined);
        try { resolve(JSON.parse(all)); } catch { resolve(all); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('KoboldCpp timed out.')));
    req.on('error', e => reject(/** @type {any} */ (e).cancelled ? e : new Error(`Can't reach KoboldCpp at ${host} (${e.message}). Is KoboldCpp running?`)));
    signal?.addEventListener('abort', () => req.destroy(Object.assign(new Error('Cancelled'), { cancelled: true })), { once: true });
    if (data) req.write(data);
    req.end();
  });
}

/** @param {string} host @returns {Promise<string | null>} */
async function version(host) {
  try { const r = await request(host, '/api/extra/version', null, { timeout: 3000 }); return r?.result === 'KoboldCpp' ? String(r.version) : null; } catch { return null; }
}

/** The loaded model's name, without the "koboldcpp/" prefix. @param {string} host */
async function model(host) {
  try { return String((await request(host, '/api/v1/model', null, { timeout: 3000 })).result || '').replace(/^koboldcpp\//, '') || null; } catch { return null; }
}

/** Ollama-style options (what the director builds) → KoboldCpp genparams. @param {Record<string, any>} o */
function genparams(o = {}) {
  /** @type {Record<string, any>} */
  const g = { ...PROSE, banned_strings: slop.PHRASES };
  const map = { num_ctx: 'max_context_length', num_predict: 'max_length', temperature: 'temperature', min_p: 'min_p', top_p: 'top_p', top_k: 'top_k', repeat_penalty: 'rep_pen', stop: 'stop_sequence', seed: 'sampler_seed' };
  for (const [k, v] of Object.entries(map)) if (o[k] != null) g[v] = o[k];
  return g;
}

/**
 * Raw completion with streaming. Stopping the job sends /api/extra/abort so KoboldCpp frees the GPU at once.
 * @param {string} host
 * @param {{ prompt: string, options?: Record<string, any>, onToken?: (t: string) => void, signal?: AbortSignal }} o
 */
async function generate(host, { prompt, options, onToken, signal }) {
  const genkey = `ink${crypto.randomBytes(6).toString('hex')}`;
  let text = '', doneReason = null;
  const abort = () => { request(host, '/api/extra/abort', { genkey }, { timeout: 5000 }).catch(() => {}); };
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    await request(host, '/api/extra/generate/stream', { prompt, genkey, ...genparams(options) }, {
      signal,
      onEvent: e => {
        if (e.token) { text += e.token; onToken?.(e.token); }
        if (e.finish_reason) doneReason = e.finish_reason;
      },
    });
  } finally { signal?.removeEventListener('abort', abort); }
  return { text, evalCount: null, promptEvalCount: null, doneReason };
}

const capabilities = Object.freeze({ jsonSchema: true, sessions: false, fileTools: false, rawCompletion: true, minP: true, dry: true, xtc: true, phraseBan: true, logitBias: true, local: true });

module.exports = { id: 'koboldcpp', capabilities, request, version, model, generate, genparams, PROSE };
