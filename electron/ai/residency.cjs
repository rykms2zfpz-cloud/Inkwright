// One local model in memory at a time (HANDOFF Part 4 #4). On a 12 GB card the writer (~9 GB) and the helper
// (~8 GB) can't both be loaded; if Ollama tried, it would spill to system RAM and run several times slower.
// Before a call, every other loaded model is unloaded (keep_alive 0) and the wanted one is loaded; the swap time
// is reported so the author can see why a step paused.
const ollama = require('./providers/ollama.cjs');

/**
 * Stop (`signal`) ends the loading. An unload is always finished: it takes a moment, and half of one would leave the card full.
 * @param {string} host @param {string} model
 * @param {{ onStage?: ((msg: string) => void) | undefined, keepAlive?: string, signal?: AbortSignal | undefined }} [o]
 * @returns {Promise<{ unloaded: string[], loadedMs: number, gpu: number | null }>}
 */
async function ensureOnly(host, model, { onStage, keepAlive = '30m', signal } = {}) {
  const goOn = () => { if (signal?.aborted) throw Object.assign(new Error('Cancelled'), { cancelled: true }); };
  goOn();
  let loaded;
  try { loaded = await ollama.ps(host); } catch { return { unloaded: [], loadedMs: 0, gpu: null }; }   // older Ollama: let it manage
  goOn();
  const same = (/** @type {string} */ n) => n === model || n === `${model}:latest` || `${n}:latest` === model;
  const others = loaded.filter(m => !same(m.name));
  for (const m of others) {
    onStage?.(`Unloading ${m.name} to make room`);
    await ollama.unload(host, m.name);
    goOn();
  }
  let loadedMs = 0;
  if (!loaded.some(m => same(m.name))) {
    onStage?.(`Loading ${model}`);
    const t = Date.now();
    await ollama.load(host, model, keepAlive, signal);
    loadedMs = Date.now() - t;
  }
  let gpu = null;
  try { gpu = (await ollama.ps(host)).find(m => same(m.name))?.gpu ?? null; } catch { /* informational */ }
  return { unloaded: others.map(m => m.name), loadedMs, gpu };
}

/** Frees the GPU completely (before ComfyUI work, or when the author asks). @param {string} host */
async function unloadAll(host) {
  const loaded = await ollama.ps(host).catch(() => []);
  for (const m of loaded) await ollama.unload(host, m.name);
  return loaded.map(m => m.name);
}

/**
 * What is installed and loaded, for Settings: version, models with size/quant, the loaded model and how much of it
 * is on the GPU.
 * @param {string} host
 */
async function discover(host) {
  const version = await ollama.version(host);
  if (!version) return { host, running: false, version: null, models: [], loaded: [] };
  const [models, loaded] = await Promise.all([ollama.tags(host), ollama.ps(host).catch(() => [])]);
  return {
    host, running: true, version, loaded,
    models: models.map(m => ({ ...m, sizeGB: Math.round(m.size / 1e8) / 10, local: ollama.isLocalModel(models, m.name), writes: writes(m) })),
  };
}

/**
 * Models for searching (embeddings) turn text into numbers and can't write a word. Ollama's list doesn't say so, so the name and the family tell.
 * @param {{ name: string, family?: string }} m
 */
const writes = m => !/embed|minilm|(^|\/)(bge|gte|e5)-/i.test(m.name) && !/bert/i.test(m.family || '');
/** The models a page may offer for writing and thinking. @param {{ name: string, writes: boolean }[]} models */
const writers = models => models.filter(m => m.writes).map(m => m.name);

/**
 * Phase switching for one job (HANDOFF Part 4 P0 item 4): each role (writer, helper) has its model; switching
 * unloads the other model and pre-warms this one. Returns `swapped` and the time it took, so the author sees why
 * a step paused. An empty helper model means the writer model does both jobs: no swaps.
 * The 'director' role (ADR 037) loads the director model when the scene cards are planned on this PC; with Claude
 * directing (no director model) it changes nothing.
 * @param {string} host @param {{ writer: string, helper?: string, director?: string }} models
 * @param {{ ensure?: typeof ensureOnly | undefined, onStage?: ((msg: string) => void) | undefined, signal?: AbortSignal | undefined, onSwap?: ((s: { role: string, model: string, ms: number, unloaded: string[] }) => void) | undefined }} [o]
 */
function phases(host, models, { ensure = ensureOnly, onStage, onSwap, signal } = {}) {
  return async (/** @type {'writer' | 'helper' | 'director'} */ role) => {
    if (role === 'director' && !models.director) return { swapped: false, ms: 0, role, model: 'Claude', gpu: null };
    const model = (role === 'director' && models.director) || (role === 'helper' && models.helper) || models.writer;
    const t = Date.now();
    const r = await ensure(host, model, { ...(onStage ? { onStage } : {}), signal });
    const ms = Date.now() - t;
    const swapped = r.unloaded.length > 0 || r.loadedMs > 0;
    if (swapped) {
      onSwap?.({ role, model, ms, unloaded: r.unloaded });
      onStage?.(`Switched to the ${role} model (${model}) in ${(ms / 1000).toFixed(1)} s`);
    }
    return { swapped, ms, role, model, gpu: r.gpu };
  };
}

module.exports = { ensureOnly, unloadAll, discover, writers, phases };
