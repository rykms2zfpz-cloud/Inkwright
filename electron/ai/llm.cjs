// One way to ask the model, whichever backend the user picked (Claude sign-in or local Ollama).
// Every call declares what it is for (`guard.purpose`) and, where it can, which files it includes
// (`guard.sceneIds`), so the content firewall (guard.cjs) can stop explicit text from reaching Claude or a
// non-local model. A call without a purpose is refused: new call sites can't skip the firewall by accident.
const claude = require('./providers/claude.cjs');
const ollama = require('./providers/ollama.cjs');
const replay = require('./providers/replay.cjs');
const guard = require('./guard.cjs');
const residency = require('./residency.cjs');
const { fitWindow } = require('./fitWindow.cjs');
const settings = require('../core/settings.cjs');
const edition = require('../edition.cjs');
const { itemReader } = require('./jsonItems.cjs');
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
 *        onItem?: with a schema whose answer is a list: each object of it as soon as it is complete, not checked yet; may come twice (ADR 177),
 *        session?: {id, resume} (Claude only), cwd?, readTools?,
 *        via?: 'claude'|'local' (this call goes there whatever the backend setting; the director choice, ADR 037),
 *        model?: the Ollama model for a local call (default: the writer model),
 *        think?: false stops a thinking model from spending the answer's tokens on thoughts first,
 *        onLimit?: waits at Claude's usage limit; when it resolves, the call is made again (ADR 065)}
 * Returns {value, session, cut?}: value is text, or the parsed object when a schema is given; cut: tokens left out because the model's window is too small (ADR 129).
 * @typedef {{ guard: { purpose: string, sceneIds?: string[] }, system?: string | undefined, prompt: string, history?: { role: string, content: string }[] | undefined,
 *   schema?: any, kind?: string | undefined, temperature?: number | undefined, maxTokens?: number | undefined, onToken?: ((t: string) => void) | undefined, onItem?: ((item: any) => void) | undefined, onStage?: ((m: string) => void) | undefined,
 *   signal?: AbortSignal | undefined, session?: { id?: string | undefined, resume?: boolean | undefined }, cwd?: string | undefined, readTools?: boolean | undefined, via?: 'claude' | 'local' | undefined, model?: string | undefined, think?: boolean | undefined,
 *   onLimit?: ((e: any) => Promise<unknown>) | undefined }} CompleteOpts
 * @param {CompleteOpts} opts @returns {Promise<{ value: any, session?: any, cut?: number }>}
 */
async function complete(opts) {
  if (!opts.guard?.purpose) throw appError('CLAUDE_BLOCKED', 'Internal error: an AI call without a declared purpose was stopped (claudeGuard).');
  if (replay.active()) return replay.once(opts);   // the tour's sample novel: recorded answers only
  const via = opts.via === 'claude' || opts.via === 'local' ? opts.via : backend() === 'claude' ? 'claude' : 'local';
  while (via === 'claude') {
    try { return await claude.once(opts); }
    catch (e) { if (!opts.onLimit || /** @type {any} */ (e).code !== 'CLAUDE_LIMIT') throw e; await opts.onLimit(e); }
  }
  if (edition.claudeOnly()) throw appError('NOT_IN_EDITION', 'This app only works with Claude. Models on your own computer are part of the full Inkwright on Windows.');
  const s = settings.get();
  const model = opts.model || s.ollamaModel;
  if (!model) throw new Error('Pick an Ollama model in Settings first.');
  const fw = guard.current();
  const text = [opts.system || '', opts.prompt || '', ...(opts.history || []).map(h => h.content || '')].join('\n\n');
  if (fw.active && ((opts.guard.sceneIds || []).some(p => fw.paths.has(p)) || fw.match(text) != null)) await assertPrivate(s.ollamaHost, model);
  await residency.ensureOnly(s.ollamaHost, model, { onStage: opts.onStage, signal: opts.signal });
  const messages = [{ role: 'system', content: opts.system || '' }, ...(opts.history || []), { role: 'user', content: opts.prompt }];
  const window = Number(s.numCtx) || 16384;
  /** @type {Record<string, number>} */
  const options = {
    num_ctx: window,
    temperature: opts.temperature ?? Number(s.temperature),
    min_p: Number(s.minP), top_p: 1, top_k: 0,
    repeat_penalty: Number(s.repeatPenalty), repeat_last_n: 512,
    ...(opts.maxTokens ? { num_predict: opts.maxTokens } : {}),
  };
  /** @type {unknown} */
  let last;
  for (let attempt = 0; attempt < (opts.schema ? 2 : 1); attempt++) {
    const fit = fitWindow(messages, window, options.num_predict);
    if (fit.cut) opts.onStage?.(`About ${Math.round(fit.cut * 0.75).toLocaleString('en')} words were too long for ${model} and were left out. A larger Context size in Settings › AI helps.`);
    let end = '';
    const items = opts.schema && opts.onItem ? itemReader(opts.onItem) : null;
    const out = await ollama.chat(s.ollamaHost, { model, messages: fit.messages, options, format: opts.schema, ...(items ? { onToken: items.push } : opts.onToken ? { onToken: opts.onToken } : {}), ...(opts.think === undefined ? {} : { think: opts.think }),
      onEnd: e => { end = e.doneReason || ''; }, signal: opts.signal });
    const extra = fit.cut ? { cut: fit.cut } : {};
    if (!opts.schema) return { value: out, ...extra };
    try { return { value: parseJSON(out), ...extra }; } catch (e) { last = e; }
    // unfinished because it ran out of room: the same call would end the same way
    if (end === 'length' && options.num_predict) options.num_predict = Math.min(options.num_predict * 2, Math.floor(window / 2));
  }
  throw last;
}

/** The Claude edition doesn’t look for Ollama. */
const NO_LOCAL = { running: false, version: null, models: [], loaded: [] };
async function status() {
  const s = settings.get();
  const [c, o] = await Promise.all([claude.status(), edition.claudeOnly() ? NO_LOCAL : residency.discover(s.ollamaHost)]);
  return {
    backend: backend(), capabilities: provider().capabilities, claude: c,
    ollama: { running: o.running, version: o.version, models: residency.writers(o.models), details: o.models, loaded: o.loaded, model: s.ollamaModel },
  };
}

module.exports = { complete, status, parseJSON, backend, provider, assertPrivate };
