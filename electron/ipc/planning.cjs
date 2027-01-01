// Planning: the planning room, brainstorming, the outline and the night run.
// Moved out of main.cjs as it was; `ctx` is what main.cjs shares with it (the open novel, the jobs and so on).
/** @typedef {InstanceType<typeof import('../core/jobs.cjs').Job>} Job */
const { app } = require('electron');
const fs = require('fs');
const settings = require('../core/settings.cjs');
const { Novel } = require('../core/novel.cjs');
const hardware = require('../core/hardware.cjs');
const llm = require('../ai/llm.cjs');
const planner = require('../core/planner.cjs');
const brainstorm = require('../core/brainstorm.cjs');
const brainstormDeps = require('../ai/brainstormDeps.cjs');
const reconcile = require('../core/reconcile.cjs');
const catalog = require('../core/catalog.cjs');
const notes = require('../core/notes.cjs');

/** @param {any} ctx */
module.exports = ctx => {
  const { afterReferences, afterVoiceDraft, comfyBase, comfyHost, comfyInstalls, gpuDeps, jobs, need, plannerState, sceneNotes, setupLib, stream, voiceFor, withKoboldExe } = ctx;

  /** Settings with the KoboldCpp exe filled in, for the writing pipelines. @param {any} s */
  /** The plan the outline grows from: the Planner digest, else the brief, else the Story Bible. @param {any} n @param {any} setup */
  function outlinePlan(n, setup) { return setup ? planner.digest(setup) : (n.readData('brief.md') || (n.exists('Story Bible.md') ? require('../core/canon.cjs').known(n.read('Story Bible.md'), { secrets: true }) : '')); }
  /**
   * What the outline treats as canon besides the plan: the Story Bible and Series Planning as the author last saved them
   * (the plan digest alone missed their edits), and how many characters a prompt may use so a local model's context
   * never cuts off the start of it (about 3 characters a token, the answer's 6,000 tokens kept free).
   * @param {any} n @param {string} plan @param {'claude' | 'local'} via
   */
  function outlineCanon(n, plan, via) {
    const docs = ['Story Bible.md', 'Series Planning.md'].filter(f => n.exists(f)).map(f => require('../core/canon.cjs').known(n.read(f), { secrets: true })).filter(t => t.trim() && !plan.includes(t.trim().slice(0, 400)));
    const ctx = Number(settings.get().numCtx) || 16384;
    return { bible: docs.join('\n\n'), budget: via === 'claude' ? 400000 : Math.max(12000, (ctx - 6000 - 400) * 3) };
  }
  /** What is already written, for the outline: the log as Claude may see it, and the early chapters from the story memory. @param {any} n */
  function outlineWritten(n) {
    return { written: require('../core/summary.cjs').forClaude(n, n.load('chapter-log.json', []) || []), earlier: require('../core/memory.cjs').older(n, require('../core/outline.cjs').RECENT) };
  }
  /** The plan can't change while the planning session thinks: its answer would write over it. */
  function planFree() { if (jobs.current?.kind === 'plan' && jobs.current.status === 'running') throw new Error('The planning session is thinking. Wait until it has answered, then try again.'); }
  /** How much of the author's documents the planner's model can take: everything for Claude, what fits beside the instructions and the answer for a model on this PC. @param {any} n */
  function adoptRoom(n) {
    if (llm.backend() === 'claude') return {};
    const used = require('../ai/fitWindow.cjs').estTokens(planner.system(n.load('setup.json'))) + 3000 + 2000;
    return { room: Math.max(8000, Math.floor(((Number(settings.get().numCtx) || 16384) - used) * 3.4)) };
  }
  /** @param {string} action @param {Record<string, string> | null} [keep] values that stay exactly as given (a merged brainstorm entry) */
  function plannerTurn(action, keep = null) {
    const n = need();
    return jobs.start('plan', async (/** @type {Job} */ job) => {
      job.setStage('Claude is thinking…'.replace('Claude', llm.backend() === 'claude' ? 'Claude' : 'The model'));
      if (keep) { const s = n.load('setup.json'); for (const [k, v] of Object.entries(keep)) planner.set(s, k, v); n.store('setup.json', s); }   // the AI plans on with it
      await planner.turn(n, action, { signal: job.signal, onProgress: m => job.setStage(m), skip: Object.keys(keep || {}) });
      if (keep) { const s = n.load('setup.json'); s.changed = []; for (const [k, v] of Object.entries(keep)) planner.set(s, k, v); n.store('setup.json', s); }
      planner.writeDocs(n, n.load('setup.json'));
      job.result = plannerState();
    });
  }
  // ---------- brainstorm (M5, ADR 009) ----------
  /** The planning question as the brainstorm sees it: premise and decisions as inspiration, the rules only for labels. */
  /** @param {any} n @param {string} [topic] adds the applied story setup for this topic (ADR 057, §5.3) @param {boolean} [gap] a gap in the Story Bible: works without a plan */
  /** What is decided, for the cards: all of it, or what matters for this question when it is too long for the smaller model (ADR 130). @param {string[]} lines @param {string} focus @param {string} [topic] @param {number} [share] of the window */
  function decidedFor(lines, focus, topic = '', share = 0.55) {
    const t = catalog.topic(topic), room = Math.max(4000, Math.floor((Number(settings.get().numCtx) || 16384) * 3.5 * share));
    return require('../core/recall.cjs').fit(lines.join('\n'), { room, focus, kinds: [...(t?.keys || []), ...(t?.lists || [])] }).text;
  }
  function brainstormContext(/** @type {any} */ n, topic = '', gap = false, focus = '') {
    const s = n.load('setup.json', null) || (gap ? { title: n.title() } : null);
    if (!s) throw new Error('Start planning first: the brainstorm answers the planning questions.');
    const lines = (s.lists ? planner.digest(s) : require('../builders/storyBible.cjs').facts(n)).split('\n').filter(l => l && !/^(Title|Spark):/.test(l));
    const b = require('../core/blueprint.cjs');
    const setup = topic ? b.forBrainstorm(b.load(n).blueprint, setupLib(), topic) : { claude: '', local: '', open: false, checks: [] };
    // the labels compare cards with the setup's choices too; its rule messages go only there, never into card prompts
    const rules = lines.join('\n') + (setup.claude ? '\n\nSTORY SETUP CHOICES:\n' + setup.claude : '');
    return { s, premise: s.spark || s.title || '', decisions: decidedFor(lines, focus, topic).split('\n').filter(Boolean), rules, setup };
  }
  /** @param {string} topic */
  function topicFields(topic) {
    const t = catalog.topic(topic);
    return (t?.keys || []).map((/** @type {string} */ k) => catalog.field(k)).filter(Boolean).map((/** @type {any} */ f) => ({ key: f.key, label: f.title }));
  }
  /** @param {'start'|'more'} mode @param {any} o */
  function brainstormJob(mode, o) {
    const n = need();
    return jobs.start('brainstorm', async (/** @type {Job} */ job) => {
      // a Cast psychology brainstorm keeps its own history (psych-<id>) but reads the Blueprint's cast slice
      const gap = String(o.topic).startsWith('gap-');
      const c = brainstormContext(n, String(o.topic).startsWith('psych-') ? 'cast' : gap ? '' : o.topic, gap, [o.question, o.problem, o.direction].filter(Boolean).join('\n'));
      const d0 = mode === 'more' ? brainstorm.get(n, o.topic, o.id) : null;
      const q = { topic: o.topic, question: d0?.question || o.question, problem: d0?.problem || o.problem || '', premise: c.premise, decisions: c.decisions,
        wildness: o.wildness || d0?.wildness || 'bold', rejected: d0 ? brainstorm.rejectedMemory(d0) : [], direction: String(o.direction || '').trim().slice(0, 600),
        blueprint: { claude: c.setup.claude, local: c.setup.local }, open: c.setup.open,
        craft: sceneNotes({ text: [d0?.question || o.question, d0?.problem || o.problem, o.direction].filter(Boolean).join('\n'), about: c.premise }) };
      const deps = brainstormDeps.deps({ signal: job.signal, onStage: m => job.setStage(m) });
      job.setStage(deps.claude && deps.local ? 'Claude and your local model are brainstorming…' : deps.claude ? 'Claude is brainstorming…' : 'Your local model is brainstorming…');
      const r = await brainstorm.generate(q, { ...deps, onCards: (/** @type {any[]} */ cards) => { job.early = { question: q.question, blind: !!(d0?.blind || o.blind), cards }; job.changed(); } });
      job.setStage('Marking ideas that break your Story Bible…');
      const cards = await brainstorm.label(r.cards, deps.claude ? c.rules : decidedFor(c.rules.split('\n'), r.cards.map((/** @type {any} */ x) => `${x.title}. ${x.pitch}`).join('\n'), o.topic), deps.merger, c.setup.checks);
      job.result = mode === 'more' ? brainstorm.addRound(n, o.topic, o.id, cards, q.direction)
        : brainstorm.start(n, { ...q, cards, blind: !!o.blind, warnings: r.warnings });
      if (r.warnings.length) job.say(r.warnings.join(' '), 'warn');
    });
  }
  /** @param {string} topic @param {string} id @param {boolean} [youDecide] */
  function brainstormMergeJob(topic, id, youDecide = false) {
    const n = need();
    return jobs.start('brainstorm', async (/** @type {Job} */ job) => {
      const c = brainstormContext(n, '', topic.startsWith('gap-'));
      const deps = brainstormDeps.deps({ signal: job.signal, onStage: m => job.setStage(m) });
      let d = brainstorm.get(n, topic, id);
      if (youDecide) {
        job.setStage('Choosing the strongest ideas…');
        const shown = d.cards.filter((/** @type {any} */ x) => x.round === d.round);
        const pick = await brainstorm.decide({ question: d.question, cards: shown }, deps.merger);
        if (!pick.picked.length) throw new Error('No card was picked. Pick one yourself, or ask for 8 more.');
        d = brainstorm.update(n, topic, id, { picked: pick.picked, reason: pick.reason });
      }
      if (!d.picked.length) throw new Error('Pick at least one card first.');
      job.setStage(deps.claude ? 'Claude is merging your picks…' : 'Your local model is merging your picks (Claude is not in use)…');
      const cards = d.cards.filter((/** @type {any} */ x) => d.picked.includes(x.id));
      const merged = await brainstorm.merge({ question: d.question, fields: topicFields(topic), comment: d.comment, bible: deps.claude ? c.rules : decidedFor(c.rules.split('\n'), cards.map((/** @type {any} */ x) => `${x.title}. ${x.pitch}`).join('\n'), topic),
        cards }, deps.merger);
      job.result = brainstorm.update(n, topic, id, { merged: { ...merged, by: deps.claude ? 'claude' : deps.localModel } });
    });
  }
  /** Runs (or resumes) the overnight run of this novel as the background job. @param {any} n */
  function nightJob(n) {
    return jobs.start('overnight', async (/** @type {Job} */ job) => {
      settings.set({ overnightNovel: n.root });   // a crash or restart before the end: the next start resumes it
      const voice = voiceFor(n, job);
      const references = require('../library/service.cjs').forDraft(app.getPath('userData'), settings.get());
      const director = require('../core/director.cjs');
      const depsFor = (/** @type {any} */ s) => director.realDeps(withKoboldExe(s), {
        voice, references, craft: sceneNotes, signal: job.signal, onToken: t => job.token(t),
        onSwap: sw => job.say(`Switched to the ${sw.role} model (${sw.model}) in ${(sw.ms / 1000).toFixed(1)} s`, 'info'),
      });
      const deps = depsFor(settings.get());
      try {
        const r = await require('../core/overnight.cjs').run(n, { draft: deps,
          waitLimit: e => job.waitLimit(e, { local: true }), localDirector: () => depsFor(director.localDirectorSettings(settings.get())), onLimit: settings.get().claudeLimit,
          temperature: hardware.gpuTemperature, signal: job.signal, onStage: m => job.setStage(m),
          onChapter: d => { if (voice || references) { const sd = require('../core/staging.cjs').get(n, d.draftId); const text = sd ? sd.scenes.map((/** @type {any} */ s) => s.beats.map((/** @type {any} */ b) => b.text).join('')).join('\n\n') : ''; if (voice) afterVoiceDraft(n, job, voice, sd && { ...sd, text }); afterReferences(job, references, text); } job.say(`Chapter ready for review: “${d.title}”`, 'headline'); },
          // then the queued clips (ADR 022): ComfyUI takes the card after the writer is unloaded by the GPU queue
          clips: async ({ beforeEach }) => require('../comfy/video.cjs').runQueue(n, {
            ...gpuDeps(job, await comfyBase((/** @type {any} */ m) => job.setStage(m))), beforeEach,
          }) });
        job.result = { done: r.done.length, chapters: r.chapters };
        settings.set({ overnightNovel: '' });
      } catch (e) {
        if (!(job.signal.aborted && job.signal.reason === 'quit') && !/** @type {any} */ (e).fatal) settings.set({ overnightNovel: '' });
        throw e;
      }
    });
  }

  return {
    // first-start check (ADR 030): reads only; installs one program from the fixed list when the author clicks
    'setup.check': async () => {
      const sc = require('../core/setupCheck.cjs');
      if (process.env.INKWRIGHT_E2E) return sc.check(JSON.parse(process.env.INKWRIGHT_SETUP_FACTS || '{}'));   // tests never probe the real PC
      const hw = await hardware.detect();
      const c = require('../comfy/client.cjs');
      const [st, winget, probe] = await Promise.all([llm.status(), sc.hasWinget(), c.probe(comfyHost()).catch(() => ({ running: false }))]);
      const inst = comfyInstalls()[0];
      let imageModels = inst ? sc.imageModelsIn(inst.root) : [];
      if (probe.running) {
        try { const m = await c.models(comfyHost()); const art = require('../comfy/art.cjs'); imageModels = [...new Set(Object.keys(art.STYLES).flatMap(st => art.runnable(m, { style: st, monetizing: false }).map((/** @type {any} */ x) => x.title)))]; } catch { /* keep the folder scan */ }
      }
      return sc.check({ hw, advice: hardware.adviceFor(hw), winget, claude: st.claude,
        ollama: { running: st.ollama.running, installed: st.ollama.running || sc.ollamaInstalled(), models: st.ollama.models },
        comfy: { installed: !!inst || probe.running, root: inst?.root || comfyHost(), imageModels } });
    },
    'setup.install': (/** @type {string} */ id) => jobs.start('setup', async (/** @type {Job} */ job) => {
      const sc = require('../core/setupCheck.cjs');
      const runner = /** @type {any} */ (globalThis).inkwrightTest?.setupRunner || sc.run;
      job.result = await sc.install(id, { runner, onStage: m => job.setStage(m) });
      job.setStage(`${job.result.title} is installed.`);
    }).snapshot(),
    // planning
    'plan.state': () => plannerState(),
    'plan.start': (/** @type {{ spark?: string, deep?: boolean, adopt?: boolean, blueprint?: boolean }} */ { spark, deep, adopt, blueprint: fromSetup }) => {
      const n = need();
      if (!n.load('setup.json', null) || adopt) n.store('setup.json', planner.fresh(n.title(), { spark: spark || '', deep: !!deep, adopted: !!adopt || n.chapters().length > 0, chapterOffset: n.chapters().length }));
      // Story Setup Wizard (ADR 057): seed the empty fields from the Blueprint, write the documents, mark it applied
      if (fromSetup) {
        const b = require('../core/blueprint.cjs');
        const { blueprint } = b.load(n);
        if (blueprint) {
          const s = n.load('setup.json');
          const seeded = b.seeds(blueprint, setupLib());
          // the story cards make a premise of their own: the planner starts from it instead of asking "What story do you have in mind?"
          if (!s.spark && blueprint.cards.length && seeded.values['core.premise'] && s.card?.first) {
            s.spark = seeded.values['core.premise'];
            s.card = { ...s.card, problem: 'This is what your story cards say. Change the text as you like; the next questions are about the details.', question: 'Is this your story?', options: [] };
          }
          const filled = b.applySeeds(s, seeded, planner);
          n.store('setup.json', s);
          planner.writeDocs(n, s);
          planner.syncRoadmap(n, s);
          const applied = b.save(n, { ...blueprint, status: 'applied', filled, spark: spark ?? blueprint.spark }, setupLib());
          // a novel with chapters (ADR 070): the setup goes along with the documents and chapters, which win
          if (adopt) return plannerTurn(`${planner.adoptMessage(n, adoptRoom(n))}\n\n${b.startBlock(applied, setupLib())}\nWhere the chapters or the author's documents say something else, they win: correct the field and flag it.`).snapshot();
        }
      }
      if (adopt) return plannerTurn(planner.adoptMessage(n, adoptRoom(n))).snapshot();
      return plannerState();
    },
    'plan.answer': (/** @type {any} */ picked, /** @type {any} */ comment) => {
      const n = need(); const s = n.load('setup.json');
      // the first answer starts the session: an applied Blueprint goes along with it
      const b = require('../core/blueprint.cjs');
      const bp = s.card?.first ? b.load(n).blueprint : null;
      const m = planner.answerAction(s, picked, comment, bp?.status === 'applied' ? b.startBlock(bp, setupLib()) : '');
      n.store('setup.json', s); return plannerTurn(m).snapshot();
    },
    'plan.action': (/** @type {any} */ action) => plannerTurn(action).snapshot(),   // [MORE] / [YOU DECIDE] / [FILL] / [JUMP] topic / [REVIEW]
    'plan.setField': (/** @type {string} */ key, /** @type {any} */ value) => { const n = need(); const s = n.load('setup.json'); s.values[key] = value; if (!value) delete s.values[key]; s.edited = [...new Set([...(s.edited || []), key])]; s.reviewed = false; n.store('setup.json', s); planner.writeDocs(n, s); return plannerState(); },
    'plan.setEntry': (/** @type {any} */ list, /** @type {string} */ name, /** @type {any} */ fields, /** @type {string | undefined} */ rename = undefined) => { const n = need(); const s = n.load('setup.json'); planner.upsert(s, list, name, rename, fields); s.edited = [...new Set([...(s.edited || []), `${list}:${rename || name}`])]; s.reviewed = false; n.store('setup.json', s); planner.writeDocs(n, s); planner.syncRoadmap(n, s); return plannerState(); },
    'plan.removeEntry': (/** @type {any} */ list, /** @type {string} */ name) => { const n = need(); const s = n.load('setup.json'); s.lists[list] = (s.lists[list] || []).filter((/** @type {any} */ e) => e.name !== name); s.edited = [...new Set([...(s.edited || []), `${list}:${name}`])]; n.store('setup.json', s); planner.writeDocs(n, s); planner.syncRoadmap(n, s); return plannerState(); },
    'plan.dismissFlag': (/** @type {string} */ id) => { const n = need(); const s = n.load('setup.json'); const f = (s.flags || []).find((/** @type {any} */ x) => x.id === id); s.flags = (s.flags || []).filter((/** @type {any} */ x) => x.id !== id); if (f) s.edited = [...new Set([...(s.edited || []), `accepted:${f.about} (${f.note.slice(0, 80)})`])]; n.store('setup.json', s); return plannerState(); },
    'plan.acceptIssue': (/** @type {string} */ id) => { const n = need(); const s = n.load('setup.json'); s.accepted = [...new Set([...(s.accepted || []), id])]; n.store('setup.json', s); return plannerState(); },
    // What the AI added waits for the author (ADR 128): yes (with their changes, if any) or no
    'plan.accept': (/** @type {string[]} */ ids, /** @type {Record<string, any>} */ edits) => { planFree(); require('../core/accepted.cjs').accept(need(), (Array.isArray(ids) ? ids : []).map(String), planner, edits || {}); return plannerState(); },
    'plan.reject': (/** @type {string[]} */ ids) => { planFree(); require('../core/accepted.cjs').reject(need(), (Array.isArray(ids) ? ids : []).map(String)); return plannerState(); },
    'plan.finish': () => { planner.finish(need()); return plannerState(); },
    'plan.preview': (/** @type {any} */ doc) => planner.preview(need(), doc),
    'brainstorm.start': (/** @type {any} */ o) => brainstormJob('start', o).snapshot(),
    'brainstorm.more': (/** @type {string} */ topic, /** @type {string} */ id, /** @type {string | undefined} */ direction) => brainstormJob('more', { topic, id, direction }).snapshot(),
    'brainstorm.current': (/** @type {string} */ topic, /** @type {string} */ question) => brainstorm.list(need(), topic).find((/** @type {any} */ d) => d.question === question && !d.applied) || null,
    'brainstorm.update': (/** @type {string} */ topic, /** @type {string} */ id, /** @type {any} */ patch) => brainstorm.update(need(), topic, id, patch),
    'brainstorm.merge': (/** @type {string} */ topic, /** @type {string} */ id) => brainstormMergeJob(topic, id).snapshot(),
    'brainstorm.decide': (/** @type {string} */ topic, /** @type {string} */ id) => brainstormMergeJob(topic, id, true).snapshot(),
    'brainstorm.history': (/** @type {string} */ topic) => brainstorm.list(need(), topic),
    // Outside the planner (Cast psychology, B5): the merged text goes back to the caller, nothing is sent to the planner
    'brainstorm.done': (/** @type {string} */ topic, /** @type {string} */ id, /** @type {string} */ value) => {
      const n = need();
      const d = brainstorm.get(n, topic, id);
      if (!d.merged) throw new Error('Merge the picked cards first.');
      const v = String(value ?? d.merged.value).trim();
      brainstorm.update(n, topic, id, { merged: { ...d.merged, value: v }, applied: new Date().toISOString() });
      return v;
    },
    'brainstorm.stats': () => brainstorm.stats(need()),
    'brainstorm.apply': (/** @type {string} */ topic, /** @type {string} */ id, /** @type {string | undefined} */ value) => {
      const n = need();
      const d = brainstorm.get(n, topic, id);
      if (!d.merged) throw new Error('Merge the picked cards first.');
      const m = { ...d.merged, value: String(value ?? d.merged.value).trim() };
      const s = n.load('setup.json');
      const titles = d.cards.filter((/** @type {any} */ x) => d.picked.includes(x.id)).map((/** @type {any} */ x) => `“${x.title}”`).join(' + ');
      s.pendingQuestion = d.question; s.pendingAnswer = m.value;
      n.store('setup.json', s);
      brainstorm.update(n, topic, id, { merged: m, applied: new Date().toISOString() });
      let msg = `[ANSWER] to “${d.question}”: the author brainstormed, picked ${titles} and merged them into this entry`;
      msg += m.field ? ` (Inkwright saves it as ${m.field} word for word; do not set ${m.field} yourself):\n${m.value}` : `. Put it into the plan faithfully; do not soften it:\n${m.value}`;
      if (m.contradictions.length) msg += `\nContradictions the author keeps for now (flag them, do not fix them): ${m.contradictions.join('; ')}`;
      return plannerTurn(msg, m.field ? { [m.field]: m.value } : null).snapshot();
    },
    'reconcile.state': () => { const n = need(); return { pending: reconcile.pending(n).length, open: reconcile.open(n) }; },
    'reconcile.check': (/** @type {boolean} */ all) => {
      const n = need();
      return jobs.start('reconcile', async (/** @type {Job} */ job) => {
        const deps = brainstormDeps.deps({ signal: job.signal, onStage: m => job.setStage(m) });
        job.setStage(all ? 'Checking the whole Story Bible against your rules…' : 'Checking the new entries against your rules…');
        job.result = await reconcile.check(n, { all: !!all, ...(deps.claude ? {} : { room: Math.floor(((Number(settings.get().numCtx) || 16384) - 3500) * 3.3) }),
          onPart: (i, of) => { if (of > 1) job.setStage(`Checking the plan: part ${i} of ${of}…`); } }, deps.merger);
      }).snapshot();
    },
    'reconcile.resolve': (/** @type {string} */ runId, /** @type {string} */ id, /** @type {'idea'|'rule'|'keep'} */ choice, /** @type {string} */ note) => {
      const n = need();
      const run = reconcile.resolve(n, runId, id, choice, note);
      return { run, plan: plannerState(), pending: reconcile.pending(n).length };
    },
    'plan.reopen': () => { const n = need(); const s = n.load('setup.json'); s.done = false; s.reviewed = false; n.store('setup.json', s); return plannerState(); },
    // Overnight run (M10, ADR 020): N chapters staged for review, resumes after a crash or restart
    'night.state': () => { const n = need(); const o = require('../core/overnight.cjs'); return { run: o.load(n), resumable: o.needsResume(n), running: jobs.current?.kind === 'overnight' && jobs.current.status === 'running' }; },
    'night.start': (/** @type {{ chapters?: number, note?: string, tempLimit?: number, clips?: boolean }} */ o = {}) => { const n = need(); require('../core/overnight.cjs').start(n, o); return nightJob(n).snapshot(); },
    'night.resume': () => nightJob(need()).snapshot(),
    'night.stop': () => { if (jobs.current?.kind === 'overnight' && jobs.current.status === 'running') jobs.current.cancel(); else { require('../core/overnight.cjs').stop(need()); settings.set({ overnightNovel: '' }); } return true; },
    'night.pending': () => {
      const root = settings.get().overnightNovel;
      if (!root || !fs.existsSync(root) || (jobs.current?.kind === 'overnight' && jobs.current.status === 'running')) return null;
      const n = new Novel(root);
      const o = require('../core/overnight.cjs');
      if (!o.needsResume(n)) { settings.set({ overnightNovel: '' }); return null; }
      const r = o.load(n);
      return { root, title: n.title(), done: r.done.length, chapters: r.chapters };
    },
    // Whole-book outline (ADR 038): every chapter to the end with what must happen, by Claude or a local model
    'outline.state': () => {
      const n = need(); const o = require('../core/outline.cjs');
      const setup = n.load('setup.json', null);
      const outline = o.load(n);
      return { outline, stale: { ...o.stale(outline), scenes: require('../core/outlineScenes.cjs').stale(outline) }, next: n.chapters().length + 1, planned: o.plannedChapters(setup), cards: (n.load('roadmap.json', null)?.cards || []).length, hasPlan: !!setup || n.exists('Story Bible.md') };
    },
    // level: 'story' (the whole story), 'arcs', or 'chapters' (all, or one arc's with `arc`); ADR 046
    'outline.generate': (/** @type {{ level?: string, arc?: number, numbers?: number[], most?: number, count?: number, total: number, note?: string, by: string }} */ o) => jobs.start('outline', async (/** @type {Job} */ job) => {
      const n = need(); const ol = require('../core/outline.cjs');
      const setup = n.load('setup.json', null);
      const plan = outlinePlan(n, setup);
      if (!plan.trim()) throw new Error('Plan the novel first (or add a Story Bible.md): the outline grows from the plan.');
      const via = o.by === 'claude' ? 'claude' : 'local';
      const ask = async (/** @type {any} */ q) => (await llm.complete({ guard: { purpose: 'outline' }, system: q.system, prompt: q.prompt, schema: q.schema, kind: 'plan', temperature: 0.8, maxTokens: 6000,
        signal: q.signal, onStage: m => job.setStage(m), via, ...(via === 'local' ? { model: o.by } : {}) })).value;
      const input = { plan, setup, ...outlineWritten(n), from: n.chapters().length + 1, total: o.total, note: o.note, ...(o.arc != null ? { arc: o.arc } : {}), ...outlineCanon(n, plan, via) };
      const deps = { ask, by: o.by, signal: job.signal, onStage: (/** @type {string} */ m) => { job.setStage(m); } };
      if (o.level === 'story') { job.result = await ol.makeStory(n, input, deps); job.setStage('The whole story is worked out. Check it, then work out the arcs.'); }
      else if (o.level === 'scenes') {
        // the scenes of some chapters (ADR 121): the ones asked for, or the next unwritten ones without scenes
        const sc = require('../core/outlineScenes.cjs'), from = n.chapters().length + 1;
        const numbers = sc.pick(ol.load(n), { numbers: Array.isArray(o.numbers) ? o.numbers.map(Number) : undefined, from, most: Math.max(1, Math.min(50, Number(o.most) || 1)) });
        const r = await sc.make(n, { ...input, numbers, count: Number(o.count) || 0, words: require('../core/director.cjs').lengthOf(n).total }, { ...deps, onProgress: (/** @type {number} */ x) => { job.progress = x; } });
        job.result = r; job.setStage(`Scenes worked out for ${r.chapters} chapter${r.chapters === 1 ? '' : 's'}. Change what you like: every writer follows them.`);
      } else if (o.level === 'arcs') { job.result = await ol.makeArcs(n, input, deps); job.setStage(`${job.result.arcs.length} arcs worked out. Check them, then work out the chapters.`); }
      else { job.result = await ol.generate(n, input, deps); job.setStage(`Chapters outlined: ${job.result.chapters.length}. Check them; turn on “Writers follow this outline” to use them.`); }
    }).snapshot(),
    // Talk the outline through (ADR 054): the author directs the story, an arc or an arc's chapters in a conversation
    'outlineChat.thread': (/** @type {string} */ target) => require('../core/outlineChat.cjs').thread(need(), target),
    'outlineChat.send': (/** @type {{ target: string, message: string, by: string }} */ o) => jobs.start('outline-chat', async (/** @type {Job} */ job) => {
      const n = need();
      const plan = outlinePlan(n, n.load('setup.json', null));
      const via = o.by === 'claude' ? 'claude' : 'local';
      job.setStage(via === 'claude' ? 'Claude is thinking it over' : `${o.by} is thinking it over`);
      const ask = async (/** @type {any} */ q) => (await llm.complete({ guard: { purpose: 'outline' }, system: q.system, prompt: q.prompt, schema: q.schema, kind: 'plan', temperature: 0.7, maxTokens: 6000,
        signal: q.signal, onStage: m => job.setStage(m), via, ...(via === 'local' ? { model: o.by } : {}) })).value;
      const thread = await require('../core/outlineChat.cjs').send(n, { target: o.target, message: o.message, plan, ...outlineWritten(n), ...outlineCanon(n, plan, via) }, { ask, by: o.by, signal: job.signal });
      job.result = { target: o.target, thread };
      job.setStage('Answered.');
    }).snapshot(),
    'outlineChat.apply': (/** @type {string} */ target, /** @type {string} */ id) => require('../core/outlineChat.cjs').apply(need(), target, id),
    'outlineChat.clear': (/** @type {string} */ target) => require('../core/outlineChat.cjs').clear(need(), target),
    'outline.edit': (/** @type {number} */ number, /** @type {any} */ patch) => require('../core/outline.cjs').edit(need(), number, patch),
    'outline.scenes': (/** @type {number} */ number, /** @type {any[]} */ scenes) => require('../core/outlineScenes.cjs').set(need(), Number(number), scenes),
    'outline.moveScene': (/** @type {any} */ o) => require('../core/outlineScenes.cjs').move(need(), { from: Number(o?.from), index: Number(o?.index), to: Number(o?.to), scene: o?.scene }),
    'outline.story': (/** @type {string} */ text) => require('../core/outline.cjs').setStory(need(), text),
    'outline.arc': (/** @type {number} */ i, /** @type {any} */ patch) => require('../core/outline.cjs').editArc(need(), i, patch),
    'outline.removeArc': (/** @type {number} */ i) => require('../core/outline.cjs').removeArc(need(), i),
    'outline.follow': (/** @type {boolean} */ on) => require('../core/outline.cjs').setFollow(need(), on),
    'outline.restore': () => require('../core/outline.cjs').restore(need()),
    'muse.get': () => notes.muse(need()),
    'muse.send': (/** @type {string} */ text, /** @type {string} */ sid, /** @type {any} */ selection) => stream(sid, (/** @type {AbortSignal} */ signal, /** @type {(t: string) => void} */ onToken) => notes.museSend(need(), text, { signal, onToken, selection })),
    'muse.clear': () => notes.museClear(need()),
  };
};
