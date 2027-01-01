// The text: writing, drafts, the agent, checks, canon, roadmap and search.
// Moved out of main.cjs as it was; `ctx` is what main.cjs shares with it (the open novel, the jobs and so on).
/** @typedef {InstanceType<typeof import('../core/jobs.cjs').Job>} Job */
const { app, shell } = require('electron');
const settings = require('../core/settings.cjs');
const { sha } = require('../storage/atomic.cjs');
const claude = require('../ai/providers/claude.cjs');
const ollama = require('../ai/providers/ollama.cjs');
const llm = require('../ai/llm.cjs');
const guard = require('../ai/guard.cjs');
const replay = require('../ai/providers/replay.cjs');
const appPage = require('../core/appPage.cjs');
const planner = require('../core/planner.cjs');
const pipeline = require('../core/pipeline.cjs');
const roadmap = require('../core/roadmap.cjs');
const style = require('../core/style.cjs');
const notes = require('../core/notes.cjs');

/** @param {any} ctx */
module.exports = ctx => {
  const { afterReferences, afterVoiceDraft, jobs, keepAwake, meaningDir, minorHelper, moduleLib, need, ownWrites, sceneNotes, send, setupLib, stream, streams, summaries, summarizeJob, templateLibrary, voiceFor, withKoboldExe } = ctx;

  /** What the forms of the factions offer (ADR 083). @param {any} n */
  function factionLists(n) {
    const lib = templateLibrary(), F = require('../world/factions.cjs').read(n);
    return { factions: F.factions, problem: F.problem, cast: require('../builders/sheets.cjs').list(n).filter((/** @type {any} */ s) => !s.draft).map((/** @type {any} */ s) => ({ id: s.id, name: s.name })),
      kinds: [...lib.polities.values(), ...lib.organizations.values()].map(x => ({ id: x.id, name: x.name, description: x.description || '' })),
      relations: [...lib.relations.values()].filter(r => r.between !== 'people' && r.id !== 'member').map(r => ({ id: r.id, name: r.name })),
      places: require('../world/store.cjs').list(n).nodes.map((/** @type {any} */ x) => ({ id: x.id, name: x.name })) };
  }
  /** Applies Claude agent review decisions; the open chapter and the file list reload afterwards. @param {(rv: any, n: any, o: any) => Promise<any>} fn */
  async function decideAgent(fn) {
    const rv = require('../core/agentReview.cjs');
    const n = need();
    const before = new Map((rv.state(n)?.changes || []).map((/** @type {any} */ c) => [c.id, c.decision]));
    try { await fn(rv, n, { helper: minorHelper(), chaptersStay: settings.get().pointOut === true }); } finally {
      const s = rv.state(n);
      const touched = (s?.changes || []).filter((/** @type {any} */ c) => c.decision === 'accepted' && before.get(c.id) === 'pending').map((/** @type {any} */ c) => c.path);
      for (const p of touched) ownWrites.set(p, Date.now());
      if (touched.length) send('files-changed', touched);
    }
    return rv.state(n);
  }
  /** The rehearsal with whose turn it is, or null (ADR 161). */
  const rehearsalState = () => { const re = require('../core/rehearsal.cjs'), r = re.get(need()); return r && { ...r, next: re.turn(r).id }; };
  /** The author can switch every AI change of their own text off (ADR 163). */
  const mayRewrite = () => { if (settings.get().pointOut) throw Object.assign(new Error('“Only point out, never rewrite” is on (Settings › Editor), so no AI changes your text.'), { code: 'ONLY_POINT_OUT' }); return true; };
  /** What the story says about a text, for rewrites (ADR 130). @param {any} n */
  const factsOf = n => (/** @type {string} */ text) => require('../core/director.cjs').factsFor(n, text);
  function roadmapState() {
    const n = need();
    const map = roadmap.normalize(n.load('roadmap.json', null));
    const chapters = n.chapterPaths();
    /** @type {Map<string, string>} */
    const texts = new Map(), textOf = (/** @type {string} */ p) => { const have = texts.get(p); if (have !== undefined) return have; const t = n.read(p); texts.set(p, t); return t; };   // each chapter is asked for three times
    roadmap.autoPlace(map, chapters);
    const story = require('../core/storyOrder.cjs'), happens = story.load(n), order = story.arrange(map, chapters, happens);
    const issues = roadmap.check(map, chapters, textOf, roadmap.mentions(map, chapters, textOf, (c, key, make) => n.once(c, 'mentions', key, make)), n.settings, order);
    return { map, chapters, issues, happens, order, unmapped: roadmap.unmapped(map, chapters, textOf, c => n.once(c, 'sha', '', sha)), kinds: roadmap.KINDS, links: roadmap.LINKS };
  }
  /** One character of the stat history. @param {string} who */
  function statPerson(who) {
    const p = require('../core/statHistory.cjs').history(need().load('ledger.json', null)).find(x => x.name === who);
    if (!p) throw new Error(`The ledger has no numbers for ${who}.`);
    return p;
  }
  let findNow = 0;   // the newest text search; an older one stops
  /** What the local writer works with: voice, reference books and the models from the settings. @param {any} n @param {any} job */
  function draftWith(n, job) {
    const voice = voiceFor(n, job);
    const references = require('../library/service.cjs').forDraft(app.getPath('userData'), settings.get());
    const deps = require('../core/director.cjs').realDeps(withKoboldExe(settings.get()), {
      voice, references, craft: sceneNotes, signal: job.signal, onStage: m => job.setStage(m), onToken: t => job.token(t),
      // Context Inspector: the last 60 calls are kept with the novel (block names, tokens, reasons; no prose)
      onContext: c => { const log = [...n.load('inkwright/context-log.json', []), { ...c, at: new Date().toISOString() }].slice(-60); n.store('inkwright/context-log.json', log); },
      onSwap: sw => job.say(`Switched to the ${sw.role} model (${sw.model}) in ${(sw.ms / 1000).toFixed(1)} s`, 'info'),
    });
    return { voice, references, deps };
  }
  /** Brings the arc and book summaries up to date with the local helper (ADR 039). @param {any} n */
  function memoryJob(n) {
    return jobs.start('memory', async (/** @type {Job} */ job) => {
      const s = settings.get();
      const model = s.helperModel || s.ollamaModel;
      const mem = require('../core/memory.cjs');
      job.setStage('Checking which story summaries are out of date');
      await require('../ai/residency.cjs').ensureOnly(s.ollamaHost, model, { onStage: m => job.setStage(m), signal: job.signal });
      job.result = await mem.refresh(n, { summarize: mem.localSummarizer({ host: s.ollamaHost, model, signal: job.signal }), signal: job.signal, onStage: m => job.setStage(m) });
      job.setStage(job.result.written ? `Story memory updated: ${job.result.written} summar${job.result.written === 1 ? 'y' : 'ies'} written on this PC.` : 'Story memory is already up to date.');
    });
  }

  return {
    // writing
    'write.next': (/** @type {string} */ kind) => pipeline.nextInfo(need(), kind || 'auto'),
    'write.chapter': (/** @type {any} */ { kind, extra }) => jobs.start('write', (/** @type {Job} */ job) => pipeline.writeChapter(need(), job, { kind, extra })).snapshot(),
    'write.loop': (/** @type {any} */ { kind, extra, chapters }) => jobs.start('loop', (/** @type {Job} */ job) => pipeline.writeLoop(need(), job, { kind, extra, chapters: Math.max(0, Math.min(20, Math.round(Number(chapters) || 0))), keepAwake })).snapshot(),
    // The revision waits for the author, change by change (ADR 168)
    'write.revise': (/** @type {string} */ rel, /** @type {string} */ note) => {
      mayRewrite();
      const n = need(), s = settings.get();
      if (require('../core/chapterRevision.cjs').state(n, rel)) throw new Error('A revision of this chapter is waiting for you. Decide about it first.');
      return jobs.start('revise', async (/** @type {Job} */ job) => { job.result = await pipeline.reviseChapter(n, rel, job, note, factsOf(n), llm.backend() === 'claude' ? 'claude' : s.ollamaModel); }).snapshot();
    },
    'revise.waiting': () => require('../core/chapterRevision.cjs').waiting(need()),
    'revise.get': (/** @type {string} */ rel) => require('../core/chapterRevision.cjs').state(need(), rel),
    'revise.decide': async (/** @type {string} */ rel, /** @type {{ id: string, take: boolean, base?: string, text?: string }} */ d) => {
      const n = need(), wrote = await require('../core/chapterRevision.cjs').decide(n, rel, d, { helper: minorHelper(), stays: settings.get().pointOut === true });
      if (wrote) { ownWrites.set(rel, Date.now()); send('files-changed', [rel]); }
      return wrote;
    },
    'write.rewrite': (/** @type {string} */ id, /** @type {any} */ passage, /** @type {any} */ instruction, /** @type {any} */ context, /** @type {string} */ rel) => mayRewrite() && stream(id, (/** @type {AbortSignal} */ signal, /** @type {(t: string) => void} */ onToken) => pipeline.rewritePassage(need(), passage, instruction, { signal, onToken, context, rel, facts: factsOf(need()) })),
    // Claude directs, local writes (M4): the draft is staged, the author accepts or rejects each beat, then it lands.
    'draft.start': (/** @type {{ note?: string }} */ o = {}) => jobs.start('draft', async (/** @type {Job} */ job) => {
      const n = need();
      const { voice, references, deps } = draftWith(n, job);
      const draft = await require('../core/director.cjs').draftChapter(n, { note: o.note || '' }, deps);
      afterVoiceDraft(n, job, voice, draft);
      afterReferences(job, references, String(draft.text || ''));
      const id = require('../core/staging.cjs').stage(n, draft);
      if (draft.canonFixed?.length) job.say(`The canon check fixed ${draft.canonFixed.length} contradiction(s) in the scene plan before writing.`, 'info');
      job.result = { draft: id, title: draft.title, words: draft.words };
      job.setStage(`Draft ready: “${draft.title}”, ${draft.words} words. Review it to put it into a chapter.`);
    }).snapshot(),
    // What Inkwright still keeps from chapters no longer in the book, and forgetting it (ADR 046)
    'forget.plan': () => require('../core/forget.cjs').plan(need()),
    'forget.apply': (/** @type {{ own?: boolean }} */ o) => require('../core/forget.cjs').apply(need(), { own: o?.own === true }),
    // Another version of one part (ADR 132); the versions so far stay
    // `from`: keep the part up to a word and go on after another one (ADR 143)
    'draft.again': /** @param {string} id @param {string} beatId @param {{ start: number, word: string }} [from] */ (id, beatId, from) => jobs.start('draft-again', async (/** @type {Job} */ job) => {
      const n = need(), st = require('../core/staging.cjs');
      const { d } = st.room(n, id, beatId);
      job.result = { again: id, beat: beatId };   // the review shows which part is being written
      const { voice, references, deps } = draftWith(n, job);
      const r = await require('../core/director.cjs').redoBeat(n, d, beatId, { pending: require('../core/overnight.cjs').earlier(n, d), ...(from ? { from: { start: Number(from.start), word: String(from.word) } } : {}) }, deps);
      afterVoiceDraft(n, job, voice, { ...r, text: r.beat.text });
      afterReferences(job, references, r.beat.text);
      st.addVersion(n, id, beatId, r.beat);
      job.setStage(`Another version is ready (${r.beat.words} words). The one before is still there.`);
    }).snapshot(),
    // Other words the writer considered at one place in a part (ADR 143); nothing is changed
    'draft.words': (/** @type {string} */ id, /** @type {string} */ beatId, /** @type {number} */ start) => jobs.start('draft-words', async (/** @type {Job} */ job) => {
      const n = need(), d = require('../core/staging.cjs').get(n, id);
      job.result = { words: id, beat: beatId, start, ...(b => ({ version: b?.pick || 0, tidied: b?.tidied || 0 }))(d.scenes.flatMap((/** @type {any} */ s) => s.beats).find((/** @type {any} */ b) => b.id === beatId)) };
      const r = await require('../core/director.cjs').wordsAt(n, d, beatId, Number(start), { ...draftWith(n, job).deps, onContext: undefined }, { pending: require('../core/overnight.cjs').earlier(n, d) });
      job.result = { ...job.result, ...r };
      job.setStage(r.list.length ? 'These are the words the writer considered.' : 'The writer considered no other word here.');
    }).snapshot(),
    'draft.pick': (/** @type {string} */ id, /** @type {string} */ beatId, /** @type {number} */ i) => require('../core/staging.cjs').pick(need(), id, beatId, i),
    'draft.tidy': (/** @type {string} */ id, /** @type {{ beat?: string, back?: boolean }} */ o) => require('../core/staging.cjs').tidy(need(), id, { beat: o?.beat, back: o?.back === true }),
    'draft.list': () => require('../core/staging.cjs').list(need()),
    'draft.get': (/** @type {string} */ id) => require('../core/staging.cjs').get(need(), id),
    'draft.decide': (/** @type {string} */ id, /** @type {string} */ beatId, /** @type {any} */ decision) => require('../core/staging.cjs').decide(need(), id, beatId, decision),
    'draft.decideAll': (/** @type {string} */ id, /** @type {any} */ decision) => require('../core/staging.cjs').decideAll(need(), id, decision),
    'draft.discard': (/** @type {string} */ id) => require('../core/staging.cjs').discard(need(), id),
    'draft.land': (/** @type {string} */ id) => {
      const n = need();
      /** @type {any} */
      const r = require('../core/staging.cjs').land(n, id);
      // The local, non-explicit summary replaces the scene-card summary in the chapter log (M7); a failure only leaves the old one.
      // While another task runs, the chapter waits for it (null): it has landed either way.
      r.summaryJob = require('../edition.cjs').claudeOnly() ? null : summaries.add(n, r.file);
      return r;
    },
    'chapter.summarize': (/** @type {string} */ rel) => summarizeJob(need(), rel).snapshot(),
    'memory.view': () => require('../core/memory.cjs').view(need()),
    'memory.refresh': () => memoryJob(need()).snapshot(),
    // Continuity v2 (M7, ADR 013): typed ledger, diffs to approve, deterministic checks
    'continuity.state': () => { const s = require('../core/continuity.cjs').load(need()); return { ...s, snapshots: undefined, pending: s.diffs.filter((/** @type {any} */ d) => d.status === 'pending') }; },
    // the sections for the genre (ADR 171): how they stand, the author's own word, reading one chapter again, and "this is fine"
    'sections.state': (/** @type {number | undefined} */ chapter) => require('../core/moduleCheck.cjs').view(need(), chapter ? Number(chapter) : undefined),
    'sections.set': (/** @type {{ key: string, to: string, chapter: number }} */ o) => require('../core/moduleState.cjs').setByHand(need(), { key: String(o?.key), to: String(o?.to ?? ''), chapter: Number(o?.chapter) }),
    'sections.fine': (/** @type {number} */ number, /** @type {string} */ id) => require('../core/moduleCheck.cjs').fine(need(), Number(number), String(id)),
    'sections.read': (/** @type {string} */ rel) => { const n = need(); return jobs.start('sections', async (/** @type {Job} */ job) => { job.result = await require('../core/moduleCheck.cjs').read(n, String(rel), { again: true, signal: job.signal, onStage: (/** @type {string} */ t) => job.setStage(t) }); job.setStage(job.result ? `${job.result.diffs.length + job.result.problems.length} to look at.` : 'Nothing to look for in this chapter.'); }).snapshot(); },
    'continuity.decide': (/** @type {string} */ id, /** @type {'approve'|'reject'} */ how, /** @type {any} */ to) => require('../core/continuity.cjs').decideAndSync(need(), id, how, to === undefined ? {} : { to }),
    'continuity.entity': (/** @type {string} */ id, /** @type {any} */ patch) => require('../core/continuity.cjs').updateEntity(need(), id, patch),
    'continuity.main': (/** @type {string} */ id) => require('../core/continuity.cjs').setMain(need(), id),
    'continuity.check': (/** @type {string} */ rel, /** @type {boolean} */ flashback) => {
      const n = need();
      const number = n.chapters().findIndex((/** @type {any} */ c) => c.path === rel) + 1;
      if (!number) throw new Error('Open a chapter to check it.');
      return { number, ...require('../core/continuity.cjs').afterChapter(n, { number, text: n.read(rel), flashback: !!flashback }) };
    },
    // Export to Story Bible (M14b, ADR 076): the review, and writing what the author ticked
    'bible.preview': () => require('../builders/storyBible.cjs').preview(need(), templateLibrary(), planner.blank),
    'bible.export': (/** @type {{ stamp: string, take: Record<string, number[]> }} */ o) => {
      if (jobs.current?.kind === 'plan' && jobs.current.status === 'running') throw new Error('The planning session is thinking and may change the Story Bible. Export when it has answered.');
      ownWrites.set('Story Bible.md', Date.now());
      return require('../builders/storyBible.cjs').apply(need(), templateLibrary(), { stamp: String(o?.stamp), take: o?.take || {} }, planner.blank);
    },
    // What the Story Bible still lacks (ADR 077): the list, the brainstorm question of one gap, and the author's answer
    // Extra sections for the genre (ADR 171): what fits the story setup, and the author's switches. `bp`: the setup as it stands on the page
    'bible.modules': /** @param {any} [bp] */ bp => { const n = need(), m = require('../core/bibleModules.cjs'), lib = setupLib(); return m.list(n, moduleLib(), require('../core/setupRules.cjs').facts(bp || require('../core/blueprint.cjs').load(n).blueprint || {}, lib)); },
    'bible.module': (/** @type {string} */ id, /** @type {{ on?: boolean, full?: boolean }} */ o) => { ownWrites.set('Story Bible.md', Date.now()); require('../builders/bibleRest.cjs').change(need(), moduleLib(), String(id), { ...(typeof o?.on === 'boolean' ? { on: o.on } : {}), ...(typeof o?.full === 'boolean' ? { full: o.full } : {}) }); return true; },
    'bible.ownSection': (/** @type {any} */ o) => require('../core/bibleModules.cjs').saveOwn(need(), moduleLib(), { ...o }),
    'bible.removeSection': (/** @type {string} */ id) => { require('../core/bibleModules.cjs').removeOwn(need(), String(id)); return true; },
    'bible.gaps': () => require('../builders/storyBible.cjs').gaps(need()),
    'bible.gapCard': (/** @type {any} */ gap) => require('../builders/storyBible.cjs').gapCard(need(), gap),
    'bible.fill': (/** @type {any} */ gap, /** @type {string} */ value, /** @type {boolean} */ again) => { ownWrites.set('Story Bible.md', Date.now()); return require('../builders/storyBible.cjs').fill(need(), gap, String(value ?? ''), again === true); },
    // Talk to a character as they are in a chapter (ADR 144): a model on this PC, and nothing changes the novel
    'talk.about': (/** @type {string} */ id, /** @type {number} */ chapter) => { const n = need(), t = require('../core/characterTalk.cjs'); return { knows: t.background(n, id, Number(chapter) || 0, templateLibrary()).knows, messages: t.thread(n, id, Number(chapter) || 0) }; },
    'talk.send': (/** @type {{ id: string, chapter: number, message: string }} */ o) => jobs.start('character-talk', async (/** @type {Job} */ job) => {
      const n = need(), s = settings.get(), t = require('../core/characterTalk.cjs'), model = s.ollamaModel || s.helperModel;
      const id = String(o.id), chapter = Number(o.chapter) || 0;
      job.result = { id, chapter };
      const play = t.localChat({ host: s.ollamaHost, model, numCtx: Number(s.numCtx) || 16384, signal: job.signal });
      await t.send(n, { id, chapter, message: String(o.message || '') }, { by: model, lib: templateLibrary(), chat: async messages => {
        if (model) await require('../ai/residency.cjs').ensureOnly(s.ollamaHost, model, { onStage: m => job.setStage(m), signal: job.signal });
        job.setStage('Thinking about an answer…');
        return play(messages);
      } });
      job.setStage('Answered.');
    }).snapshot(),
    'talk.clear': (/** @type {string} */ id, /** @type {number} */ chapter) => require('../core/characterTalk.cjs').clear(need(), id, Number(chapter) || 0),
    // Rehearse a scene (ADR 161): the same model on this PC and the same limits as a talk
    'rehearsal.get': () => rehearsalState(),
    'rehearsal.start': (/** @type {any} */ o) => { require('../core/rehearsal.cjs').start(need(), o || {}); return rehearsalState(); },
    'rehearsal.direct': (/** @type {string} */ text, /** @type {string | undefined} */ to) => { require('../core/rehearsal.cjs').direct(need(), String(text || ''), to ? String(to) : undefined); return rehearsalState(); },
    'rehearsal.back': (/** @type {string} */ id) => { require('../core/rehearsal.cjs').back(need(), String(id)); return rehearsalState(); },
    'rehearsal.clear': () => { require('../core/rehearsal.cjs').clear(need()); return null; },
    'rehearsal.toOutline': (/** @type {any} */ o) => require('../core/rehearsal.cjs').toOutline(need(), { number: Number(o?.number), title: String(o?.title || ''), beats: Array.isArray(o?.beats) ? o.beats.map(String) : [] }),
    // who: one character's turn; turns: so many, one after the other; beats: the list for the outline
    'rehearsal.play': (/** @type {{ who?: string, turns?: number, beats?: boolean }} */ o) => jobs.start('rehearsal', async (/** @type {Job} */ job) => {
      const n = need(), s = settings.get(), re = require('../core/rehearsal.cjs'), model = s.ollamaModel || s.helperModel;
      const chat = require('../core/characterTalk.cjs').localChat({ host: s.ollamaHost, model, numCtx: Number(s.numCtx) || 16384, signal: job.signal });
      if (model) await require('../ai/residency.cjs').ensureOnly(s.ollamaHost, model, { onStage: m => job.setStage(m), signal: job.signal });
      if (o?.beats) { job.setStage('Writing down what happened…'); await re.sum(n, { chat }); job.result = { beats: true }; job.setStage('The beats are ready.'); return; }
      for (let i = Math.max(1, Math.min(4, Number(o?.turns) || 1)); i > 0; i--) {
        const r = re.get(n), who = o?.who ? String(o.who) : r && re.turn(r).id;
        job.setStage(`${r?.cast.find(c => c.id === who)?.name || 'Someone'} is thinking…`);
        await re.play(n, { who: who || undefined }, { chat, by: model, lib: templateLibrary() });
      }
      job.setStage('Played.');
    }).snapshot(),
    // how names are spoken when the chapter is read aloud (ADR 148), and the names the novel knows as suggestions
    'spoken.list': () => { const n = need(), c = require('../core/director.cjs').context(n).codex; return { list: require('../core/spokenNames.cjs').list(n), names: [...new Set(c.flatMap((/** @type {any} */ e) => [e.name, ...(e.aliases || [])]).filter(Boolean))] }; },
    'spoken.set': (/** @type {string} */ word, /** @type {string} */ as) => require('../core/spokenNames.cjs').set(need(), word, as),
    'codex.list': () => require('../core/director.cjs').context(need()).codex,
    'codex.cards': (/** @type {string} */ rel) => {
      const n = need(), at = n.chapterPaths().indexOf(rel), ctx = require('../core/director.cjs').context(n);
      return require('../core/codex.cjs').cards(ctx.codex, at < 0 ? ctx.nextNumber : at + 1, require('../comfy/art.cjs').gallery(n).filter((/** @type {any} */ g) => g.reference));
    },
    // The names Ctrl+K knows (ADR 145), with what the codex says of them by a chapter (null: now), never later
    'find.names': (/** @type {number | null} */ chapter) => require('../core/storyNames.cjs').storyNames(need(), chapter),
    'codex.save': (/** @type {any} */ entry) => {
      const n = need();
      const cx = require('../core/codex.cjs');
      const e = cx.validate(entry);
      const all = require('../core/director.cjs').context(n).codex;
      const next = all.some((/** @type {any} */ x) => x.id === e.id) ? all.map((/** @type {any} */ x) => x.id === e.id ? { ...e, seeded: false } : x) : [...all, { ...e, id: e.id || `entry-${Date.now()}`, seeded: false }];
      n.store(cx.STORE, next);
      return next;
    },
    'codex.preview': /** @param {string} text @param {string[]} [manual] */ (text, manual) => { const ctx = require('../core/director.cjs').context(need()); return { chapter: ctx.nextNumber, rows: [...require('../core/codex.cjs').select(ctx.codex, { text: String(text || ''), chapter: ctx.nextNumber, budget: 1500, manual: manual || [] }).map((/** @type {any} */ r) => ({ ...r, text: undefined })), ...require('../core/moduleFacts.cjs').select(ctx.sections, { text: String(text || ''), names: ctx.codex }).rows] }; },
    'context.log': () => need().load('inkwright/context-log.json', []),
    'write.log': () => pipeline.chapterLog(need()),
    'write.ledger': (/** @type {any} */ value = undefined) => { const n = need(); if (value) { n.store('ledger.json', value); n.write('Progression Ledger.md', pipeline.renderLedger(value, n.title()), 'edit', 'Ledger edited in Inkwright'); } return n.load('ledger.json', { current: {}, perChapter: [], items: [] }); },
    // Stat history: worked out from the ledger, chapter by chapter
    'stats.history': () => require('../core/statHistory.cjs').history(need().load('ledger.json', null)),
    // imagined changes (ADR 136): the same rows, and where level and experience no longer fit together. Nothing is written.
    'stats.whatIf': (/** @type {any[]} */ list) => {
      const n = need(), curve = require('../builders/powers.cjs').get(n).system?.leveling, { mismatch } = require('../core/levels.cjs');
      return require('../core/statHistory.cjs').history(n.load('ledger.json', null), Array.isArray(list) ? list.slice(0, 50) : [])
        .map(p => ({ ...p, rows: p.rows.map(r => ({ ...r, note: curve ? mismatch(curve, r.values, p.name) : '' })) }));
    },
    'stats.window': (/** @type {string} */ who, /** @type {number} */ chapter) => { const h = require('../core/statHistory.cjs'); return h.statusWindow(statPerson(who), Number(chapter) || 0); },
    'stats.csv': (/** @type {string} */ who) => {
      const n = need(), p = statPerson(who), file = `Upload/Stats/${require('../core/novel.cjs').safeName(p.name)} - stat history.csv`;
      n.writeRaw(file, require('../core/statHistory.cjs').csv(p));
      shell.showItemInFolder(n.abs(file));
      return file;
    },
    'stream.cancel': (/** @type {string} */ id) => { streams.get(id)?.abort(); return true; },
    'agent.run': (/** @type {string} */ prompt) => jobs.start('agent', async (/** @type {Job} */ job) => {
      if (replay.active()) throw new Error(replay.NONE);
      if (llm.backend() !== 'claude') throw new Error('The Claude agent needs the Claude backend (Settings).');
      const n = need();
      const review = require('../core/agentReview.cjs');
      // The agent works in a copy; nothing reaches the novel until the author accepts it (ADR 033).
      const work = review.prepare(n, guard.current());
      let r;
      try {
        job.setStage('Claude is working on a copy of your novel');
        r = await claude.agent({ guard: { purpose: 'agent' }, prompt, cwd: work.dir, signal: job.signal, onLine: l => job.say(l.text, l.kind === 'tool' ? 'tool' : 'info'),
          system: `You are working in a copy of the Markdown files of the novel "${n.title()}" for its author. Chapters are Markdown files in "${n.chapterFolder()}"; the Story Bible, Style Guide and Series Planning are in the root. Do exactly what the author asks, change only what is needed, keep canon, and say briefly what you changed. ${require('../core/canon.cjs').MARKS} Apply the anti-AI style rules to anything you write:\n${require('../core/knowledge.cjs').antiAISheet()}` });
      } catch (e) { review.discard(work); throw e; }
      const rv = review.collect(n, work, { prompt, summary: r.text, chaptersStay: settings.get().pointOut === true });
      job.result = { ...r, review: rv.changes.length };
      job.say(r.text, 'headline');
      if (rv.kept) job.say(`${rv.kept === 1 ? 'A change to a chapter was' : `Changes to ${rv.kept} chapters were`} left out: “Only point out, never rewrite” is on (Settings › Editor).`, 'info');
      job.say(rv.changes.length ? `${rv.changes.length} file${rv.changes.length === 1 ? '' : 's'} changed. Nothing is saved until you accept the changes in the Claude agent panel.` : 'Claude changed no files.', 'info');
    }).snapshot(),
    'agent.review': () => require('../core/agentReview.cjs').state(need()),
    'agent.decide': /** @param {string} id @param {'accept' | 'reject'} how @param {string} [text] */ (id, how, text) => decideAgent((rv, n, o) => rv.decide(n, id, how === 'accept' ? 'accept' : 'reject', { ...o, text })),
    'agent.decideAll': (/** @type {'accept' | 'reject'} */ how) => decideAgent((rv, n, o) => rv.decideAll(n, how === 'accept' ? 'accept' : 'reject', o)),
    // roadmap
    // What waits for the author, and one next step (ADR 155)
    'today.state': () => {
      const n = need(), chapters = n.chapters().map((/** @type {any} */ c) => { const f = n.facts(c.path); return { path: c.path, title: f.title || c.name, words: f.words }; }), setup = n.load('setup.json', null);
      return require('../core/today.cjs').today(n, { chapters, issues: roadmapState().issues, planned: !!setup?.done || n.exists('Story Bible.md') });
    },
    'roadmap.state': () => roadmapState(),
    // story graph and Obsidian notes (ADR 031)
    'graph.state': () => {
      const n = need();
      const vault = require('../core/vault.cjs');
      const g = vault.graph(n);
      const pictures = require('../comfy/art.cjs').gallery(n);
      return {
        nodes: g.nodes.map(x => ({ ...x, image: x.image ? appPage.mediaUrl(x.image) : '', note: x.kind === 'chapter' ? '' : vault.notePath(x),
          pictures: pictures.filter((/** @type {any} */ p) => p.kind === 'moment' && x.kind === 'event' && p.title === x.title).slice(0, 3).map((/** @type {any} */ p) => appPage.mediaUrl(p.file)) })),
        arcs: require('../core/memory.cjs').spans(n, n.chapters().length),
        links: g.links, people: factionLists(n), storyNotes: !!n.settings.storyNotes, exported: n.load(vault.MANIFEST, null)?.exported || null,
      };
    },
    'graph.export': (/** @type {boolean | undefined} */ keep) => {
      const n = need();
      if (typeof keep === 'boolean') n.saveSettings({ storyNotes: keep });
      return require('../core/vault.cjs').exportNotes(n);
    },
    'graph.reveal': () => { const n = need(); shell.openPath(n.exists('Story Notes') ? n.abs('Story Notes') : n.root); return true; },
    // Obsidian's own link opens the novel folder as a vault (Obsidian asks before it adds a new vault)
    'graph.obsidian': () => shell.openExternal(`obsidian://open?path=${encodeURIComponent(need().root)}`).then(() => true, () => false),
    // Revision passes (ADR 117): local checks only, no model
    'revision.state': /** @param {string} [pass] */ pass => require('../core/revision.cjs').state(need(), pass ? String(pass) : undefined),
    'revision.look': (/** @type {string} */ pass, /** @type {string} */ rel) => require('../core/revision.cjs').look(need(), String(pass), String(rel), templateLibrary),
    'revision.tick': (/** @type {string} */ pass, /** @type {string} */ rel, /** @type {boolean} */ on) => require('../core/revision.cjs').tick(need(), String(pass), String(rel), on === true),
    'revision.restart': (/** @type {string} */ pass) => require('../core/revision.cjs').restart(need(), String(pass)),
    'revision.own': (/** @type {any} */ o) => require('../core/revision.cjs').own(need(), { question: o?.question, remove: o?.remove ? String(o.remove) : undefined }),
    'whereabouts.get': () => require('../core/whereabouts.cjs').table(need()),
    'whereabouts.set': (/** @type {string} */ id, /** @type {string} */ name, /** @type {boolean} */ on) => require('../core/whereabouts.cjs').set(need(), String(id), String(name), !!on),
    'plotlines.get': () => require('../core/plotlines.cjs').load(need()),
    'plotlines.plan': (/** @type {string} */ id, /** @type {number} */ number, /** @type {boolean} */ on) => require('../core/plotlines.cjs').plan(need(), String(id), Number(number), on === true),
    'roadmap.save': (/** @type {any} */ map) => { const n = need(); n.store('roadmap.json', roadmap.normalize(map)); n.writeData('ROADMAP.md', roadmap.markdown(map, n.chapterPaths(), n.title(), [])); return roadmapState(); },
    // when an event happens, where that is not when it is told (ADR 137)
    'roadmap.happens': (/** @type {string} */ id, /** @type {string} */ how, /** @type {string | null} */ to) => { require('../core/storyOrder.cjs').set(need(), String(id), String(how || ''), to == null ? null : String(to)); return roadmapState(); },
    // a story moment marked while writing (ADR 166)
    'roadmap.moment': (/** @type {{ chapter: string, words: string, quote?: string }} */ o) => require('../core/storyMoment.cjs').mark(need(), String(o?.chapter), String(o?.words || ''), String(o?.quote || '')),
    // one lane of the timeline per faction or region (ADR 164)
    'roadmap.lanes': (/** @type {string} */ by) => { const n = need(); return require('../core/storyLanes.cjs').lanes(n, roadmap.normalize(n.load('roadmap.json', null)), by === 'place' ? 'place' : 'faction'); },
    'roadmap.settle': (/** @type {any} */ accept, /** @type {any} */ reject) => { const n = need(); const map = roadmap.settle(roadmap.normalize(n.load('roadmap.json', null)), { accept, reject }); n.store('roadmap.json', map); return roadmapState(); },
    'roadmap.ignore': (/** @type {string} */ id, /** @type {any} */ untilChapter) => { const n = need(); const map = roadmap.normalize(n.load('roadmap.json', null)); map.ignored = [...(map.ignored || []).filter(x => x.split('@')[0] !== id), untilChapter ? `${id}@${untilChapter}` : id]; n.store('roadmap.json', map); return roadmapState(); },
    'roadmap.map': (/** @type {any} */ paths) => jobs.start('map', async (/** @type {Job} */ job) => {
      const n = need();
      const list = paths?.length ? paths : roadmapState().unmapped;
      let i = 0;
      for (const p of list) {
        i++; job.setStage(`Mapping ${p.split('/').pop()} (${i} of ${list.length})`); job.progress = (i - 1) / list.length;
        const c = await pipeline.mapChapter(n, p, job);
        job.say(`${p.split('/').pop()}: ${c.newNodes} new nodes, ${c.newLinks} links proposed.`);
      }
      job.result = roadmapState();
    }).snapshot(),
    // style & voice
    // flags, names, rhythm and numbers of a text, in short parts (ADR 175)
    'style.look': (/** @type {string} */ text) => require('../core/styleLook.cjs').look(need(), String(text), templateLibrary),
    'style.checks': () => style.checks(need()),
    'style.feedback': (/** @type {string} */ checkId, /** @type {any} */ action, /** @type {string} */ excerpt, /** @type {any} */ forever = undefined) => { style.feedback(need(), checkId, action, excerpt, forever); return true; },
    'style.muted': () => style.muted(need()),
    'style.unmute': (/** @type {string} */ checkId, /** @type {string} */ text) => style.unmute(need(), checkId, text),
    'style.toggle': (/** @type {string} */ id, /** @type {boolean} */ on) => { style.toggle(need(), id, on); return style.checks(need()); },
    'style.reset': (/** @type {string | undefined} */ id = undefined) => { style.resetLearning(need(), id); return style.checks(need()); },
    'style.saveRule': (/** @type {string} */ rule) => { style.saveCustom(need(), rule); return style.checks(need()); },
    'style.removeRule': (/** @type {string} */ id) => { style.removeCustom(need(), id); return style.checks(need()); },
    // notes desk & muse
    'notes.desk': () => notes.desk(need()),
    'notes.send': (/** @type {string} */ text, /** @type {string} */ sid) => stream(sid, (/** @type {AbortSignal} */ signal) => notes.send(need(), text, { signal })),
    'notes.apply': (/** @type {string} */ id, /** @type {any} */ edited) => notes.applyProposal(need(), id, edited),
    'notes.skip': (/** @type {string} */ id) => notes.skipProposal(need(), id),
    'notes.clear': () => notes.clearDesk(need()),
    // words in the text of the whole novel (Ctrl+K, ADR 133); null: a newer search has begun
    'find.text': (/** @type {string} */ query) => { const mine = ++findNow; return require('../core/find.cjs').find(need(), query, { stale: () => mine !== findNow }); },
    // Search by meaning (ADR 146). `state` says what is missing: Ollama, the model, or the first reading of the novel.
    'find.meaning': async (/** @type {string} */ query) => {
      const m = require('../ai/meaningModel.cjs'), host = settings.get().ollamaHost, n = need();
      if (!ollama.isLocalHost(host)) return { state: 'remote' };   // the whole novel goes to this model: only to one on this PC
      if (!(await ollama.version(host))) return { state: 'off' };
      if (!m.installedIn(await ollama.tags(host))) return { state: 'model', model: m.MODEL, mb: m.MB };
      if (jobs.current?.status === 'running' && jobs.current.kind === 'meaning') return { state: 'reading' };
      const r = await require('../core/meaning.cjs').search(n, query, { dir: meaningDir(), model: m.MODEL, embed: m.embedder(host, { cpu: true }) });
      return { state: r.count ? 'found' : r.unread ? 'new' : 'empty', ...r };
    },
    'find.learn': () => jobs.start('meaning', async (/** @type {Job} */ job) => {
      const m = require('../ai/meaningModel.cjs'), host = settings.get().ollamaHost, n = need();
      job.setStage('Reading the novel for search by meaning');
      await require('../ai/residency.cjs').unloadAll(host);   // the card is free for a minute or two; the writer loads again when it is needed
      try {
        const r = await require('../core/meaning.cjs').learn(n, { dir: meaningDir(), model: m.MODEL, embed: m.embedder(host, { signal: job.signal }), signal: job.signal,
          onProgress: (done, all) => { job.progress = done / all; job.stage = `Reading the novel for search by meaning: ${done} of ${all} passages`; job.changed(); } });
        job.setStage(`Read ${r.read} passages. Search by meaning is ready.`);
      } finally { await m.release(host); }
    }).snapshot(),
  };
};
