// One way to ask the model, whichever backend the user picked (Claude sign-in or local Ollama).
const claude = require('./claude.cjs');
const ollama = require('./ollama.cjs');
const settings = require('../core/settings.cjs');

function parseJSON(text) {
  let t = String(text || '').trim();
  if (t.startsWith('```')) t = t.replace(/^```\w*\n?/, '').replace(/```\s*$/, '');
  try { return JSON.parse(t); } catch { /* try harder */ }
  for (const [a, b] of [['{', '}'], ['[', ']']]) {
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

/**
 * opts: {system, prompt, history?: [{role, content}] (Ollama only), schema?, kind: 'plan'|'write'|'chat',
 *        temperature?, maxTokens?, onToken?, signal?, session?: {id, resume} (Claude only), cwd?}
 * Returns {value, session}: value is text, or the parsed object when a schema is given.
 */
async function complete(opts) {
  if (backend() === 'claude') return claude.once(opts);
  const s = settings.get();
  if (!s.ollamaModel) throw new Error('Pick an Ollama model in Settings first.');
  const messages = [{ role: 'system', content: opts.system || '' }, ...(opts.history || []), { role: 'user', content: opts.prompt }];
  const options = {
    num_ctx: Number(s.numCtx) || 32768,
    temperature: opts.temperature ?? Number(s.temperature),
    min_p: Number(s.minP), top_p: 1, top_k: 0,
    repeat_penalty: Number(s.repeatPenalty), repeat_last_n: 512,
    ...(opts.maxTokens ? { num_predict: opts.maxTokens } : {}),
  };
  let last;
  for (let attempt = 0; attempt < (opts.schema ? 2 : 1); attempt++) {
    const text = await ollama.chat(s.ollamaHost, { model: s.ollamaModel, messages, options, format: opts.schema, onToken: opts.onToken, signal: opts.signal });
    if (!opts.schema) return { value: text };
    try { return { value: parseJSON(text) }; } catch (e) { last = e; }
  }
  throw last;
}

async function status() {
  const s = settings.get();
  const [c, ver, models] = await Promise.all([claude.status(), ollama.version(s.ollamaHost), ollama.models(s.ollamaHost)]);
  return { backend: backend(), claude: c, ollama: { running: !!ver, version: ver, models, model: s.ollamaModel } };
}

module.exports = { complete, status, parseJSON, backend };
