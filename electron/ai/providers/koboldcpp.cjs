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
/**
 * Adaptive-P (KoboldCpp 1.105.2 and later; ADR 044): it aims for words of middling probability, which breaks the chains
 * of near-certain words that make stock phrases. KoboldCpp always runs it last (gpttype_adapter.cpp: "adaptive p must
 * be last"). Its docs: min-p 0.03 in front of it, neutral temperature, target 0.5, decay 0.9; XTC is not needed.
 */
const ADAPTIVE = { adaptive_target: 0.5, adaptive_decay: 0.9, min_p: 0.03, temperature: 1, xtc_probability: 0 };
const ADAPTIVE_SINCE = [1, 105, 2];

/** "1.105.2" → true when it is at least `min`. @param {string | null} v @param {number[]} min */
function atLeast(v, min) {
  const p = String(v || '').split('.').map(x => parseInt(x, 10) || 0);
  for (let i = 0; i < min.length; i++) { const have = p[i] || 0, want = min[i] || 0; if (have !== want) return have > want; }
  return true;
}

/** KoboldCpp's version per host, asked at most once a minute. @type {Map<string, { at: number, v: Promise<string | null> }>} */
const known = new Map();
/** @param {string} host */
function versionOf(host) {
  const k = known.get(host);
  if (k && Date.now() - k.at < 60000) return k.v;
  const v = version(host);
  known.set(host, { at: Date.now(), v });
  return v;
}

/** @param {string} host @param {string} p @param {any} body @param {{ signal?: AbortSignal | undefined, timeout?: number, onEvent?: (o: any) => void }} [o] */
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

/**
 * Ollama-style options (what the director builds) → KoboldCpp genparams. Extra options: `extra_bans` (learned
 * phrases), `names` (the novel's names, never banned), `sampler` ('auto' or 'classic'). `ver` is KoboldCpp's version:
 * Adaptive-P and the long ban list need 1.105.2 or later; older or unknown versions get DRY + XTC and 48 phrases.
 * @param {Record<string, any>} o @param {string | null} [ver]
 */
function genparams(o = {}, ver = null) {
  const modern = atLeast(ver, ADAPTIVE_SINCE);
  const bans = slop.banList({ names: o.names || [], extra: o.extra_bans || [], max: modern ? slop.MAX_BANS : slop.OLD_MAX_BANS });
  /** @type {Record<string, any>} */
  const g = { ...PROSE, banned_strings: bans };
  const map = { num_ctx: 'max_context_length', num_predict: 'max_length', temperature: 'temperature', min_p: 'min_p', top_p: 'top_p', top_k: 'top_k', repeat_penalty: 'rep_pen', stop: 'stop_sequence', seed: 'sampler_seed' };
  for (const [k, v] of Object.entries(map)) if (o[k] != null) g[v] = o[k];
  if (modern && o.sampler !== 'classic') Object.assign(g, ADAPTIVE);
  return g;
}

/**
 * Raw completion with streaming. Stopping the job sends /api/extra/abort so KoboldCpp frees the GPU at once.
 * @param {string} host
 * @param {{ prompt: string, options?: Record<string, any>, onToken?: ((t: string) => void) | undefined, signal?: AbortSignal | undefined }} o
 */
async function generate(host, { prompt, options, onToken, signal }) {
  const genkey = `ink${crypto.randomBytes(6).toString('hex')}`;
  let text = '', doneReason = null;
  const abort = () => { request(host, '/api/extra/abort', { genkey }, { timeout: 5000 }).catch(() => {}); };
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    const ver = await versionOf(host);
    await request(host, '/api/extra/generate/stream', { prompt, genkey, ...genparams(options, ver) }, {
      signal,
      onEvent: e => {
        if (e.token) { text += e.token; onToken?.(e.token); }
        if (e.finish_reason) doneReason = e.finish_reason;
      },
    });
  } finally { signal?.removeEventListener('abort', abort); }
  return { text, evalCount: null, promptEvalCount: null, doneReason };
}

/**
 * The words the model considers next (ADR 143), without the samplers for prose. Checked with 1.126.2: it names ten,
 * and only what the samplers leave, so `top_k: 1` is for finishing a word, not for the question itself.
 * @param {string} host @param {{ prompt: string, options?: Record<string, any>, signal?: AbortSignal | undefined }} o
 */
const nextWords = (host, { prompt, options, signal }) => require('../nextWords.cjs').nextWords(async (p, n, top) => {
  const r = (await request(host, '/api/v1/generate', { prompt: p, max_context_length: options?.num_ctx, max_length: n, temperature: 1, top_p: 1, min_p: 0, rep_pen: 1, ...(top ? { top_k: 0, logprobs: true, top_logprobs: 20 } : { top_k: 1 }) }, { signal, timeout: 600000 }))?.results?.[0];
  return { text: String(r?.text || ''), top: r?.logprobs?.content?.[0]?.top_logprobs };
}, prompt, 'KoboldCpp');

const capabilities = Object.freeze({ jsonSchema: true, sessions: false, fileTools: false, rawCompletion: true, minP: true, dry: true, xtc: true, phraseBan: true, logitBias: true, local: true });

module.exports = { id: 'koboldcpp', capabilities, request, version, model, generate, nextWords, genparams, atLeast, PROSE, ADAPTIVE };
