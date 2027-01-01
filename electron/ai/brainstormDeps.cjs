// The real AI calls for the brainstorm (electron/core/brainstorm.cjs): Claude through llm.complete (claudeGuard runs
// there; in the tour the replay provider answers), and the local helper model through Ollama directly, so both can be
// asked for the same question even when the author's main backend is Claude.
const llm = require('./llm.cjs');
const ollama = require('./providers/ollama.cjs');
const replay = require('./providers/replay.cjs');
const residency = require('./residency.cjs');
const guard = require('./guard.cjs');
const settings = require('../core/settings.cjs');
const { fitWindow } = require('./fitWindow.cjs');

/**
 * @param {{ signal?: AbortSignal | undefined, onStage?: ((m: string) => void) | undefined, chat?: typeof ollama.chat, ensure?: typeof residency.ensureOnly, complete?: typeof llm.complete }} [o]
 * @returns {{ claude: ((o: any) => Promise<any>) | null, local: ((o: any) => Promise<any>) | null, localModel: string, merger: (o: any) => Promise<any>, signal?: AbortSignal | undefined }}
 */
function deps({ signal, onStage, chat = ollama.chat, ensure = residency.ensureOnly, complete = llm.complete } = {}) {
  const s = settings.get();
  const tour = replay.active();
  const useClaude = tour || llm.backend() === 'claude';
  const model = s.helperModel || s.ollamaModel || '';
  const claude = useClaude ? async (/** @type {any} */ o) => (await complete({ guard: { purpose: o.purpose }, system: o.system, prompt: o.prompt, schema: o.schema, kind: 'plan', signal, onStage, temperature: o.temperature, ...(o.onItem ? { onItem: o.onItem } : {}) })).value : null;
  // never a real local call in the tour; otherwise only when a model is picked
  const local = !tour && model ? async (/** @type {any} */ o) => {
    const fw = guard.current();
    if (fw.active && fw.match(`${o.system}\n${o.prompt}`) != null) await llm.assertPrivate(s.ollamaHost, model);
    await ensure(s.ollamaHost, model, { onStage });
    // the window from Settings, like every other call (another size would load the model again); a merged entry is longer than a card
    const window = Number(s.numCtx) || 16384, answer = o.purpose === 'brainstorm.card' ? 900 : 2000;
    const out = await chat(s.ollamaHost, {
      model, signal, format: o.schema, think: false,
      messages: fitWindow([{ role: 'system', content: o.system || '' }, { role: 'user', content: o.prompt }], window, answer).messages,
      options: { num_ctx: window, temperature: o.temperature ?? 0.7, min_p: o.minP ?? 0.05, top_p: 1, top_k: 0, num_predict: answer, ...(o.seed == null ? {} : { seed: o.seed }) },
    });
    return llm.parseJSON(out);
  } : null;
  const merger = claude || local || (async () => { throw new Error('No AI is set up. Sign in to Claude or pick a model in Settings › AI.'); });
  return { claude, local, localModel: model, merger, signal };
}

module.exports = { deps };
