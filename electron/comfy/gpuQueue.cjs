// One global GPU job queue shared by Ollama and ComfyUI (HANDOFF Part 0.3 "Model residency" and Part 5.5): the 12 GB
// card holds one heavy job at a time. Before ComfyUI work every Ollama model is unloaded (keep_alive 0); after it,
// ComfyUI's /free unloads its models, even when the job failed, so the writer can load again. Voice training (ADR 060,
// C5) needs the whole card: Ollama's models are unloaded, ComfyUI frees its memory and KoboldCpp is stopped first.
// Opening Inkwright Studio (ADR 050) frees the card the same way: the spike measured Studio and the writer together at
// 11.7 of 12 GB, with the writer at half speed.

/**
 * @param {{ unloadOllama: () => Promise<string[]>, comfyBase: () => string, free?: (base: string) => Promise<void>, stopKobold?: () => Promise<unknown>, onStage?: (m: string) => void }} deps
 */
function createQueue({ unloadOllama, comfyBase, free = require('./client.cjs').free, stopKobold, onStage }) {
  /** @type {Promise<unknown>} */
  let tail = Promise.resolve();
  let waiting = 0;
  /**
   * Runs `fn` when the card is free. @template T
   * @param {'comfy' | 'ollama' | 'train' | 'studio'} kind @param {() => Promise<T>} fn @returns {Promise<T>}
   */
  function run(kind, fn) {
    waiting++;
    const job = tail.then(async () => {
      waiting--;
      if (kind === 'train' || kind === 'studio') {
        const gone = await unloadOllama().catch(() => []);
        try { await free(comfyBase()); } catch { /* ComfyUI not running */ }
        await stopKobold?.().catch(() => undefined);
        onStage?.(`Freed the graphics card for ${kind === 'train' ? 'voice training' : 'Inkwright Studio'}${gone.length ? ` (unloaded ${gone.join(', ')})` : ''}`);
        return fn();
      }
      if (kind !== 'comfy') return fn();
      const gone = await unloadOllama().catch(() => []);
      if (gone.length) onStage?.(`Freed the graphics card for ComfyUI (unloaded ${gone.join(', ')})`);
      try { return await fn(); } finally {
        try { await free(comfyBase()); } catch { /* ComfyUI already stopped: its memory is free anyway */ }
      }
    });
    tail = job.catch(() => undefined);   // a failed job must not block the queue
    return job;
  }
  return { run, get waiting() { return waiting; } };
}

/** @type {ReturnType<typeof createQueue> | null} */
let shared = null;
/** The app's queue, built from the settings on first use. */
function queue() {
  if (!shared) {
    const settings = require('../core/settings.cjs');
    shared = createQueue({
      unloadOllama: () => require('../ai/residency.cjs').unloadAll(settings.get().ollamaHost),
      comfyBase: () => settings.get().comfyHost || require('./client.cjs').DEFAULT,
      stopKobold: () => require('../ai/koboldRun.cjs').shared().stop(settings.get().koboldHost),
    });
  }
  return shared;
}

module.exports = { createQueue, queue };
