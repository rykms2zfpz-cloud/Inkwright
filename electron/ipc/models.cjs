// Models: what this PC can run, Ollama, KoboldCpp, Claude and the blind comparisons.
// Moved out of main.cjs as it was; `ctx` is what main.cjs shares with it (the open novel, the jobs and so on).
/** @typedef {InstanceType<typeof import('../core/jobs.cjs').Job>} Job */
const { app } = require('electron');
const fs = require('fs');
const settings = require('../core/settings.cjs');
const hardware = require('../core/hardware.cjs');
const recommender = require('../core/recommender.cjs');
const claude = require('../ai/providers/claude.cjs');
const ollama = require('../ai/providers/ollama.cjs');
const llm = require('../ai/llm.cjs');

/** @param {any} ctx */
module.exports = ctx => {
  const { RESOURCES, jobs, koboldExe } = ctx;

  return {
    // app & AI
    'app.version': () => app.getVersion(),
    'hardware.detect': async () => { const hw = await hardware.detect(); return { ...hw, advice: hardware.adviceFor(hw) }; },
    'ai.status': () => llm.status(),
    'claude.login': () => { claude.login(); return true; },
    'ollama.start': () => ollama.ensureRunning(),
    'kobold.status': async () => {
      const k = require('../ai/providers/koboldcpp.cjs'); const kr = require('../ai/koboldRun.cjs');
      const s = settings.get(); const host = s.koboldHost;
      const st = await kr.shared().state(host);
      const exe = koboldExe(s);
      // the models next to the author's own koboldcpp.exe first, then the ones Ollama has
      return { host, version: st.version, state: st.state, model: st.version ? await k.model(host) : null, exe, installed: fs.existsSync(exe), models: [...kr.ggufNear(exe), ...kr.ollamaModels()] };
    },
    'kobold.release': () => require('../ai/koboldRun.cjs').latest(),
    'kobold.install': (/** @type {'cuda' | 'vulkan'} */ variant) => jobs.start('download', async (/** @type {Job} */ job) => {
      const kr = require('../ai/koboldRun.cjs');
      job.setStage('Finding the newest KoboldCpp on GitHub');
      const r = await kr.install(app.getPath('userData'), { variant: variant === 'vulkan' ? 'vulkan' : 'cuda', signal: job.signal,
        onProgress: (d, t) => { job.progress = t ? d / t : 0; job.stage = `Downloading KoboldCpp: ${(d / 1e6).toFixed(0)} of ${(t / 1e6).toFixed(0)} MB`; job.changed(); } });
      settings.set({ koboldExe: r.exe, koboldGpu: variant === 'vulkan' ? 'vulkan' : 'cuda' });
      job.result = r;
      job.setStage(`KoboldCpp ${r.version} is installed.`);
    }).snapshot(),
    'kobold.start': () => jobs.start('kobold', async (/** @type {Job} */ job) => {
      const s = settings.get(); const kr = require('../ai/koboldRun.cjs');
      if (s.ollamaHost) { const gone = await require('../ai/residency.cjs').unloadAll(s.ollamaHost).catch(() => []); if (gone.length) job.say(`Unloaded ${gone.join(', ')} from Ollama to make room`); }
      const r = await kr.shared().ensure({ exe: koboldExe(s), model: s.koboldModel, host: s.koboldHost, contextsize: Number(s.koboldContext) || 16384, gpu: s.koboldGpu || 'cuda', onStage: m => job.setStage(m), signal: job.signal });
      job.result = r;
      job.setStage(r.external ? 'A KoboldCpp you started yourself is already running.' : `KoboldCpp is running (loaded in ${(r.ms / 1000).toFixed(0)} s).`);
    }).snapshot(),
    'kobold.stop': () => require('../ai/koboldRun.cjs').shared().stop(settings.get().koboldHost),
    // Frees the graphics card: unloads every model Ollama has in memory (keep_alive 0).
    'ollama.unloadAll': () => require('../ai/residency.cjs').unloadAll(settings.get().ollamaHost),
    'models.recommend': async () => {
      const hw = await hardware.detect();
      const catalog = recommender.load(RESOURCES, app.getPath('userData'));
      return { ...recommender.recommend(hw, catalog, { monetize: settings.get().monetize !== false }), catalogDate: catalog.updated };
    },
    'models.updateCatalog': async () => {
      const get = async (/** @type {string} */ url) => { const r = await fetch(url, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(`The model list could not be downloaded (${r.status}).`); return r.json(); };
      const c = await recommender.update(app.getPath('userData'), get, RESOURCES);
      return { updated: c.updated, count: c.models.length };
    },
    /** The settings that make a catalog model the writer (with its sampler preset) or the helper; the window saves them. */
    'models.patch': (/** @type {string} */ id, /** @type {'writer'|'helper'} */ role) => {
      const m = recommender.load(RESOURCES, app.getPath('userData')).models.find((/** @type {any} */ x) => x.id === id);
      if (!m) throw new Error('That model is not in the list.');
      return recommender.patchFor(m, role);
    },
    // Voice bake-off (M6, ADR 012): same card and seeds on 2–4 installed models, blind A/B pairs, local Elo.
    'bakeoff.cards': () => require('../core/bakeoff.cjs').cards(RESOURCES).cards.map((/** @type {any} */ c) => ({ id: c.id, card: c.card, mood: c.mood })),
    'bakeoff.current': () => { const bo = require('../core/bakeoff.cjs'); const r = bo.latest(app.getPath('userData')); return r ? { ...bo.blind(r), standings: r.done ? bo.standings(app.getPath('userData'), r) : null } : null; },
    'bakeoff.start': (/** @type {{ cardId?: string, card?: string, models: string[], samples?: number }} */ o) => jobs.start('bakeoff', async (/** @type {Job} */ job) => {
      const bo = require('../core/bakeoff.cjs');
      const host = settings.get().ollamaHost;
      const r = await bo.run(app.getPath('userData'), o, {
        resources: RESOURCES, signal: job.signal, onStage: m => job.setStage(m),
        ensure: m => require('../ai/residency.cjs').ensureOnly(host, m, { onStage: x => job.setStage(x), signal: job.signal }),
        generate: async g => (await ollama.generate(host, { model: g.model, prompt: g.prompt, options: g.options, signal: g.signal, onToken: t => job.token(t) })).text,
      });
      job.result = bo.blind(r);
      job.setStage(`Bake-off ready: ${r.pairs.length} pairs to read.`);
    }).snapshot(),
    'bakeoff.vote': (/** @type {string} */ id, /** @type {number} */ i, /** @type {'a'|'b'|'tie'} */ pick) => {
      const bo = require('../core/bakeoff.cjs');
      const r = bo.vote(app.getPath('userData'), id, i, pick);
      return { ...bo.blind(r), standings: r.done ? bo.standings(app.getPath('userData'), r) : null };
    },
    // Blind comparisons of settings (ADR 068): the same scene with a setting on and off, read without knowing which.
    'compare.current': () => require('../core/compare.cjs').current(app.getPath('userData')),
    'compare.start': (/** @type {{ topic: string, pairs?: number, claude?: boolean }} */ o) => jobs.start('compare', async (/** @type {Job} */ job) => {
      const c = require('../core/compare.cjs'), dir = app.getPath('userData');
      if (c.current(dir).open) throw new Error('Read the open comparison first, or throw it away.');
      const deps = await require('../ai/compareDeps.cjs').make(o.topic, { settings: settings.get(), userData: dir, resources: RESOURCES, claude: !!o.claude, signal: job.signal, onStage: m => job.setStage(m) });   // the text is never streamed: its order would tell which side is which
      const r = await c.run(dir, o, { ...deps, resources: RESOURCES, signal: job.signal, onStage: m => job.setStage(m) });
      job.setStage(`Ready: ${r.pairs.length} pairs to read.`);
    }).snapshot(),
    'compare.vote': (/** @type {string} */ id, /** @type {number} */ i, /** @type {'a'|'b'|'tie'} */ pick) => { const c = require('../core/compare.cjs'), dir = app.getPath('userData'); c.vote(dir, id, i, pick); return c.current(dir); },
    'compare.drop': (/** @type {string} */ id) => { const c = require('../core/compare.cjs'), dir = app.getPath('userData'); c.drop(dir, id); return c.current(dir); },
    'bakeoff.patch': (/** @type {string} */ model) => require('../core/bakeoff.cjs').winnerPatch(model, recommender.load(RESOURCES, app.getPath('userData'))),
    /** Downloads a model; afterwards it becomes the writer, or the settings in `patch` apply (a helper, a sampler preset). */
    'ollama.pull': /** @param {string} model @param {Record<string, any>} [patch] */ (model, patch) => jobs.start('download', async (/** @type {Job} */ job) => {
      job.setStage(`Downloading ${model}`);
      await ollama.pull(settings.get().ollamaHost, model, { signal: job.signal, onProgress: ({ status: st, completed: done, total }) => { job.progress = total ? done / total : 0; job.stage = `${st}${total ? ` ${Math.round((done / total) * 100)}%` : ''}`; job.changed(); } });
      settings.set(patch && typeof patch === 'object' ? patch : { ollamaModel: model });
    }).snapshot(),
  };
};
