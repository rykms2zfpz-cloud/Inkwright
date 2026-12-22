// One way to ask the model, whichever backend the user picked (Claude sign-in or local Ollama).
// Every call declares what it is for (`guard.purpose`) and, where it can, which files it includes
// (`guard.sceneIds`), so the content firewall (guard.cjs) can stop explicit text from reaching Claude or a
// non-local model. A call without a purpose is refused: new call sites can't skip the firewall by accident.
const claude = require('./providers/claude.cjs');
const ollama = require('./providers/ollama.cjs');
const replay = require('./providers/replay.cjs');
const guard = require('./guard.cjs');
const residency = require('./residency.cjs');
const settings = require('../core/settings.cjs');
const { appError } = require('../storage/atomic.cjs');

/** @param {unknown} text @returns {any} */
function parseJSON(text) {
  let t = String(text || '').trim();
  if (t.startsWith('```')) t = t.replace(/^```\w*\n?/, '').replace(/```\s*$/, '');
  try { return JSON.parse(t); } catch { /* try harder */ }
  for (const [a, b] of /** @type {[string, string][]} */ ([['{', '}'], ['[', ']']])) {
    const i = t.indexOf(a), j = t.lastIndexOf(b);
    if (i >= 0 && j > i) {
      const s = t.slice(i, j + 1);
      try { return JSON.parse(s); } catch { /* raw newlines in strings */ }
      try { return JSON.parse(s.replace(/\n/g, '\\n')); } catch { /* no */ }
    }
  }
  throw new Error('The model did not return valid JSON.');
}

function backend() { return settings.get().backend === 'ollama' ? 'ollama' : 'claude'; }
function provider() { return backend() === 'claude' ? claude : ollama; }

/**
 * Explicit content may only go to a model on this PC: Ollama on 127.0.0.1 with the weights installed locally.
 * @param {string} host @param {string} model
 */
async function assertPrivate(host, model) {
  if (!ollama.isLocalHost(host)) {
    throw appError('MATURE_REMOTE', `This step includes a chapter marked as explicit, and Ollama is set to ${host}, which is not this PC. Explicit chapters are only sent to Ollama on this PC (http://127.0.0.1:11434).`);
  }
  if (!ollama.isLocalModel(await ollama.tags(host), model)) {
    throw appError('MATURE_REMOTE', `This step includes a chapter marked as explicit, and “${model}” isn't a model downloaded to this PC (it may be a cloud model). Pick a downloaded model in Settings › AI.`);
  }
}

/**
 * opts: {guard: {purpose, sceneIds?}, system, prompt, history?: [{role, content}] (Ollama only), schema?,
 *        kind: 'plan'|'write'|'chat', temperature?, maxTokens?, onToken?, onStage?, signal?,
 *        session?: {id, resume} (Claude only), cwd?, readTools?,
 *        via?: 'claude'|'local' (this call goes there whatever the backend setting; the director choice, ADR 037),
 *        model?: the Ollama model for a local call (default: the writer model),
 *        onLimit?: waits at Claude's usage limit; when it resolves, the call is made again (ADR 065)}
 * Returns {value, session}: value is text, or the parsed object when a schema is given.
 * @typedef {{ guard: { purpose: string, sceneIds?: string[] }, system?: string, prompt: string, history?: { role: string, content: string }[],
 *   schema?: any, kind?: string, temperature?: number, maxTokens?: number, onToken?: (t: string) => void, onStage?: (m: string) => void,
 *   signal?: AbortSignal, session?: { id?: string, resume?: boolean }, cwd?: string, readTools?: boolean, via?: 'claude' | 'local', model?: string,
 *   onLimit?: (e: any) => Promise<unknown> }} CompleteOpts
 * @param {CompleteOpts} opts @returns {Promise<{ value: any, session?: any }>}
 */
async function complete(opts) {
  if (!opts.guard?.purpose) throw appError('CLAUDE_BLOCKED', 'Internal error: an AI call without a declared purpose was stopped (claudeGuard).');
  if (replay.active()) return replay.once(opts);   // the tour's sample novel: recorded answers only
  const via = opts.via === 'claude' || opts.via === 'local' ? opts.via : backend() === 'claude' ? 'claude' : 'local';
  while (via === 'claude') {
    try { return await claude.once(opts); }
    catch (e) { if (!opts.onLimit || /** @type {any} */ (e).code !== 'CLAUDE_LIMIT') throw e; await opts.onLimit(e); }
  }
  const s = settings.get();
  const model = opts.model || s.ollamaModel;
  if (!model) throw new Error('Pick an Ollama model in Settings first.');
  const fw = guard.current();
  const text = [opts.system || '', opts.prompt || '', ...(opts.history || []).map(h => h.content || '')].join('\n\n');
  if (fw.active && ((opts.guard.sceneIds || []).some(p => fw.paths.has(p)) || fw.match(text) != null)) await assertPrivate(s.ollamaHost, model);
  await residency.ensureOnly(s.ollamaHost, model, opts.onStage ? { onStage: opts.onStage } : {});
  const messages = [{ role: 'system', content: opts.system || '' }, ...(opts.history || []), { role: 'user', content: opts.prompt }];
  const options = {
    num_ctx: Number(s.numCtx) || 16384,
    temperature: opts.temperature ?? Number(s.temperature),
    min_p: Number(s.minP), top_p: 1, top_k: 0,
    repeat_penalty: Number(s.repeatPenalty), repeat_last_n: 512,
    ...(opts.maxTokens ? { num_predict: opts.maxTokens } : {}),
  };
  /** @type {unknown} */
  let last;
  for (let attempt = 0; attempt < (opts.schema ? 2 : 1); attempt++) {
    const out = await ollama.chat(s.ollamaHost, { model, messages, options, format: opts.schema, ...(opts.onToken ? { onToken: opts.onToken } : {}), signal: opts.signal });
    if (!opts.schema) return { value: out };
    try { return { value: parseJSON(out) }; } catch (e) { last = e; }
  }
  throw last;
}

async function status() {
  const s = settings.get();
  const [c, o] = await Promise.all([claude.status(), residency.discover(s.ollamaHost)]);
  return {
    backend: backend(), capabilities: provider().capabilities, claude: c,
    ollama: { running: o.running, version: o.version, models: o.models.map(m => m.name), details: o.models, loaded: o.loaded, model: s.ollamaModel },
  };
}

module.exports = { complete, status, parseJSON, backend, provider, assertPrivate };
