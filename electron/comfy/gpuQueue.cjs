// One global GPU job queue shared by Ollama and ComfyUI (HANDOFF Part 0.3 "Model residency" and Part 5.5): the 12 GB
// card holds one heavy job at a time. Before ComfyUI work every Ollama model is unloaded (keep_alive 0); after it,
// ComfyUI's /free unloads its models, even when the job failed, so the writer can load again.

/**
 * @param {{ unloadOllama: () => Promise<string[]>, comfyBase: () => string, free?: (base: string) => Promise<void>, onStage?: (m: string) => void }} deps
 */
function createQueue({ unloadOllama, comfyBase, free = require('./client.cjs').free, onStage }) {
  /** @type {Promise<unknown>} */
  let tail = Promise.resolve();
  let waiting = 0;
  /**
   * Runs `fn` when the card is free. @template T
   * @param {'comfy' | 'ollama'} kind @param {() => Promise<T>} fn @returns {Promise<T>}
   */
  function run(kind, fn) {
    waiting++;
    const job = tail.then(async () => {
      waiting--;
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
    });
  }
  return shared;
}

module.exports = { createQueue, queue };
