// Voices: Voice Lab, the author's voice, and voices trained on this PC.
// Moved out of main.cjs as it was; `ctx` is what main.cjs shares with it (the open novel, the jobs and so on).
/** @typedef {InstanceType<typeof import('../core/jobs.cjs').Job>} Job */
const { app, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const settings = require('../core/settings.cjs');
const llm = require('../ai/llm.cjs');
const planner = require('../core/planner.cjs');
const voice = require('../core/voice.cjs');

/** @param {any} ctx */
module.exports = ctx => {
  const { jobs, koboldExe, need, stream } = ctx;

  /** Voice Lab C2 (ADR 060): split a book into scenes and label them with the local helper; book text stays local. @param {string} sha */
  function voiceLabClassifyJob(sha) {
    return jobs.start('voice-lab', async (/** @type {Job} */ job) => {
      const userData = app.getPath('userData');
      const scenes = require('../voice/scenes.cjs');
      const book = require('../voice/books.cjs').get(userData, sha);
      const s = settings.get();
      const model = s.helperModel || s.ollamaModel;
      if (!model) throw new Error('Pick a helper model in Settings › AI first: the Voice Lab labels scenes with a model on this PC.');
      const parts = scenes.segment(book);
      job.setStage(`Labelling ${parts.length} scenes of “${book.title}” with ${model}…`);
      const labelled = await scenes.classify(parts, {
        signal: job.signal,
        onProgress: (d, t) => job.setStage(`Labelling scenes of “${book.title}”: ${d} of ${t}…`),
        helper: async q => (await llm.complete({ guard: { purpose: 'voice-lab' }, via: 'local', model, system: q.system, prompt: q.prompt, schema: q.schema, temperature: 0.1, maxTokens: 200, signal: job.signal })).value,
      });
      const r = scenes.save(userData, sha, { model, scenes: labelled });
      const failed = labelled.filter(x => x.error).length;
      if (failed) job.say(`${failed} of ${labelled.length} scenes could not be labelled and are marked “unlabelled”.`, 'warn');
      job.result = { sha256: sha, scenes: labelled.length, tally: r.tally, excluded: labelled.filter(x => x.excluded).length };
    });
  }
  /** Voice Lab C4: samples → training pairs (local helper writes each scene's card) → JSONL. @param {string[]} shas @param {boolean} standIns */
  function voiceLabDatasetJob(shas, standIns) {
    return jobs.start('voice-lab', async (/** @type {Job} */ job) => {
      const userData = app.getPath('userData');
      const pairs = require('../voice/pairs.cjs');
      const scenes = require('../voice/scenes.cjs');
      const store = require('../voice/books.cjs');
      const s = settings.get();
      const model = s.helperModel || s.ollamaModel;
      if (!model) throw new Error('Pick a helper model in Settings › AI first: the Voice Lab works with a model on this PC.');
      const books = shas.map(sha => {
        const b = store.get(userData, sha);
        const l = scenes.load(userData, sha);
        if (!l) throw new Error(`Label the scenes of “${b.title}” first.`);
        return { sha256: sha, title: b.title, author: b.author, chapters: b.chapters.length, scenes: l.scenes };
      });
      if (!books.length) throw new Error('Pick at least one book.');
      const picked = pairs.pickSamples(books);
      if (!picked.kinds.length) throw new Error('No kind of scene has the 3 scenes it needs. Add more books by the author, or label their scenes again.');
      const names = new Map(scenes.sceneTypes().map(t => [t.id, t.name]));
      const r = await pairs.buildPairs(picked, {
        standIns, signal: job.signal, typeName: id => names.get(id) || id,
        onProgress: (d, t) => job.setStage(`Writing scene plans for the training data: ${d} of ${t}…`),
        helper: async q => (await llm.complete({ guard: { purpose: 'voice-lab' }, via: 'local', model, system: q.system, prompt: q.prompt, schema: q.schema, temperature: 0.2, maxTokens: 400, signal: job.signal })).value,
      });
      if (!r.pairs.length) throw new Error('No training pairs could be made (the helper model could not plan any scene).');
      job.result = pairs.exportDataset(userData, { books: books.map(b => ({ sha256: b.sha256, title: b.title, author: store.get(userData, b.sha256).author })), pairs: r.pairs, skipped: r.skipped, tooFew: picked.tooFew, standIns, helperModel: model });
      if (r.skipped.length) job.say(`${r.skipped.length} scenes were left out (too long or the helper could not plan them).`, 'warn');
    });
  }
  /** Voice Lab C5: one training run in the GPU queue's "voice training" phase. @param {string} id */
  function voiceTrainJob(id) {
    return jobs.start('voice-training', async (/** @type {Job} */ job) => {
      const userData = app.getPath('userData');
      const train = require('../voice/train.cjs');
      const s = settings.get();
      const py = path.join(s.voiceLabRoot, 'venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
      job.setStage('Waiting for the graphics card…');
      const queue = require('../comfy/gpuQueue.cjs').queue();
      const r = await queue.run('train', () => train.run(userData, id, {
        python: py, script: train.scriptPath(app), spawn: require('child_process').spawn, signal: job.signal,
        onUpdate: run => {
          job.progress = run.total ? run.step / run.total : 0;
          const loss = run.loss.at(-1)?.[1];
          job.setStage(run.status === 'running' ? (run.total ? `Training the voice: step ${run.step} of ${run.total}${loss != null ? ` (loss ${loss})` : ''}` : 'Loading the model for training…') : `Training ${run.status}`);
        },
      }));
      job.result = r;
      if (r.status === 'failed') throw new Error(r.error);
      if (r.status === 'paused') job.say('Training paused. Resume it any time; it continues from the last checkpoint.');
      if (r.status === 'done') job.say('Training finished. The voice is saved as an adapter; the next step tests it against the book.');
    });
  }
  /** Voice Lab C6: the writer writes the held-out scenes without (once per dataset) and with the voice; then scores. @param {string} id */
  function voiceEvalJob(id) {
    return jobs.start('voice-training', async (/** @type {Job} */ job) => {
      const userData = app.getPath('userData');
      const tr = require('../voice/train.cjs');
      const ev = require('../voice/evaluate.cjs');
      const run = tr.load(userData, id);
      if (!run?.adapter || run.status !== 'done') throw new Error('Train the voice to the end before testing it.');
      const s = settings.get();
      const py = path.join(s.voiceLabRoot, 'venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
      const script = path.join(path.dirname(tr.scriptPath(app)), 'evaluate.py');
      const runDir = path.join(tr.runsDir(userData), run.id);
      const rows = ev.evalRows(run.dataset.dir);
      if (!rows.length) throw new Error('This training data has no scenes kept aside for testing.');
      const meta = require('../voice/pairs.cjs').listDatasets(userData).find((/** @type {any} */ d) => d.id === run.dataset.id);
      const books = require('../voice/books.cjs');
      const bookTexts = (meta?.books || []).flatMap((/** @type {any} */ b) => books.get(userData, b.sha256).chapters.map((/** @type {any} */ c) => c.text));
      let baseline = ev.loadBaseline(run.dataset.dir);
      const gen = (/** @type {string} */ label, /** @type {string} */ adapter) => ev.generate({ python: py, script, spawn: require('child_process').spawn, signal: job.signal,
        dataset: run.dataset.dir, base: run.base.dir, ...(adapter ? { adapter } : {}), logFile: path.join(runDir, 'train.log'),
        onSample: (d, t) => { job.progress = t ? d / t : 0; job.setStage(`${label}: scene ${d} of ${t}…`); } });
      const queue = require('../comfy/gpuQueue.cjs').queue();
      job.setStage('Waiting for the graphics card…');
      const [b, v] = await queue.run('train', async () => [
        baseline ? null : await gen('The writer without the voice writes the test scenes', ''),
        await gen('The writer with the voice writes the test scenes', run.adapter),
      ]);
      for (const r of [b, v]) if (r && r.status !== 'done') throw new Error(r.status === 'stopped' ? 'Stopped.' : r.error);
      const model = s.helperModel || s.ollamaModel;
      const judge = model ? async (/** @type {any} */ q) => (await llm.complete({ guard: { purpose: 'voice-lab' }, via: 'local', model, system: q.system, prompt: q.prompt, schema: q.schema, temperature: 0, maxTokens: 20, signal: job.signal })).value : undefined;
      const references = ev.trainOriginals(run.dataset.dir);
      const names = new Map(require('../voice/scenes.cjs').sceneTypes().map(t => [t.id, t.name]));
      if (b) {
        job.setStage('Scoring the writer without the voice…');
        baseline = ev.saveBaseline(run.dataset.dir, await ev.score({ rows, samples: b.samples, bookTexts, references, judge, signal: job.signal, onJudge: (d, t) => job.setStage(`Blind judge, without the voice: ${d} of ${t}…`) }));
      }
      job.setStage('Scoring the voice…');
      const voice = await ev.score({ rows, samples: /** @type {any} */ (v).samples, bookTexts, references, judge, signal: job.signal, onJudge: (d, t) => job.setStage(`Blind judge, with the voice: ${d} of ${t}…`) });
      const verdict = ev.verdict(baseline, voice, require('../voice/stylo.cjs').profile(bookTexts.join('\n\n')), t => names.get(t) || t);
      const tried = tr.list(userData).filter((/** @type {any} */ r) => r.dataset.id === run.dataset.id && r.id !== run.id).map((/** @type {any} */ r) => r.settings);
      job.result = ev.saveEval(runDir, { voice, verdict, suggestions: verdict.success ? [] : ev.suggestNext(run.settings, tried) });
      job.say(verdict.summary);
    });
  }
  /** Voice Lab C7: converts an accepted run's adapter and saves it as a preset voice. @param {string} id @param {string} name */
  function voicePresetJob(id, name) {
    return jobs.start('voice-lab', async (/** @type {Job} */ job) => {
      const userData = app.getPath('userData');
      const tr = require('../voice/train.cjs');
      const ev = require('../voice/evaluate.cjs');
      const preset = require('../voice/preset.cjs');
      const run = tr.load(userData, id);
      if (!run?.adapter || run.status !== 'done') throw new Error('Train the voice to the end first.');
      const runDir = path.join(tr.runsDir(userData), run.id);
      if (ev.loadReview(runDir).accepted !== true) throw new Error('Accept the voice in the side-by-side review first.');
      const evaluation = ev.loadEval(runDir);
      const meta = require('../voice/pairs.cjs').listDatasets(userData).find((/** @type {any} */ d) => d.id === run.dataset.id);
      const books = (meta?.books || []).map((/** @type {any} */ b) => ({ title: b.title, author: b.author, sha256: b.sha256 }));
      const title = name.trim() || `${books[0]?.title || 'Voice'} — ${run.base.name}`;
      const slug = preset.freeSlug(userData, title);
      const s = settings.get();
      const py = path.join(s.voiceLabRoot, 'venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
      job.setStage('Converting the voice for Ollama and KoboldCpp…');
      const gguf = await preset.convert({ python: py, llamaCpp: path.join(s.voiceLabRoot, 'llama.cpp'), base: run.base.dir, adapter: run.adapter,
        out: path.join(preset.voicesDir(userData), slug, 'adapter.gguf'), spawn: require('child_process').spawn, logFile: path.join(runDir, 'train.log'), signal: job.signal });
      const ollama = require('../ai/providers/ollama.cjs');
      const installed = (await ollama.tags(s.ollamaHost)).map(m => m.name);
      const from = preset.ollamaBaseFor(run.base.name, installed, s.ollamaModel);
      /** @type {string | null} */
      let ollamaModel = null;
      const notes = [];
      // Ollama 0.40 refuses adapters: an Ollama voice is a merged model, made on request ("Make an Ollama version")
      if (!from) notes.push(`Ollama has no model for ${run.base.name}.`);
      else if (s.writerBackend !== 'koboldcpp') notes.push('For Ollama, use “Make an Ollama version” on the preset (it takes a while).');
      const { modelKey } = require('../voice/trainSetup.cjs');
      const koboldModel = s.koboldModel && modelKey(s.koboldModel) === modelKey(run.base.name) ? s.koboldModel : null;
      if (!koboldModel) notes.push(`KoboldCpp’s model is not ${run.base.name}, so the voice can’t be used with KoboldCpp yet.`);
      const summary = (/** @type {any} */ x) => x && { delta: x.delta, ppl: x.ppl, judge: x.judge, overlapFails: x.overlapFails };
      job.result = preset.save(userData, { slug, name: title, books, baseModel: run.base.name,
        adapter: { path: gguf.file, sha256: gguf.sha256, rank: run.settings.rank, epochs: run.settings.epochs }, ollamaModel, koboldModel,
        sceneTypes: Object.keys(evaluation?.voice?.byType || {}), metrics: { baseline: summary(ev.loadBaseline(run.dataset.dir)), final: summary(evaluation?.voice) }, runId: run.id });
      job.say(`Saved the preset voice “${title}”.${notes.length ? ` ${notes.join(' ')}` : ''}`, notes.length ? 'warn' : 'info');
    });
  }
  /** Ollama's program folder (it holds llama-quantize), or '' when not found. */
  function ollamaInstallDir() {
    const candidates = process.platform === 'win32' ? [path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Ollama'), path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Ollama')]
      : process.platform === 'darwin' ? ['/Applications/Ollama.app/Contents/Resources'] : ['/usr/local', '/usr'];
    return candidates.find(d => d && fs.existsSync(d)) || '';
  }
  /** The Ollama version of a preset voice (merged + compressed; ADR 060). @param {string} slug */
  function voiceOllamaJob(slug) {
    return jobs.start('voice-lab', async (/** @type {Job} */ job) => {
      const userData = app.getPath('userData');
      const preset = require('../voice/preset.cjs');
      const tr = require('../voice/train.cjs');
      const p = preset.list(userData).find(x => x.id === slug);
      if (!p) throw new Error('That preset voice is not in the Voice Lab on this PC.');
      const run = tr.load(userData, p.runId);
      if (!run?.adapter || !fs.existsSync(run.adapter)) throw new Error('The training run behind this voice is gone, so there is nothing to merge. Train it again.');
      if (!fs.existsSync(run.base.dir)) throw new Error(`The base weights are missing (${run.base.dir}).`);
      const s = settings.get();
      const ollama = require('../ai/providers/ollama.cjs');
      const installed = (await ollama.tags(s.ollamaHost)).map(m => m.name);
      const name = `inkwright-voice-${slug}`;
      const py = path.join(s.voiceLabRoot, 'venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
      const r = await require('../voice/ollamaVoice.cjs').make({
        python: py, mergeScript: path.join(path.dirname(tr.scriptPath(app)), 'merge.py'), llamaCpp: path.join(s.voiceLabRoot, 'llama.cpp'),
        quantizeExe: require('../voice/ollamaVoice.cjs').findQuantize({ voiceLabRoot: s.voiceLabRoot, ollamaDir: ollamaInstallDir() }),
        base: run.base.dir, adapter: run.adapter, work: path.join(preset.voicesDir(userData), slug, 'ollama-work'), logFile: path.join(tr.runsDir(userData), run.id, 'train.log'),
        host: s.ollamaHost, name, from: preset.ollamaBaseFor(p.baseModel, installed, s.ollamaModel), request: ollama.request, spawn: require('child_process').spawn,
        signal: job.signal, onStage: m => job.setStage(m), onProgress: x => { job.progress = x; job.changed(); },
      });
      job.result = preset.update(userData, slug, { ollamaModel: r.model, ollamaQuant: r.quant });
      job.say(`The voice “${p.name}” is now in Ollama as ${r.model} (${r.quant}, ${(r.bytes / 1e9).toFixed(1)} GB).`, 'info');
    });
  }

  return {
    // Reading aloud with Kokoro (ADR 147). `ready`: it can speak now or after starting.
    'voice.state': async () => {
      const v = require('../ai/speaker.cjs'), s = settings.get(), model = fs.existsSync(v.fileIn(app.getPath('userData'))), kobold = fs.existsSync(koboldExe(s));
      return { ready: (model && kobold) || await v.shared().running(s.voiceHost), model, kobold, mb: v.FILE.mb, voices: v.VOICES };
    },
    'voice.get': () => jobs.start('download', async (/** @type {Job} */ job) => {
      const v = require('../ai/speaker.cjs');
      job.setStage('Downloading the voice');
      await require('../comfy/download.cjs').downloadFile({ ...v.FILE, dest: v.fileIn(app.getPath('userData')) }, { signal: job.signal,
        onProgress: (d, t) => { job.progress = t ? d / t : 0; job.stage = `Downloading the voice: ${(d / 1e6).toFixed(0)} of ${(t / 1e6).toFixed(0)} MB`; job.changed(); } });
      job.setStage('The voice is ready.');
    }).snapshot(),
    'voice.say': (/** @type {string} */ text, /** @type {string} */ voice) => {
      const v = require('../ai/speaker.cjs'), s = settings.get();
      return v.shared().say(String(text).slice(0, 5000), { exe: koboldExe(s), model: v.fileIn(app.getPath('userData')), host: s.voiceHost, voice: String(voice) });
    },
    // Voice Lab (ADR 060, C1): books are picked in main's own dialog and stored in <userData>/voice-lab, never in a novel
    'voiceLab.books': () => require('../voice/books.cjs').list(app.getPath('userData')),
    'voiceLab.import': async () => {
      const r = await dialog.showOpenDialog(ctx.win, { title: 'Add EPUB books by one author', properties: ['openFile', 'multiSelections'], filters: [{ name: 'EPUB books', extensions: ['epub'] }] });
      if (r.canceled || !r.filePaths.length) return null;
      return require('../voice/books.cjs').importFiles(app.getPath('userData'), r.filePaths);
    },
    'voiceLab.remove': (/** @type {string} */ sha) => { require('../voice/scenes.cjs').remove(app.getPath('userData'), String(sha)); return require('../voice/books.cjs').remove(app.getPath('userData'), String(sha)); },
    'voiceLab.sceneTypes': () => require('../voice/scenes.cjs').sceneTypes(),
    'voiceLab.scenes': (/** @type {string} */ sha) => require('../voice/scenes.cjs').load(app.getPath('userData'), String(sha)),
    'voiceLab.classify': (/** @type {string} */ sha) => voiceLabClassifyJob(String(sha)).snapshot(),
    // C4: training data and the training-tools check (it only looks; nothing is installed)
    'voiceLab.dataset': (/** @type {string[]} */ shas, /** @type {{ standIns?: boolean }} */ o) => voiceLabDatasetJob((shas || []).map(String), !!o?.standIns).snapshot(),
    'voiceLab.datasets': () => require('../voice/pairs.cjs').listDatasets(app.getPath('userData')),
    'voiceLab.setupCheck': () => {
      const s = settings.get();
      const { execFile } = require('child_process');
      /** @type {(c: string, a: string[]) => Promise<{ code: number, stdout: string }>} */
      const exec = (c, a) => new Promise(res => execFile(c, a, { timeout: 180000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (e, out) => res({ code: e ? 1 : 0, stdout: String(out || '') })));
      return require('../voice/trainSetup.cjs').check({ root: s.voiceLabRoot, writerModel: s.writerBackend === 'koboldcpp' ? s.koboldModel : s.ollamaModel, exec });
    },
    'voiceLab.chooseRoot': async () => {
      const r = await dialog.showOpenDialog(ctx.win, { title: 'The Voice Lab training tools folder', properties: ['openDirectory'] });
      if (r.canceled || !r.filePaths[0]) return settings.get().voiceLabRoot;
      return settings.set({ voiceLabRoot: r.filePaths[0] }).voiceLabRoot;
    },
    // C5: training runs (a GPU-queue phase; pause saves a checkpoint, stop keeps the last one; both resume)
    'voiceLab.runs': () => require('../voice/train.cjs').list(app.getPath('userData')),
    'voiceLab.train': async (/** @type {string} */ datasetId, /** @type {any} */ o) => {
      const userData = app.getPath('userData');
      const s = settings.get();
      const exec = (/** @type {string} */ c, /** @type {string[]} */ a) => new Promise(res => require('child_process').execFile(c, a, { timeout: 180000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (e, out) => res({ code: e ? 1 : 0, stdout: String(out || '') })));
      const chk = await require('../voice/trainSetup.cjs').check({ root: s.voiceLabRoot, writerModel: s.writerBackend === 'koboldcpp' ? s.koboldModel : s.ollamaModel, exec });
      if (!chk.ready || !chk.base) throw new Error(`The training tools are not ready: ${chk.steps.filter(x => !x.ok).map(x => x.label).join(', ')}. Use “Check training tools” for details.`);
      const ds = require('../voice/pairs.cjs').listDatasets(userData).find((/** @type {any} */ d) => d.id === datasetId);
      if (!ds) throw new Error('That training data is no longer there.');
      const rank = [8, 16, 32, 64].includes(Number(o?.rank)) ? Number(o.rank) : 16;
      const epochs = Math.min(3, Math.max(1, Number(o?.epochs) || 2));
      const lr = Number(o?.lr) >= 2e-5 && Number(o?.lr) <= 5e-4 ? Number(o.lr) : 2e-4;
      const r = require('../voice/train.cjs').create(userData, { dataset: ds, base: chk.base, settings: { rank, epochs, lr } });
      return voiceTrainJob(r.id).snapshot();
    },
    'voiceLab.resume': (/** @type {string} */ id) => voiceTrainJob(String(id)).snapshot(),
    'voiceLab.pause': (/** @type {string} */ id) => { require('../voice/train.cjs').pause(app.getPath('userData'), String(id)); return true; },
    // C6: test a trained voice against the book (baseline once per dataset), side-by-side review, accept or reject
    'voiceLab.evaluate': (/** @type {string} */ id) => voiceEvalJob(String(id)).snapshot(),
    'voiceLab.evaluation': (/** @type {string} */ id) => {
      const userData = app.getPath('userData');
      const tr = require('../voice/train.cjs');
      const ev = require('../voice/evaluate.cjs');
      const run = tr.load(userData, String(id));
      if (!run) throw new Error('That training run is no longer there.');
      const dir = path.join(tr.runsDir(userData), run.id);
      const rows = fs.existsSync(path.join(run.dataset.dir, 'eval.jsonl')) ? ev.evalRows(run.dataset.dir) : [];
      return { run, rows, baseline: ev.loadBaseline(run.dataset.dir), evaluation: ev.loadEval(dir), review: ev.loadReview(dir) };
    },
    'voiceLab.review': (/** @type {string} */ id, /** @type {any} */ change) => {
      const tr = require('../voice/train.cjs');
      const run = tr.load(app.getPath('userData'), String(id));
      if (!run) throw new Error('That training run is no longer there.');
      const mark = change?.mark === 'good' || change?.mark === 'not-yet' ? change.mark : null;
      return require('../voice/evaluate.cjs').review(path.join(tr.runsDir(app.getPath('userData')), run.id), { ...(change?.id ? { id: String(change.id), mark } : {}), ...(change && 'accepted' in change ? { accepted: change.accepted === null ? null : !!change.accepted } : {}) });
    },
    // C8: the novel's preset voice (voice.json), with what the writer can load right now
    'novelVoice.get': () => {
      const n = need(); const s = settings.get(); const nv = require('../voice/novelVoice.cjs');
      const list = require('../voice/preset.cjs').list(app.getPath('userData'), s.writerBackend === 'koboldcpp' ? s.koboldModel : s.ollamaModel);
      const choice = nv.get(n);
      return { choice, presets: list.map(p => ({ id: p.id, name: p.name, baseModel: p.baseModel, books: p.books, ready: p.ready, matches: p.matches, ollamaModel: p.ollamaModel })), status: nv.resolve(choice, list, s) };
    },
    // Book export reminder (HANDOFF C.1): chapters drafted with a preset voice, and the books it was learned from
    'novelVoice.used': () => {
      const n = need(); const used = require('../voice/novelVoice.cjs').get(n).used;
      if (!used.length) return null;
      const all = require('../voice/preset.cjs').list(app.getPath('userData'));
      const names = [...new Set(used.map(u => u.name))];
      const books = [...new Set(used.flatMap(u => (all.find(p => p.id === u.preset)?.books || []).map((/** @type {any} */ b) => `${b.title}${b.author ? ` (${b.author})` : ''}`)))];
      return { names, books, chapters: [...new Set(used.map(u => u.chapter).filter(Boolean))] };
    },
    'novelVoice.set': (/** @type {{ preset: string | null, strength?: number }} */ c) => {
      const n = need(); const r = require('../voice/novelVoice.cjs').set(n, app.getPath('userData'), { preset: c?.preset || null, ...(c?.strength != null ? { strength: Number(c.strength) } : {}) });
      if (r.filled) planner.writeDocs(n, n.load('setup.json'));
      return r;
    },
    'voiceLab.ollamaVoice': (/** @type {string} */ slug) => voiceOllamaJob(String(slug)).snapshot(),
    // C7: an accepted voice becomes a preset (GGUF adapter, Ollama model, KoboldCpp --lora)
    'voiceLab.savePreset': (/** @type {string} */ id, /** @type {{ name?: string }} */ o) => voicePresetJob(String(id), String(o?.name || '')).snapshot(),
    'voiceLab.presets': () => { const s = settings.get(); return require('../voice/preset.cjs').list(app.getPath('userData'), s.writerBackend === 'koboldcpp' ? s.koboldModel : s.ollamaModel); },
    'voiceLab.removePreset': async (/** @type {string} */ slug) => {
      const preset = require('../voice/preset.cjs');
      const v = preset.remove(app.getPath('userData'), String(slug));
      if (v?.ollamaModel) await preset.ollamaDelete(settings.get().ollamaHost, v.ollamaModel);
      const s = settings.get();
      return preset.list(app.getPath('userData'), s.writerBackend === 'koboldcpp' ? s.koboldModel : s.ollamaModel);
    },
    'voiceLab.removeRun': (/** @type {string} */ id) => require('../voice/train.cjs').remove(app.getPath('userData'), String(id)),
    // C3: how the author's chapters (or a pasted text) differ from the books; numbers only, nothing leaves the PC
    'voiceLab.report': (/** @type {string[]} */ shas, /** @type {{ rels?: string[], text?: string }} */ what) => {
      const userData = app.getPath('userData');
      const books = require('../voice/books.cjs');
      const texts = (shas || []).flatMap(sha => books.get(userData, String(sha)).chapters.map((/** @type {any} */ c) => c.text));
      if (!texts.length) throw new Error('Pick at least one book to compare with.');
      const text = what?.rels?.length ? what.rels.slice(0, 200).map(r => need().read(r)).join('\n\n') : String(what?.text || '');
      if (!text.trim()) throw new Error('There is no text to compare: pick chapters or paste a passage.');
      const stylo = require('../voice/stylo.cjs');
      return { ...stylo.report(texts, text), overlap: stylo.overlap(text, texts) };
    },
    'voice.summary': () => voice.summary(need()),
    'voice.createFromFiles': async (/** @type {string} */ name, /** @type {any} */ files) => { const sources = []; for (const f of files) sources.push({ name: path.basename(f), text: await voice.readSample(f) }); const p = voice.create(need(), name, sources); return { ...voice.summary(need()), created: p.id }; },
    'voice.createFromChapters': (/** @type {string} */ name, /** @type {any} */ rels) => { const n = need(); const p = voice.create(n, name, rels.map((/** @type {any} */ r) => ({ name: r, text: n.read(r) }))); return { ...voice.summary(n), created: p.id }; },
    'voice.createFromText': (/** @type {string} */ name, /** @type {string} */ text) => { const p = voice.create(need(), name, [{ name: 'Pasted text', text }]); return { ...voice.summary(need()), created: p.id }; },
    'voice.describe': (/** @type {string} */ id, /** @type {string} */ sid) => stream(sid, (/** @type {AbortSignal} */ signal, /** @type {(t: string) => void} */ onToken) => voice.describe(need(), id, { signal, onToken })).then(() => voice.summary(need())),
    'voice.setActive': (/** @type {string} */ id) => { voice.setActive(need(), id); return voice.summary(need()); },
    'voice.remove': (/** @type {string} */ id) => { voice.remove(need(), id); return voice.summary(need()); },
    'voice.compare': (/** @type {string} */ id, /** @type {string} */ text) => { const p = require('../core/voice.cjs'); const n = need(); const all = p.profiles(n).profiles; const prof = all.find(x => x.id === id); if (!prof) throw new Error('No such voice profile.'); return p.compare(prof, text); },
  };
};
