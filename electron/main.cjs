// Inkwright main process: window, IPC, background jobs. Everything that touches files or the AI runs here.
const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, ClipboardItem, powerSaveBlocker, Menu, nativeTheme, screen, Notification, protocol } = require('electron');
const os = require('os');
const path = require('path');
const fs = require('fs');
const settings = require('./core/settings.cjs');
const windowState = require('./core/windowState.cjs');
const { Novel, createNovel, renameNovel } = require('./core/novel.cjs');
const { writeClipboard } = require('./core/clip.cjs');
const { sha } = require('./storage/atomic.cjs');
const lock = require('./storage/lock.cjs');
const { findConflictCopies } = require('./storage/conflicts.cjs');
const { Jobs } = require('./core/jobs.cjs');
const jobDock = require('./core/jobDock.cjs');
const hardware = require('./core/hardware.cjs');
const recommender = require('./core/recommender.cjs');
const RESOURCES = path.join(__dirname, '..', 'resources');
const claude = require('./ai/providers/claude.cjs');
const ollama = require('./ai/providers/ollama.cjs');
const llm = require('./ai/llm.cjs');
const guard = require('./ai/guard.cjs');
const { Firewall } = guard;
const replay = require('./ai/providers/replay.cjs');
const sample = require('./core/sample.cjs');
const appPage = require('./core/appPage.cjs');
const SAMPLE_RES = path.join(__dirname, '..', 'resources', 'sample-novel');
const planner = require('./core/planner.cjs');
const brainstorm = require('./core/brainstorm.cjs');
const brainstormDeps = require('./ai/brainstormDeps.cjs');
const reconcile = require('./core/reconcile.cjs');
const pipeline = require('./core/pipeline.cjs');
const roadmap = require('./core/roadmap.cjs');
const checks = require('./core/checks.cjs');
const catalog = require('./core/catalog.cjs');
const lint = require('./core/lint.cjs');
const style = require('./core/style.cjs');
const voice = require('./core/voice.cjs');
const notes = require('./core/notes.cjs');
const publish = require('./core/publish.cjs');
const release = require('./core/release.cjs');
const book = require('./core/book.cjs');

const DEV = !!process.env.INKWRIGHT_DEV;
let win = null;
let novel = null;
// claudeGuard reads the open novel's explicit chapters before every AI call (fails closed if it can't).
guard.setSource(() => (novel ? Firewall.forNovel(novel) : new Firewall()));
let watcher = null;
let blocker = null;
const streams = new Map();   // id -> AbortController for chat-style calls

const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };
// Every job update goes to the window (the job dock), to the taskbar button, and, when a job ends while Inkwright is
// in the background, to one Windows notification.
/** @type {{ main: any, background: any }} */
const lastJob = { main: null, background: null };
function jobChanged(snap) {
  send('job', snap);
  if (win && !win.isDestroyed()) {
    // the taskbar shows the main job while it runs, else a running download, else what just changed
    const running = [jobs.current, jobs.background].find(j => j && j.status === 'running');
    const t = jobDock.taskbarFor(running && running.id !== snap.id ? running.snapshot() : snap);
    win.setProgressBar(t.progress, { mode: /** @type {any} */ (t.mode) });
  }
  const lane = snap.lane === 'background' ? 'background' : 'main';
  if (lane === 'main' && snap.status !== 'running') summaries.ended();
  const n = jobDock.notificationFor(lastJob[lane], snap);
  lastJob[lane] = snap;
  if (n && Notification.isSupported() && !(win && !win.isDestroyed() && win.isFocused())) {
    const note = new Notification({ title: n.title, body: n.body, icon: path.join(__dirname, '..', 'resources', 'icon.png') });
    note.on('click', () => { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.focus(); } });
    note.show();
  }
}
const jobs = new Jobs(jobChanged);
const summaries = require('./core/laterSummaries.cjs').laterSummaries({ jobs, open: () => (quitting ? null : novel), start: (n, rel) => summarizeJob(n, rel) });
// E2E tests (test/e2e) start fake jobs through this; it only exists when the test runner sets INKWRIGHT_E2E.
if (process.env.INKWRIGHT_E2E) Object.assign(globalThis, { inkwrightTest: { jobs } });

function keepAwake(on) {
  if (on && blocker == null) blocker = powerSaveBlocker.start('prevent-app-suspension');
  if (!on && blocker != null) { powerSaveBlocker.stop(blocker); blocker = null; }
}

function need() { if (!novel) throw new Error('Open a novel first.'); return novel; }

// KoboldCpp run by Inkwright (ADR 036): the exe picked in Settings, else one already on this PC (E2E runs never look,
// so tests don't depend on the PC), else where Inkwright's own download goes.
/** @param {any} s */
function koboldExe(s) {
  const kr = require('./ai/koboldRun.cjs'); const userData = app.getPath('userData');
  return s.koboldExe || (process.env.INKWRIGHT_E2E ? null : kr.find({ userData })) || kr.defaultExe(userData);
}
/** Settings with the KoboldCpp exe filled in, for the writing pipelines. @param {any} s */
/** The plan the outline grows from: the Planner digest, else the brief, else the Story Bible. @param {any} n @param {any} setup */
function outlinePlan(n, setup) { return setup ? planner.digest(setup) : (n.readData('brief.md') || (n.exists('Story Bible.md') ? require('./core/canon.cjs').known(n.read('Story Bible.md')) : '')); }
/**
 * What the outline treats as canon besides the plan: the Story Bible and Series Planning as the author last saved them
 * (the plan digest alone missed their edits), and how many characters a prompt may use so a local model's context
 * never cuts off the start of it (about 3 characters a token, the answer's 6,000 tokens kept free).
 * @param {any} n @param {string} plan @param {'claude' | 'local'} via
 */
function outlineCanon(n, plan, via) {
  const docs = ['Story Bible.md', 'Series Planning.md'].filter(f => n.exists(f)).map(f => require('./core/canon.cjs').known(n.read(f))).filter(t => t.trim() && !plan.includes(t.trim().slice(0, 400)));
  const ctx = Number(settings.get().numCtx) || 16384;
  return { bible: docs.join('\n\n'), budget: via === 'claude' ? 400000 : Math.max(12000, (ctx - 6000 - 400) * 3) };
}
/** What is already written, for the outline: the log as Claude may see it, and the early chapters from the story memory. @param {any} n */
function outlineWritten(n) {
  return { written: require('./core/summary.cjs').forClaude(n, n.load('chapter-log.json', []) || []), earlier: require('./core/memory.cjs').older(n, require('./core/outline.cjs').RECENT) };
}
/** The Studio Inkwright started, so it closes only that one. @type {import('child_process').ChildProcess | null} */
let studioChild = null;
/** The character linked to Studio's Choices panel (14b). @type {ReturnType<typeof import('./studio/link.cjs').createLink> | null} */
let studioLink = null;
/** Who stands on Studio's stage, as Inkwright last sent it. @type {{ novel: any, ids: string[] } | null} */
let studioStage = null;
let studioShooting = false;
/** The pictures of a turntable that wait to become a video. @type {{ novel: any, name: string, temp: string, frames: number } | null} */
let studioTurn = null;
function studioClient() {
  const dir = settings.get().studioProject;
  if (!dir) throw new Error('Pick the Inkwright Studio project folder first.');
  // tests never talk to the author's real Studio
  const host = process.env.INKWRIGHT_E2E ? process.env.INKWRIGHT_STUDIO_HOST || 'http://127.0.0.1:9' : undefined;
  return require('./studio/bridge.cjs').createClient({ projectDir: dir, host });
}
/** The registered models Studio may import (ADR 061); a damaged registry sends none rather than blocking Show in Studio. */
function studioAssets() {
  try { return require('./studio/assets.cjs').forStudio(app.getPath('userData')); } catch { return []; }
}
/** What the Cast view shows about Studio: engine, project, whether Inkwright started it, whether the bridge answers. */
async function studioStatus() {
  const B = require('./studio/bridge.cjs');
  const s = settings.get();
  const engine = B.findEngine({ configured: s.studioEngine });
  const project = s.studioProject && B.findProject(s.studioProject) ? s.studioProject : '';
  /** @type {any} */ let bridge = null; let error = '';
  if (project) { try { bridge = await studioClient().ping(); } catch (e) { error = /** @type {Error} */ (e).message; } }
  return { engine, project, started: !!studioChild, bridge, error };
}
/** The shipped builder templates (ADR 049), read once on first use: they never change while the app runs. */
let templateLib = /** @type {any} */ (null);
/** The codex and the pages of the places in the story (ADR 085). The place itself is saved already, so a problem here is only told. @param {any} n */
function canonPlaces(n) {
  try { require('./world/canon.cjs').sync(n, templateLibrary()); } catch (e) { console.warn('[inkwright] The pages of your places were not updated:', /** @type {any} */ (e)?.code || 'error'); }
}
/** The path of the main character with its distances (ADR 084). */
async function pathView() {
  const n = need();
  return { ...await require('./world/travel.cjs').pathView(n, templateLibrary()), cast: require('./builders/sheets.cjs').list(n).filter((/** @type {any} */ s) => !s.draft).map((/** @type {any} */ s) => ({ id: s.id, name: s.name })) };
}
/** What the forms of the factions offer (ADR 083). @param {any} n */
function factionLists(n) {
  const lib = templateLibrary(), F = require('./world/factions.cjs').read(n);
  return { factions: F.factions, problem: F.problem, cast: require('./builders/sheets.cjs').list(n).filter((/** @type {any} */ s) => !s.draft).map((/** @type {any} */ s) => ({ id: s.id, name: s.name })),
    kinds: [...lib.polities.values(), ...lib.organizations.values()].map(x => ({ id: x.id, name: x.name, description: x.description || '' })),
    relations: [...lib.relations.values()].filter(r => r.between !== 'people' && r.id !== 'member').map(r => ({ id: r.id, name: r.name })),
    places: require('./world/store.cjs').list(n).nodes.map((/** @type {any} */ x) => ({ id: x.id, name: x.name })) };
}
function templateLibrary() { return (templateLib ??= require('./builders/templates.cjs').loadAll()); }
/** The Story Setup Wizard library (ADR 057), read once on first use, like the builder templates. */
let storySetupLib = /** @type {any} */ (null);
function storySetupLibrary() { return (storySetupLib ??= require('./core/storySetup.cjs').load()); }
/** The shipped library plus the author's own templates (shared by all novels, ADR 058). */
function setupLib() {
  const S = require('./core/storySetup.cjs');
  require('./core/blueprint.cjs').setUserDir(app.getPath('userData'));   // the planner's STORY BLUEPRINT section reads them too
  return S.withUser(storySetupLibrary(), S.loadUser(app.getPath('userData')).items);
}
function withKoboldExe(s) { return s.writerBackend === 'koboldcpp' ? { ...s, koboldExe: koboldExe(s) } : s; }

// Crash reports (M11, ADR 025): redacted, kept on this PC only; the author can look at them, copy them or delete them.
const crash = require('./core/crash.cjs');
const meaningDir = () => path.join(app.getPath('userData'), 'meaning');   // numbers for search by meaning (ADR 146)
const crashDir = () => path.join(app.getPath('userData'), 'crash-reports');
function recordCrash(kind, error) {
  try {
    const s = settings.get();
    const ctx = { home: os.homedir(), user: os.userInfo().username, novels: [novel?.root, s.novelsFolder, ...(s.recent || [])].filter(Boolean) };
    crash.save(crashDir(), crash.build({ kind, error, version: app.getVersion(), osRelease: os.release(), ctx }));
  } catch (e) { console.error('[inkwright] could not save a crash report:', e); }
}
// the monitor only watches: the app still behaves as before (Electron's error dialog), the report is just written first
process.on('uncaughtExceptionMonitor', e => recordCrash('main', e));
process.on('unhandledRejection', e => { console.error('[inkwright] unhandled rejection:', e); recordCrash('main', e); });
// The minor gate runs again before any text leaves the app (HANDOFF Part 4 P0 item 2, ADR 005). Only chapters marked
// explicit are checked; the helper is the local model, loaded alone.
const exportGate = (n, paths) => require('./ai/minorGate.cjs').exportCheck(n, paths, { helper: minorHelper() });
function minorHelper() {
  const s = settings.get();
  const model = s.helperModel || s.ollamaModel;
  const ask = require('./ai/minorGate.cjs').localHelper({ host: s.ollamaHost, model });
  return async (/** @type {string} */ t) => { await require('./ai/residency.cjs').ensureOnly(s.ollamaHost, model); return ask(t); };
}

// ---------- novel watching: files changed outside Inkwright (Claude agent, sync, another editor) ----------
const ownWrites = new Map();

/** Applies Claude agent review decisions; the open chapter and the file list reload afterwards. @param {(rv: any, n: any, o: any) => Promise<any>} fn */
async function decideAgent(fn) {
  const rv = require('./core/agentReview.cjs');
  const n = need();
  const before = new Map((rv.state(n)?.changes || []).map((/** @type {any} */ c) => [c.id, c.decision]));
  try { await fn(rv, n, { helper: minorHelper() }); } finally {
    const s = rv.state(n);
    const touched = (s?.changes || []).filter((/** @type {any} */ c) => c.decision === 'accepted' && before.get(c.id) === 'pending').map((/** @type {any} */ c) => c.path);
    for (const p of touched) ownWrites.set(p, Date.now());
    if (touched.length) send('files-changed', touched);
  }
  return rv.state(n);
}
function watch(n) {
  try { watcher?.close(); } catch { /* closed */ }
  watcher = null;
  let timer = null;
  const changed = new Set();
  try {
    watcher = fs.watch(n.root, { recursive: true }, (ev, file) => {
      if (!file) return;
      const rel = file.split(path.sep).join('/');
      if (rel.startsWith('.margin') || !/\.md$/i.test(rel) || rel.endsWith('.inkwright-tmp')) return;
      changed.add(rel);
      clearTimeout(timer);
      timer = setTimeout(() => {
        const list = [...changed]; changed.clear();
        for (const r of list) {
          if (ownWrites.has(r) && Date.now() - ownWrites.get(r) < 3000) continue;
          if (n.exists(r)) n.adoptExternal(r);
        }
        send('files-changed', list);
      }, 600);
    });
  } catch { /* watching is a convenience */ }
}

// ---------- "also open elsewhere" (HANDOFF 9.1, Part 14 #3): a lock file per app/computer, refreshed every 30 s ----------
let heartbeat = null;
let lockStarted = null;
let othersKey = '';
function holdLock(n) {
  releaseLock();
  lockStarted = new Date().toISOString();
  const beat = () => {
    try { lock.touch(n.dir, n.device, 'Inkwright', lockStarted); } catch { /* a lock is only a warning */ }
    const key = othersNow(n).map(lock.describe).sort().join('|');
    if (key !== othersKey) { othersKey = key; send('files-changed', []); }
  };
  othersKey = othersNow(n).map(lock.describe).sort().join('|');
  beat();
  heartbeat = setInterval(beat, lock.HEARTBEAT_MS);
}
function releaseLock() {
  clearInterval(heartbeat); heartbeat = null;
  if (novel) lock.release(novel.dir, novel.device);
}
function othersNow(n) { try { return lock.others(n.dir, n.device); } catch { return []; } }

function warnings(n) {
  /** @type {{ key: string, kind: string, text: string, path?: string }[]} */
  const out = othersNow(n).map(l => ({ key: `open:${l.device}`, kind: 'open-elsewhere',
    text: `This novel is also open in ${lock.describe(l)}. Both apps can save the same chapter: Inkwright never overwrites a change made there (your text goes to History as “Conflict”), but it is easiest to write in one app at a time.` }));
  const names = { dropbox: 'Dropbox', onedrive: 'OneDrive', 'icloud-or-drive': 'iCloud or Google Drive' };
  for (const c of findConflictCopies(n.allMarkdown())) {
    out.push({ key: `copy:${c.path}`, kind: 'sync-conflict', path: c.path,
      text: `“${c.path}” looks like a conflict copy made by ${names[c.service]}${c.original ? ` (the same chapter as “${c.original}”, changed on two computers)` : ''}. Compare the two and keep what you want; Inkwright doesn't merge or delete it for you.` });
  }
  return out;
}

/** The recent novels in the menu of the taskbar button (ADR 090). Only the installed app: tests and dev copies must not fill the author's menu. */
function refreshJumpList() {
  if (process.platform !== 'win32' || !app.isPackaged || process.env.INKWRIGHT_E2E) return;
  const j = require('./core/jumpList.cjs');
  try {
    const s = settings.get(), gone = j.removedFrom(app.getJumpListSettings().removedItems).filter(d => !(s.jumpHidden || []).some((/** @type {string} */ h) => j.same(h, d)));
    const hidden = [...(s.jumpHidden || []), ...gone].slice(-50);
    if (gone.length) settings.set({ jumpHidden: hidden });
    app.setJumpList(s.jumpList === false ? [] : j.categories({ recent: s.recent || [], hidden, exe: process.execPath, exists: d => fs.existsSync(d) }));
  } catch (e) { console.warn('[inkwright] the taskbar menu was not updated:', /** @type {Error} */ (e).message); }
}

function openNovel(dir) {
  if (!fs.existsSync(dir)) throw new Error('That folder no longer exists.');
  jobs.mayLeave(novel?.root, dir);
  releaseLock();
  novel = new Novel(dir);
  novel.ensure();
  holdLock(novel);
  // The tour's sample novel answers every AI call from recordings (offline, never the author's Claude plan).
  const isSample = sample.isSample(app.getPath('userData'), dir);
  replay.use(isSample ? path.join(SAMPLE_RES, 'recorded.json') : null);
  if (!isSample) {
    settings.addRecent(dir);
    const { same } = require('./core/jumpList.cjs'), hidden = settings.get().jumpHidden || [];
    if (hidden.some((/** @type {string} */ h) => same(h, dir))) settings.set({ jumpHidden: hidden.filter((/** @type {string} */ h) => !same(h, dir)) });   // opened again: it may come back
    refreshJumpList();
  }
  watch(novel);
  // Obsidian notes kept up to date (ADR 031): refreshed on open when the author turned it on
  if (novel.settings.storyNotes) try { require('./core/vault.cjs').exportNotes(novel); } catch (e) { console.warn('[inkwright] Story Notes not updated:', /** @type {Error} */ (e).message); }
  return info();
}

function info() {
  const n = need();
  const chapters = n.chapters().map(c => { const f = n.facts(c.path); return { ...c, words: f.words, title: f.title || c.name }; });
  const setup = n.load('setup.json', null);
  return {
    root: n.root, title: n.title(), chapters, references: n.references(), settings: n.settings,
    planning: setup ? { started: !!setup.started, done: !!setup.done, adopted: !!setup.adopted } : null,
    hasBible: n.exists('Story Bible.md') || !!n.readData('brief.md'),
    totalWords: chapters.reduce((a, c) => a + c.words, 0),
    wordsToday: n.wordsToday(), streak: n.streak(), dailyGoal: n.schedule().dailyGoal,
    warnings: warnings(n),
    mature: (() => { try { return guard.load(n).files; } catch { return {}; } })(),
  };
}

/** A Blueprint from the window, checked. @param {any} bp */
function validBlueprint(bp) {
  const r = require('./builders/schemas.cjs').Blueprint.safeParse(bp);
  if (!r.success) throw new Error('The story setup is not complete enough to preview yet.');
  return r.data;
}

function plannerState() {
  const n = need();
  const s = n.load('setup.json', null);
  if (!s) return null;
  return { setup: s, waiting: require('./core/accepted.cjs').list(n), summary: planner.summary(s), catalog: { fields: catalog.fields, lists: catalog.lists, topics: catalog.topicsFor(!!s.deep), cards: require('./core/storyCards.cjs').keys() } };
}

/** The plan can't change while the planning session thinks: its answer would write over it. */
function planFree() { if (jobs.current?.kind === 'plan' && jobs.current.status === 'running') throw new Error('The planning session is thinking. Wait until it has answered, then try again.'); }

/** What the story says about a text, for rewrites (ADR 130). @param {any} n */
const factsOf = n => (/** @type {string} */ text) => require('./core/director.cjs').factsFor(n, text);
/** How much of the author's documents the planner's model can take: everything for Claude, what fits beside the instructions and the answer for a model on this PC. @param {any} n */
function adoptRoom(n) {
  if (llm.backend() === 'claude') return {};
  const used = require('./ai/fitWindow.cjs').estTokens(planner.system(n.load('setup.json'))) + 3000 + 2000;
  return { room: Math.max(8000, Math.floor(((Number(settings.get().numCtx) || 16384) - used) * 3.4)) };
}
/** @param {string} action @param {Record<string, string> | null} [keep] values that stay exactly as given (a merged brainstorm entry) */
function plannerTurn(action, keep = null) {
  const n = need();
  return jobs.start('plan', async job => {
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
  return require('./core/recall.cjs').fit(lines.join('\n'), { room, focus, kinds: [...(t?.keys || []), ...(t?.lists || [])] }).text;
}
function brainstormContext(/** @type {any} */ n, topic = '', gap = false, focus = '') {
  const s = n.load('setup.json', null) || (gap ? { title: n.title() } : null);
  if (!s) throw new Error('Start planning first: the brainstorm answers the planning questions.');
  const lines = (s.lists ? planner.digest(s) : require('./builders/storyBible.cjs').facts(n)).split('\n').filter(l => l && !/^(Title|Spark):/.test(l));
  const b = require('./core/blueprint.cjs');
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
  return jobs.start('brainstorm', async job => {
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
    const r = await brainstorm.generate(q, deps);
    job.setStage('Marking ideas that break your canon…');
    const cards = await brainstorm.label(r.cards, deps.claude ? c.rules : decidedFor(c.rules.split('\n'), r.cards.map((/** @type {any} */ x) => `${x.title}. ${x.pitch}`).join('\n'), o.topic), deps.merger, c.setup.checks);
    job.result = mode === 'more' ? brainstorm.addRound(n, o.topic, o.id, cards, q.direction)
      : brainstorm.start(n, { ...q, cards, blind: !!o.blind, warnings: r.warnings });
    if (r.warnings.length) job.say(r.warnings.join(' '), 'warn');
  });
}
/** Voice Lab C2 (ADR 060): split a book into scenes and label them with the local helper; book text stays local. @param {string} sha */
function voiceLabClassifyJob(sha) {
  return jobs.start('voice-lab', async job => {
    const userData = app.getPath('userData');
    const scenes = require('./voice/scenes.cjs');
    const book = require('./voice/books.cjs').get(userData, sha);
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
  return jobs.start('voice-lab', async job => {
    const userData = app.getPath('userData');
    const pairs = require('./voice/pairs.cjs');
    const scenes = require('./voice/scenes.cjs');
    const store = require('./voice/books.cjs');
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
  return jobs.start('voice-training', async job => {
    const userData = app.getPath('userData');
    const train = require('./voice/train.cjs');
    const s = settings.get();
    const py = path.join(s.voiceLabRoot, 'venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
    job.setStage('Waiting for the graphics card…');
    const queue = require('./comfy/gpuQueue.cjs').queue();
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
  return jobs.start('voice-training', async job => {
    const userData = app.getPath('userData');
    const tr = require('./voice/train.cjs');
    const ev = require('./voice/evaluate.cjs');
    const run = tr.load(userData, id);
    if (!run?.adapter || run.status !== 'done') throw new Error('Train the voice to the end before testing it.');
    const s = settings.get();
    const py = path.join(s.voiceLabRoot, 'venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
    const script = path.join(path.dirname(tr.scriptPath(app)), 'evaluate.py');
    const runDir = path.join(tr.runsDir(userData), run.id);
    const rows = ev.evalRows(run.dataset.dir);
    if (!rows.length) throw new Error('This training data has no scenes kept aside for testing.');
    const meta = require('./voice/pairs.cjs').listDatasets(userData).find((/** @type {any} */ d) => d.id === run.dataset.id);
    const books = require('./voice/books.cjs');
    const bookTexts = (meta?.books || []).flatMap((/** @type {any} */ b) => books.get(userData, b.sha256).chapters.map((/** @type {any} */ c) => c.text));
    let baseline = ev.loadBaseline(run.dataset.dir);
    const gen = (/** @type {string} */ label, /** @type {string} */ adapter) => ev.generate({ python: py, script, spawn: require('child_process').spawn, signal: job.signal,
      dataset: run.dataset.dir, base: run.base.dir, ...(adapter ? { adapter } : {}), logFile: path.join(runDir, 'train.log'),
      onSample: (d, t) => { job.progress = t ? d / t : 0; job.setStage(`${label}: scene ${d} of ${t}…`); } });
    const queue = require('./comfy/gpuQueue.cjs').queue();
    job.setStage('Waiting for the graphics card…');
    const [b, v] = await queue.run('train', async () => [
      baseline ? null : await gen('The writer without the voice writes the test scenes', ''),
      await gen('The writer with the voice writes the test scenes', run.adapter),
    ]);
    for (const r of [b, v]) if (r && r.status !== 'done') throw new Error(r.status === 'stopped' ? 'Stopped.' : r.error);
    const model = s.helperModel || s.ollamaModel;
    const judge = model ? async (/** @type {any} */ q) => (await llm.complete({ guard: { purpose: 'voice-lab' }, via: 'local', model, system: q.system, prompt: q.prompt, schema: q.schema, temperature: 0, maxTokens: 20, signal: job.signal })).value : undefined;
    const references = ev.trainOriginals(run.dataset.dir);
    const names = new Map(require('./voice/scenes.cjs').sceneTypes().map(t => [t.id, t.name]));
    if (b) {
      job.setStage('Scoring the writer without the voice…');
      baseline = ev.saveBaseline(run.dataset.dir, await ev.score({ rows, samples: b.samples, bookTexts, references, judge, signal: job.signal, onJudge: (d, t) => job.setStage(`Blind judge, without the voice: ${d} of ${t}…`) }));
    }
    job.setStage('Scoring the voice…');
    const voice = await ev.score({ rows, samples: /** @type {any} */ (v).samples, bookTexts, references, judge, signal: job.signal, onJudge: (d, t) => job.setStage(`Blind judge, with the voice: ${d} of ${t}…`) });
    const verdict = ev.verdict(baseline, voice, require('./voice/stylo.cjs').profile(bookTexts.join('\n\n')), t => names.get(t) || t);
    const tried = tr.list(userData).filter((/** @type {any} */ r) => r.dataset.id === run.dataset.id && r.id !== run.id).map((/** @type {any} */ r) => r.settings);
    job.result = ev.saveEval(runDir, { voice, verdict, suggestions: verdict.success ? [] : ev.suggestNext(run.settings, tried) });
    job.say(verdict.summary);
  });
}
/** Voice Lab C7: converts an accepted run's adapter and saves it as a preset voice. @param {string} id @param {string} name */
function voicePresetJob(id, name) {
  return jobs.start('voice-lab', async job => {
    const userData = app.getPath('userData');
    const tr = require('./voice/train.cjs');
    const ev = require('./voice/evaluate.cjs');
    const preset = require('./voice/preset.cjs');
    const run = tr.load(userData, id);
    if (!run?.adapter || run.status !== 'done') throw new Error('Train the voice to the end first.');
    const runDir = path.join(tr.runsDir(userData), run.id);
    if (ev.loadReview(runDir).accepted !== true) throw new Error('Accept the voice in the side-by-side review first.');
    const evaluation = ev.loadEval(runDir);
    const meta = require('./voice/pairs.cjs').listDatasets(userData).find((/** @type {any} */ d) => d.id === run.dataset.id);
    const books = (meta?.books || []).map((/** @type {any} */ b) => ({ title: b.title, author: b.author, sha256: b.sha256 }));
    const title = name.trim() || `${books[0]?.title || 'Voice'} — ${run.base.name}`;
    const slug = preset.freeSlug(userData, title);
    const s = settings.get();
    const py = path.join(s.voiceLabRoot, 'venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
    job.setStage('Converting the voice for Ollama and KoboldCpp…');
    const gguf = await preset.convert({ python: py, llamaCpp: path.join(s.voiceLabRoot, 'llama.cpp'), base: run.base.dir, adapter: run.adapter,
      out: path.join(preset.voicesDir(userData), slug, 'adapter.gguf'), spawn: require('child_process').spawn, logFile: path.join(runDir, 'train.log'), signal: job.signal });
    const ollama = require('./ai/providers/ollama.cjs');
    const installed = (await ollama.tags(s.ollamaHost)).map(m => m.name);
    const from = preset.ollamaBaseFor(run.base.name, installed, s.ollamaModel);
    /** @type {string | null} */
    let ollamaModel = null;
    const notes = [];
    // Ollama 0.40 refuses adapters: an Ollama voice is a merged model, made on request ("Make an Ollama version")
    if (!from) notes.push(`Ollama has no model for ${run.base.name}.`);
    else if (s.writerBackend !== 'koboldcpp') notes.push('For Ollama, use “Make an Ollama version” on the preset (it takes a while).');
    const { modelKey } = require('./voice/trainSetup.cjs');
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
  return jobs.start('voice-lab', async job => {
    const userData = app.getPath('userData');
    const preset = require('./voice/preset.cjs');
    const tr = require('./voice/train.cjs');
    const p = preset.list(userData).find(x => x.id === slug);
    if (!p) throw new Error('That preset voice is not in the Voice Lab on this PC.');
    const run = tr.load(userData, p.runId);
    if (!run?.adapter || !fs.existsSync(run.adapter)) throw new Error('The training run behind this voice is gone, so there is nothing to merge. Train it again.');
    if (!fs.existsSync(run.base.dir)) throw new Error(`The base weights are missing (${run.base.dir}).`);
    const s = settings.get();
    const ollama = require('./ai/providers/ollama.cjs');
    const installed = (await ollama.tags(s.ollamaHost)).map(m => m.name);
    const name = `inkwright-voice-${slug}`;
    const py = path.join(s.voiceLabRoot, 'venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
    const r = await require('./voice/ollamaVoice.cjs').make({
      python: py, mergeScript: path.join(path.dirname(tr.scriptPath(app)), 'merge.py'), llamaCpp: path.join(s.voiceLabRoot, 'llama.cpp'),
      quantizeExe: require('./voice/ollamaVoice.cjs').findQuantize({ voiceLabRoot: s.voiceLabRoot, ollamaDir: ollamaInstallDir() }),
      base: run.base.dir, adapter: run.adapter, work: path.join(preset.voicesDir(userData), slug, 'ollama-work'), logFile: path.join(tr.runsDir(userData), run.id, 'train.log'),
      host: s.ollamaHost, name, from: preset.ollamaBaseFor(p.baseModel, installed, s.ollamaModel), request: ollama.request, spawn: require('child_process').spawn,
      signal: job.signal, onStage: m => job.setStage(m), onProgress: x => job.progress(x),
    });
    job.result = preset.update(userData, slug, { ollamaModel: r.model, ollamaQuant: r.quant });
    job.say(`The voice “${p.name}” is now in Ollama as ${r.model} (${r.quant}, ${(r.bytes / 1e9).toFixed(1)} GB).`, 'info');
  });
}
/** @param {string} topic @param {string} id @param {boolean} [youDecide] */
function brainstormMergeJob(topic, id, youDecide = false) {
  const n = need();
  return jobs.start('brainstorm', async job => {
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

function roadmapState() {
  const n = need();
  const map = roadmap.normalize(n.load('roadmap.json', null));
  const chapters = n.chapterPaths();
  /** @type {Map<string, string>} */
  const texts = new Map(), textOf = (/** @type {string} */ p) => { let t = texts.get(p); if (t === undefined) texts.set(p, t = n.read(p)); return t; };   // each chapter is asked for three times
  roadmap.autoPlace(map, chapters);
  const story = require('./core/storyOrder.cjs'), happens = story.load(n), order = story.arrange(map, chapters, happens);
  const issues = roadmap.check(map, chapters, textOf, roadmap.mentions(map, chapters, textOf, (c, key, make) => n.once(c, 'mentions', key, make)), n.settings, order);
  return { map, chapters, issues, happens, order, unmapped: roadmap.unmapped(map, chapters, textOf, c => n.once(c, 'sha', '', sha)), kinds: roadmap.KINDS, links: roadmap.LINKS };
}

function stream(id, fn) {
  const c = new AbortController();
  streams.set(id, c);
  return fn(c.signal, t => send('stream', { id, token: t })).finally(() => streams.delete(id));
}

async function printPDF(html, w, h, out) {
  const tmp = path.join(app.getPath('temp'), `inkwright-print-${Date.now()}.html`);
  fs.writeFileSync(tmp, html, 'utf8');
  const pw = new BrowserWindow({ show: false, webPreferences: { offscreen: true, javascript: false } });
  try {
    await pw.loadFile(tmp);
    const pdf = await pw.webContents.printToPDF({ pageSize: { width: w, height: h }, printBackground: true, preferCSSPageSize: true });   // margins come from the @page CSS (Electron has no marginType)
    fs.writeFileSync(out, pdf);
  } finally { pw.destroy(); try { fs.unlinkSync(tmp); } catch { /* gone */ } }
}

/** A picture for the book: a JPEG no larger than a page needs. @param {string} abs @param {number} [most] pixels on the long side */
function photo(abs, most = 1600) {
  const img = require('electron').nativeImage.createFromPath(abs), { width, height } = img.getSize();
  if (!width) throw new Error(`The picture ${path.basename(abs)} could not be read.`);
  const s = Math.min(1, most / Math.max(width, height));
  return { data: (s < 1 ? img.resize({ width: Math.round(width * s), height: Math.round(height * s), quality: 'best' }) : img).toJPEG(88), type: 'jpeg' };
}

async function saveDialog(title, defaultPath, filters) {
  const r = await dialog.showSaveDialog(win, { title, defaultPath, filters });
  return r.canceled ? null : r.filePath;
}

// ---------- the API the window calls ----------
// ---------- images (M8, ADR 015/016): ComfyUI on this PC, one GPU job at a time ----------
function comfyInstalls() {
  const c = require('./comfy/client.cjs');
  const s = settings.get();
  return c.detect({ folders: [s.comfyPath, ...c.commonFolders()].filter(Boolean) });
}
const comfyLog = () => path.join(app.getPath('userData'), 'logs', 'comfyui.log');
const comfyPidFile = () => path.join(app.getPath('userData'), 'comfyui.pid.json');
/** ComfyUI's address: the one in Settings, else this PC's. */
const comfyHost = () => settings.get().comfyHost || require('./comfy/client.cjs').DEFAULT;
/**
 * What every GPU job passes to the picture and clip code: the address, the GPU queue, cancel, stage and progress.
 * @param {any} job @param {string} base
 */
const gpuDeps = (job, base) => ({ base, queue: require('./comfy/gpuQueue.cjs').queue(), signal: job.signal, onStage: (/** @type {string} */ m) => job.setStage(m),
  onProgress: (/** @type {{ value: number, max: number }} */ p) => { job.progress = p.max ? p.value / p.max : 0; job.changed(); } });

async function comfyBase(/** @type {(m: string) => void} */ onStage) {
  const c = require('./comfy/client.cjs');
  const base = comfyHost();
  const p = await c.probe(base);
  if (p.running) return base;
  const inst = comfyInstalls()[0];
  if (!inst) throw new Error('ComfyUI was not found on this PC. Pick its folder in Settings › Images, or install ComfyUI Desktop from comfy.org.');
  return c.start(inst, { port: Number(new URL(base).port) || 8188, onStage, logFile: comfyLog(), pidFile: comfyPidFile() });
}

// ---------- covers (M9): rendered in a hidden offscreen window with the shipped fonts ----------
const FONT_DIR = path.join(RESOURCES, 'fonts');
const title3d = require('./core/title3d.cjs');
/** A picture as part of the cover page itself. @param {string} abs */
const pictureData = abs => `data:image/${/\.jpe?g$/i.test(abs) ? 'jpeg' : 'png'};base64,${fs.readFileSync(abs).toString('base64')}`;

/**
 * Loads cover HTML in a hidden offscreen window at its full size, waits for the fonts and a paint, runs `fn`.
 * Windows clamps even hidden windows to the screen's height, so the page size is set with Chromium's device
 * emulation instead, and `shot` captures through the same channel (capturePage only sees a screen's worth).
 * @template T @param {string} html @param {{ width: number, height: number }} size
 * @param {(w: BrowserWindow, shot: () => Promise<Buffer>) => Promise<T>} fn @returns {Promise<T>}
 */
async function coverWindow(html, { width, height }, fn) {
  const tmp = path.join(app.getPath('temp'), `inkwright-cover-${process.pid}-${Date.now()}.html`);
  fs.writeFileSync(tmp, html, 'utf8');
  const w = new BrowserWindow({ show: false, width, height, useContentSize: true, enableLargerThanScreen: true, webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  try {
    await w.loadFile(tmp);
    const dbg = w.webContents.debugger;
    dbg.attach('1.3');
    await dbg.sendCommand('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await w.webContents.executeJavaScript('document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))))');
    // a cover in the wrong lettering must never be saved quietly
    if (await w.webContents.executeJavaScript("[...document.fonts].some(f => f.status === 'error')")) throw new Error('The cover fonts could not be loaded. Nothing was saved. Install Inkwright again.');
    const shot = async () => Buffer.from((await dbg.sendCommand('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 }, captureBeyondViewport: true })).data, 'base64');
    return await fn(w, shot);
  } finally { w.destroy(); try { fs.unlinkSync(tmp); } catch { /* gone */ } }
}

/** The novel's own pictures of a character, newest first; none of somebody under 18 or without an age. @param {any} n @param {any} sheet @returns {any[]} */
function picturesOf(n, sheet) {
  if (!require('./studio/pictures.cjs').adult(sheet)) return [];
  const names = [sheet.name, ...(sheet.aliases || [])].map(x => String(x).toLowerCase());
  return require('./comfy/art.cjs').gallery(n).filter((/** @type {any} */ p) => ['portrait', 'studio'].includes(p.kind) && names.includes(String(p.character).toLowerCase()));
}

/**
 * A character's poster (ADR 120), drawn in the hidden window like a cover. @param {any} n @param {string} id @param {any} o the author's choices
 * @returns {Promise<{ png: Buffer, fits: boolean, sheet: any, from: any }>}
 */
async function posterOf(n, id, o) {
  const P = require('./core/poster.cjs'), S = require('./builders/sheets.cjs'), lib = templateLibrary(), sheet = S.get(n, String(id));
  if (!sheet) throw new Error('Save the character first.');
  const chapter = Number.isInteger(o?.chapter) ? o.chapter : null, from = o?.picture ? picturesOf(n, sheet).find(p => p.file === o.picture) : null;
  if (o?.picture && !from) throw new Error('This picture can’t be used for the poster. Pick another one.');
  const c = P.content(sheet, { show: Array.isArray(o?.show) ? o.show : [], chapter, line: o?.line, stats: S.resolve(n, sheet.id, chapter, lib).stats, race: S.raceLabel(sheet, lib), rank: S.rankName(n, sheet),
    traits: lib.traits, skills: new Map(require('./builders/skills.cjs').library(n, lib).skills.map((/** @type {any} */ k) => [k.id, k])) });
  const page = P.html(c, { look: String(o?.look || 'night'), art: from ? pictureData(n.abs(from.file)) : '', fontDir: FONT_DIR });
  return coverWindow(page, P.SIZE, async (w, shot) => { const fits = await w.webContents.executeJavaScript(P.FIT); return { png: await shot(), fits: fits === true, sheet, from }; });
}

/** Publishing v2 (ADR 021): tiers, buffer health, the Stub Planner and the compliance numbers. @param {any} n */
function releaseState(n) {
  const p = publish.plan(n);
  const tiers = p.schedule.tiers || [];
  const words = Object.fromEntries(p.planned.map(c => [c.path, c.words]));
  const chapters = n.chapters().map((/** @type {any} */ c) => ({ path: c.path, name: c.name, words: words[c.path] ?? n.facts(c.path).allWords }));
  const stub = { samplePct: 10, from: 1, to: chapters.length, title: n.title(), link: '', enrolled: '', ...(p.schedule.stub || {}) };
  const book = chapters.slice(Math.max(0, stub.from - 1), Math.max(0, stub.to || chapters.length));
  let explicit; try { explicit = guard.load(n).files || {}; } catch { explicit = Object.fromEntries(chapters.map(c => [c.path, 'sexual'])); }   // damaged flags: assume explicit
  let aiShare = 0; try { aiShare = require('./core/provenance.cjs').summary(n).book.aiShare || 0; } catch { /* no provenance yet */ }
  return {
    tiers: release.tiers(p.planned, tiers), tierSettings: tiers, health: release.health(p, tiers), notices: release.notices({ planned: p.planned, title: n.title() }, tiers),
    stub, stubPlan: release.stubPlan(book, { ...stub, enrolled: stub.enrolled || undefined }),
    compliance: release.compliance({ chapters, explicit, aiShare }), rules: release.rules(),
  };
}

/** A bake-off run as the window sees it: blind while judging, with standings once done. @param {any} r */
function imageBakeView(r) {
  const ib = require('./comfy/imageBakeoff.cjs');
  return { ...ib.blind(r), standings: r.done ? ib.standings(app.getPath('userData'), r) : null };
}

/**
 * A picture from the novel's Art folder cropped and sized for an A+ module. Selling the book is commercial use, so the
 * cover's license block applies (ADR 018). @param {any} n @param {{ module: string, file: string, focus: string }} o
 */
function aplusImage(n, o) {
  const { nativeImage } = require('electron');
  const ap = require('./core/aplus.cjs');
  const module = ap.MODULES.find(m => m.id === o?.module);
  if (!module) throw new Error('Pick an A+ module.');
  const art = require('./core/coverExport.cjs').coverArt(n, String(o.file || ''));
  if (!art) throw new Error('Pick a picture.');
  const src = nativeImage.createFromPath(art.abs);
  if (src.isEmpty()) throw new Error(`The picture ${art.rel} could not be read.`);
  const size = src.getSize();
  const focus = ['top', 'middle', 'bottom'].includes(o.focus) ? o.focus : 'middle';
  const img = src.crop(ap.cropRect(size, module, focus)).resize({ width: module.width, height: module.height, quality: 'best' });
  const warnings = ap.sourceWarnings(size, module, focus);
  if (art.rel === require('./core/coverExport.cjs').spec(n).art) warnings.push('This is your cover picture. KDP wants A+ pictures that aren’t already on the page, so pick another one.');
  return { img, module, warnings };
}

/** Style, license filter and the bake-off winner for the novel's images. @param {any} n @param {string} [style] */
function imageOpts(n, style) {
  const s = settings.get();
  const st = style || n.settings.imageStyle || s.imageStyle;
  return { style: st, monetizing: s.monetize !== false, prefer: s.imageModels?.[st] || '' };
}

/** Everything the Cover studio shows: the design, sizes for KDP, the art and its warnings. @param {any} n */
function coverState(n) {
  const ce = require('./core/coverExport.cjs');
  const cover = require('./core/cover.cjs');
  const spec = ce.spec(n);
  const words = book.selected(n).reduce((a, c) => a + require('./core/novel.cjs').words(n.read(c.path)), 0);
  const pages = Number(spec.pages) || ce.estimatePages(words, spec.trim);
  /** @type {any} */ let dims = null, sizeError = '', art = null, artError = '';
  try { dims = cover.paperback({ trim: spec.trim, pages, paper: spec.paper }); } catch (e) { sizeError = /** @type {Error} */ (e).message; }
  try { art = ce.coverArt(n, spec.art); } catch (e) { artError = /** @type {Error} */ (e).message; }
  const choices = require('./comfy/art.cjs').gallery(n).filter((/** @type {any} */ g) => g.kind === 'cover' || g.kind === 'moment').map((/** @type {any} */ g) => ({ file: g.file, kind: g.kind, license: g.license, model: g.model }));
  return { spec, pages, estimated: !Number(spec.pages), words, dims, sizeError, artError, warnings: ce.sharpness(art?.pixels, dims),
    art: art && { file: art.rel, pixels: art.pixels, model: art.sidecar?.model || '', license: art.sidecar?.license || '' },
    title3d: { looks: title3d.MATERIALS, blender: !!blenderExe(), ready: !!title3d.current(n, spec) },
    choices, trims: cover.TRIMS, papers: Object.keys(cover.PER_PAGE), series: seriesState(n) };
}

/** Blender for 3D titles: the author's choice or the newest one installed. In-app tests bring their own. */
function blenderExe() { return process.env.INKWRIGHT_E2E ? settings.get().blenderPath || '' : title3d.find({ picked: settings.get().blenderPath }); }

/** The rendered title as parts of a cover page; empty for flat lettering. @param {any} n @param {any} spec */
function solidTitle(n, spec) {
  const t = title3d.current(n, spec);
  return t ? { title3dUrl: pictureData(t.abs), title3dLines: t.lines, title3dShape: t.height / t.width } : {};
}
/** One character of the stat history. @param {string} who */
function statPerson(who) {
  const p = require('./core/statHistory.cjs').history(need().load('ledger.json', null)).find(x => x.name === who);
  if (!p) throw new Error(`The ledger has no numbers for ${who}.`);
  return p;
}
const NO_SOLID = 'The 3D title is not made yet for this title. Press “Make the 3D title”, or pick Flat lettering.';

/** The series look this book uses, the presets on this PC, and what this cover changed (ADR 026). @param {any} n */
function seriesState(n) {
  const series = require('./core/series.cjs');
  const profile = app.getPath('userData');
  const l = series.linked(profile, n);
  return { presets: series.list(profile).map(p => ({ id: p.id, name: p.name, series: p.series, books: p.books.length })),
    linked: l && { id: l.presetId, name: l.preset.name, missing: l.missing }, drift: series.drift(profile, n) };
}

/**
 * Renders the 1600 × 2560 eBook front and measures the title (size and contrast) for the thumbnail check.
 * The art goes in as a JPEG scaled to the cover, so the page can read its colours. @param {any} n @param {boolean} forExport
 */
async function renderEbookCover(n, forExport) {
  const { nativeImage } = require('electron');
  const ce = require('./core/coverExport.cjs');
  const layout = require('./core/coverLayout.cjs');
  const spec = ce.spec(n);
  const art = forExport ? ce.coverArt(n, spec.art) : (() => { try { return ce.coverArt(n, spec.art); } catch { return null; } })();
  let artUrl = '';
  if (art) {
    const img = nativeImage.createFromPath(art.abs);
    const sz = img.getSize();
    if (!sz.width) throw new Error(`The cover picture ${art.rel} could not be read.`);
    const s = Math.max(1600 / sz.width, 2560 / sz.height);
    artUrl = `data:image/jpeg;base64,${img.resize({ width: Math.ceil(sz.width * s), height: Math.ceil(sz.height * s), quality: 'best' }).toJPEG(92).toString('base64')}`;
  }
  return coverWindow(layout.front({ ...spec, artUrl, ...solidTitle(n, spec) }, { fontDir: FONT_DIR }), { width: 1600, height: 2560 }, async (w, shot) => {
    const m = await w.webContents.executeJavaScript(layout.MEASURE);
    const img = nativeImage.createFromBuffer(await shot());
    const sz = img.getSize();
    if (sz.width !== 1600 || sz.height !== 2560) throw new Error(`The cover rendered at ${sz.width} × ${sz.height} px instead of 1600 × 2560. Nothing was saved.`);
    const contrast = layout.contrast(m.ink || spec.titleColor || '#f6efe4', m.rgb);
    const dims = coverState(n).dims;
    return { jpeg: img.toJPEG(92), contrast, warnings: [...(spec.titleLook && !m.ink ? [NO_SOLID] : []), ...layout.thumbnailCheck({ titlePx: m.titlePx, contrast, solid: !!m.ink }), ...ce.sharpness(art?.pixels, dims)] };
  });
}

/**
 * The novel's preset voice as the writer can load it now (ADR 060, C8); a chosen voice that can't be used is said on
 * the job and the plain writer writes. @param {any} n @param {any} job
 */
function voiceFor(n, job) {
  const nv = require('./voice/novelVoice.cjs');
  const s = settings.get();
  const choice = nv.get(n);
  if (!choice.preset) return null;
  const r = nv.resolve(choice, require('./voice/preset.cjs').list(app.getPath('userData'), s.writerBackend === 'koboldcpp' ? s.koboldModel : s.ollamaModel), s);
  if (r.notice) job.say(r.notice, 'warn');
  return r.active ? r : null;
}
let findNow = 0;   // the newest text search; an older one stops
/** What the local writer works with: voice, reference books and the models from the settings. @param {any} n @param {any} job */
function draftWith(n, job) {
  const voice = voiceFor(n, job);
  const references = require('./library/service.cjs').forDraft(app.getPath('userData'), settings.get());
  const deps = require('./core/director.cjs').realDeps(withKoboldExe(settings.get()), {
    voice, references, craft: sceneNotes, signal: job.signal, onStage: m => job.setStage(m), onToken: t => job.token(t),
    // Context Inspector: the last 60 calls are kept with the novel (block names, tokens, reasons; no prose)
    onContext: c => { const log = [...n.load('inkwright/context-log.json', []), { ...c, at: new Date().toISOString() }].slice(-60); n.store('inkwright/context-log.json', log); },
    onSwap: sw => job.say(`Switched to the ${sw.role} model (${sw.model}) in ${(sw.ms / 1000).toFixed(1)} s`, 'info'),
  });
  return { voice, references, deps };
}
/** After a draft written with a preset voice: no copying from the source books (HANDOFF C.1), and the use is recorded. @param {any} n @param {any} job @param {any} voice @param {any} draft */
function afterVoiceDraft(n, job, voice, draft) {
  if (!voice || !draft?.voice) return;
  require('./voice/novelVoice.cjs').recordUse(n, { preset: voice.preset.id, name: voice.name, chapter: String(draft.title || '') });
  const books = require('./voice/books.cjs');
  const texts = (voice.preset.books || []).flatMap((/** @type {any} */ b) => { try { return books.get(app.getPath('userData'), b.sha256).chapters.map((/** @type {any} */ c) => c.text); } catch { return []; } });
  if (!texts.length) return;
  const o = require('./voice/stylo.cjs').overlap(String(draft.text || ''), texts);
  if (o.fail) job.say(`Careful: this draft repeats the voice's source book word for word (${o.longestRun} words in a row: “${o.example}…”). Rewrite that passage before you publish.`, 'warn');
}

/** After a draft written with reference passages (ADR 063): nothing may be copied from them. @param {any} job @param {any} refs @param {string} text */
function afterReferences(job, refs, text) {
  const o = refs?.copied(text);
  if (o) job.say(`Careful: this draft repeats a reference book word for word (${o.longestRun} words in a row${o.example ? `: “${o.example}…”` : ''}). Rewrite that passage before you publish.`, 'warn');
}
/** Scene notes that fit a question or chapter plan (ADR 063). @param {{ text: string, about?: string, names?: string[] }} o */
const sceneNotes = o => require('./library/service.cjs').craft(app.getPath('userData'), settings.get(), o);
/** The local model writes scene notes from the best passages. Book text only goes to a model on this PC. @param {number} count */
function refsNotesJob(count) {
  return jobs.start('refs-notes', async job => {
    const s = settings.get();
    const model = s.helperModel || s.ollamaModel;
    if (!model) throw new Error('Pick a helper model in Settings › AI first: a model on this PC writes the scene notes.');
    await llm.assertPrivate(s.ollamaHost, model).catch(() => { throw new Error(`Scene notes are only written by a model on this PC, because it reads your books. “${model}” isn't one, or Ollama isn't running.`); });
    const store = require('./library/store.cjs').open(app.getPath('userData'));
    try {
      job.setStage(`Studying scenes with ${model}…`);
      const r = await require('./library/notes.cjs').make(store, { count, signal: job.signal,
        onProgress: (d, t) => { job.progress = d / t; job.stage = `Studying scenes: ${d} of ${t}…`; job.changed(); },
        // straight to Ollama on this PC, without thinking: a thinking model would spend the budget before the answer
        helper: async q => {
          await require('./ai/residency.cjs').ensureOnly(s.ollamaHost, model, { signal: job.signal });
          return llm.parseJSON(await ollama.chat(s.ollamaHost, { model, think: false, signal: job.signal, format: q.schema, messages: [{ role: 'system', content: q.system }, { role: 'user', content: q.prompt }], options: { num_ctx: 8192, temperature: 0.3, num_predict: 600 } }));
        } });
      job.result = r;
      job.setStage(r.total ? `Made ${r.made} scene notes.${r.refused ? ` ${r.refused} were thrown away because they used names or wording from the book or said too little.` : ''}` : 'Every good passage has been studied already.');
    } finally { store.close(); }
  });
}
/** Claude looks up reader ratings on the web, from title and author only (ADR 063). @param {number} count */
function refsRatingsJob(count) {
  return jobs.start('refs-ratings', async job => {
    const store = require('./library/store.cjs').open(app.getPath('userData'));
    try {
      job.setStage('Looking up ratings…');
      const r = await require('./library/ratings.cjs').find(store, { count, signal: job.signal,
        lookup: q => require('./ai/providers/claude.cjs').search({ ...q, guard: { purpose: 'refs-ratings' } }),
        onProgress: (d, t) => { job.progress = d / t; job.stage = `Looking up ratings: ${d} of ${t}…`; job.changed(); } });
      job.result = r;
      job.setStage(r.total ? `Found ratings for ${r.found} of ${r.total} books or series.${r.failed ? ` ${r.failed} could not be looked up; try again later.` : ''}` : 'Every book has been looked up already.');
    } finally { store.close(); }
  });
}
/** Reads books into the reference library in the background lane. @param {any[]} files */
function refsImportJob(files) {
  return jobs.start('refs', async job => {
    job.setStage(`Reading ${files.length} book(s)…`);
    const r = await require('./library/service.cjs').importFiles(app.getPath('userData'), files, { signal: job.signal,
      onProgress: (d, t) => { job.progress = d / t; job.stage = `Reading books: ${d} of ${t}…`; job.changed(); } });
    for (const f of r.failed.slice(0, 20)) job.say(`${f.name}: ${f.error}`, 'warn');
    job.result = r;
    job.setStage(`Added ${r.added} book(s) with ${r.passages} passages.${r.known ? ` ${r.known} were already there.` : ''}${r.failed.length ? ` ${r.failed.length} could not be read.` : ''}`);
  });
}

/** Runs (or resumes) the overnight run of this novel as the background job. @param {any} n */
function nightJob(n) {
  return jobs.start('overnight', async job => {
    settings.set({ overnightNovel: n.root });   // a crash or restart before the end: the next start resumes it
    const voice = voiceFor(n, job);
    const references = require('./library/service.cjs').forDraft(app.getPath('userData'), settings.get());
    const director = require('./core/director.cjs');
    const depsFor = (/** @type {any} */ s) => director.realDeps(withKoboldExe(s), {
      voice, references, craft: sceneNotes, signal: job.signal, onToken: t => job.token(t),
      onSwap: sw => job.say(`Switched to the ${sw.role} model (${sw.model}) in ${(sw.ms / 1000).toFixed(1)} s`, 'info'),
    });
    const deps = depsFor(settings.get());
    try {
      const r = await require('./core/overnight.cjs').run(n, { draft: deps,
        waitLimit: e => job.waitLimit(e, { local: true }), localDirector: () => depsFor(director.localDirectorSettings(settings.get())), onLimit: settings.get().claudeLimit,
        temperature: hardware.gpuTemperature, signal: job.signal, onStage: m => job.setStage(m),
        onChapter: d => { if (voice || references) { const sd = require('./core/staging.cjs').get(n, d.draftId); const text = sd ? sd.scenes.map((/** @type {any} */ s) => s.beats.map((/** @type {any} */ b) => b.text).join('')).join('\n\n') : ''; if (voice) afterVoiceDraft(n, job, voice, sd && { ...sd, text }); afterReferences(job, references, text); } job.say(`Chapter ready for review: “${d.title}”`, 'headline'); },
        // then the queued clips (ADR 022): ComfyUI takes the card after the writer is unloaded by the GPU queue
        clips: async ({ beforeEach }) => require('./comfy/video.cjs').runQueue(n, {
          ...gpuDeps(job, await comfyBase(m => job.setStage(m))), beforeEach,
        }) });
      job.result = { done: r.done.length, chapters: r.chapters };
      settings.set({ overnightNovel: '' });
    } catch (e) {
      if (!(job.signal.aborted && job.signal.reason === 'quit') && !/** @type {any} */ (e).fatal) settings.set({ overnightNovel: '' });
      throw e;
    }
  });
}

/** Runs the local helper's chapter summary as a background job. @param {any} n @param {string} rel */
function summarizeJob(n, rel) {
  return jobs.start('summary', async job => {
    const s = settings.get();
    job.setStage('Writing a private summary of the chapter with the local helper');
    const sum = require('./core/summary.cjs');
    const model = s.helperModel || s.ollamaModel;
    await require('./ai/residency.cjs').ensureOnly(s.ollamaHost, model, { onStage: m => job.setStage(m), signal: job.signal });
    job.result = await sum.summarizeChapter(n, rel, { summarize: sum.localSummarizer({ host: s.ollamaHost, model, signal: job.signal }) });
    job.setStage(job.result.source === 'local' ? 'Chapter summary saved (written on this PC).' : 'The summary quoted the explicit chapter, so it was withheld.');
    // Story memory (ADR 039): a chapter that closes an arc, or changes one, updates the arc and book summaries too.
    // Only what changed is redone; a failure here keeps the chapter summary.
    try {
      const mem = require('./core/memory.cjs');
      const r = await mem.refresh(n, { summarize: mem.localSummarizer({ host: s.ollamaHost, model, signal: job.signal }), signal: job.signal, onStage: m => job.setStage(m) });
      if (r.written) job.setStage(`Chapter summary saved; story memory updated (${r.written} summar${r.written === 1 ? 'y' : 'ies'}).`);
    } catch (e) { console.warn('[inkwright] story memory not updated:', /** @type {any} */ (e)?.message || e); }
  });
}

/** Brings the arc and book summaries up to date with the local helper (ADR 039). @param {any} n */
function memoryJob(n) {
  return jobs.start('memory', async job => {
    const s = settings.get();
    const model = s.helperModel || s.ollamaModel;
    const mem = require('./core/memory.cjs');
    job.setStage('Checking which story summaries are out of date');
    await require('./ai/residency.cjs').ensureOnly(s.ollamaHost, model, { onStage: m => job.setStage(m), signal: job.signal });
    job.result = await mem.refresh(n, { summarize: mem.localSummarizer({ host: s.ollamaHost, model, signal: job.signal }), signal: job.signal, onStage: m => job.setStage(m) });
    job.setStage(job.result.written ? `Story memory updated: ${job.result.written} summar${job.result.written === 1 ? 'y' : 'ies'} written on this PC.` : 'Story memory is already up to date.');
  });
}

const api = {
  // app & AI
  'app.version': () => app.getVersion(),
  // Help pages (HANDOFF 16.3): Markdown shipped in resources/help. Only plain page names, never a path.
  'help.page': id => {
    if (!/^[a-z][a-z-]*$/.test(String(id))) throw new Error('Unknown help page.');
    const f = path.join(__dirname, '..', 'resources', 'help', `${id}.md`);
    if (!fs.existsSync(f)) throw new Error(`There is no help page called "${id}".`);
    return fs.readFileSync(f, 'utf8');
  },
  'crash.list': () => crash.list(crashDir()),
  'crash.text': id => { const r = crash.list(crashDir()).find(x => x.id === id); return r ? crash.shareText(r) : null; },
  'crash.copy': id => { const r = crash.list(crashDir()).find(x => x.id === id); if (r) clipboard.writeText(crash.shareText(r)); return !!r; },
  'crash.clear': () => { crash.clear(crashDir()); return []; },
  // errors in the window: the message and stack only, redacted like the others
  'crash.report': e => { recordCrash('window', { name: String(e?.name || ''), message: String(e?.message || 'error'), stack: String(e?.stack || '') }); return true; },
  'settings.get': () => settings.get(),
  'settings.set': patch => { const s = settings.set(patch); if (patch && 'jumpList' in patch) refreshJumpList(); return s; },
  // Title bar, menus and scrollbars follow the app's theme ('system' = follow Windows).
  'window.zoom': factor => { const f = Math.min(2, Math.max(0.75, Number(factor) || 1)); win?.webContents.setZoomFactor(f); return f; },
  'window.theme': (source, shown) => {
    if (['system', 'light', 'dark'].includes(source)) nativeTheme.themeSource = source;
    if (win && !win.isDestroyed() && ['light', 'sepia', 'dark'].includes(shown)) win.setTitleBarOverlay(windowState.overlayFor(shown, MICA));
    return nativeTheme.shouldUseDarkColors;
  },
  'window.fullscreen': on => { if (win && !win.isDestroyed()) win.setFullScreen(!!on); return !!on; },
  'hardware.detect': async () => { const hw = await hardware.detect(); return { ...hw, advice: hardware.adviceFor(hw) }; },
  'window.info': () => ({ mica: MICA, titleBar: windowState.TITLE_BAR }),
  'window.title': title => { if (win && !win.isDestroyed()) win.setTitle(String(title || 'Inkwright').slice(0, 200)); return true; },
  'ai.status': () => llm.status(),
  // first-start check (ADR 030): reads only; installs one program from the fixed list when the author clicks
  'setup.check': async () => {
    const sc = require('./core/setupCheck.cjs');
    if (process.env.INKWRIGHT_E2E) return sc.check(JSON.parse(process.env.INKWRIGHT_SETUP_FACTS || '{}'));   // tests never probe the real PC
    const hw = await hardware.detect();
    const c = require('./comfy/client.cjs');
    const [st, winget, probe] = await Promise.all([llm.status(), sc.hasWinget(), c.probe(comfyHost()).catch(() => ({ running: false }))]);
    const inst = comfyInstalls()[0];
    let imageModels = inst ? sc.imageModelsIn(inst.root) : [];
    if (probe.running) {
      try { const m = await c.models(comfyHost()); const art = require('./comfy/art.cjs'); imageModels = [...new Set(Object.keys(art.STYLES).flatMap(st => art.runnable(m, { style: st, monetizing: false }).map((/** @type {any} */ x) => x.title)))]; } catch { /* keep the folder scan */ }
    }
    return sc.check({ hw, advice: hardware.adviceFor(hw), winget, claude: st.claude,
      ollama: { running: st.ollama.running, installed: st.ollama.running || sc.ollamaInstalled(), models: st.ollama.models },
      comfy: { installed: !!inst || probe.running, root: inst?.root || comfyHost(), imageModels } });
  },
  'setup.install': (/** @type {string} */ id) => jobs.start('setup', async job => {
    const sc = require('./core/setupCheck.cjs');
    const runner = /** @type {any} */ (globalThis).inkwrightTest?.setupRunner || sc.run;
    job.result = await sc.install(id, { runner, onStage: m => job.setStage(m) });
    job.setStage(`${job.result.title} is installed.`);
  }).snapshot(),
  'claude.login': () => { claude.login(); return true; },
  'ollama.start': () => ollama.ensureRunning(),
  'kobold.status': async () => {
    const k = require('./ai/providers/koboldcpp.cjs'); const kr = require('./ai/koboldRun.cjs');
    const s = settings.get(); const host = s.koboldHost;
    const st = await kr.shared().state(host);
    const exe = koboldExe(s);
    // the models next to the author's own koboldcpp.exe first, then the ones Ollama has
    return { host, version: st.version, state: st.state, model: st.version ? await k.model(host) : null, exe, installed: fs.existsSync(exe), models: [...kr.ggufNear(exe), ...kr.ollamaModels()] };
  },
  'kobold.release': () => require('./ai/koboldRun.cjs').latest(),
  'kobold.install': (/** @type {'cuda' | 'vulkan'} */ variant) => jobs.start('download', async job => {
    const kr = require('./ai/koboldRun.cjs');
    job.setStage('Finding the newest KoboldCpp on GitHub');
    const r = await kr.install(app.getPath('userData'), { variant: variant === 'vulkan' ? 'vulkan' : 'cuda', signal: job.signal,
      onProgress: (d, t) => { job.progress = t ? d / t : 0; job.stage = `Downloading KoboldCpp: ${(d / 1e6).toFixed(0)} of ${(t / 1e6).toFixed(0)} MB`; job.changed(); } });
    settings.set({ koboldExe: r.exe, koboldGpu: variant === 'vulkan' ? 'vulkan' : 'cuda' });
    job.result = r;
    job.setStage(`KoboldCpp ${r.version} is installed.`);
  }).snapshot(),
  'kobold.start': () => jobs.start('kobold', async job => {
    const s = settings.get(); const kr = require('./ai/koboldRun.cjs');
    if (s.ollamaHost) { const gone = await require('./ai/residency.cjs').unloadAll(s.ollamaHost).catch(() => []); if (gone.length) job.say(`Unloaded ${gone.join(', ')} from Ollama to make room`); }
    const r = await kr.shared().ensure({ exe: koboldExe(s), model: s.koboldModel, host: s.koboldHost, contextsize: Number(s.koboldContext) || 16384, gpu: s.koboldGpu || 'cuda', onStage: m => job.setStage(m), signal: job.signal });
    job.result = r;
    job.setStage(r.external ? 'A KoboldCpp you started yourself is already running.' : `KoboldCpp is running (loaded in ${(r.ms / 1000).toFixed(0)} s).`);
  }).snapshot(),
  'kobold.stop': () => require('./ai/koboldRun.cjs').shared().stop(settings.get().koboldHost),
  // Reading aloud with Kokoro (ADR 147). `ready`: it can speak now or after starting.
  'voice.state': async () => {
    const v = require('./ai/speaker.cjs'), s = settings.get(), model = fs.existsSync(v.fileIn(app.getPath('userData'))), kobold = fs.existsSync(koboldExe(s));
    return { ready: (model && kobold) || await v.shared().running(s.voiceHost), model, kobold, mb: v.FILE.mb, voices: v.VOICES };
  },
  'voice.get': () => jobs.start('download', async job => {
    const v = require('./ai/speaker.cjs');
    job.setStage('Downloading the voice');
    await require('./comfy/download.cjs').downloadFile({ ...v.FILE, dest: v.fileIn(app.getPath('userData')) }, { signal: job.signal,
      onProgress: (d, t) => { job.progress = t ? d / t : 0; job.stage = `Downloading the voice: ${(d / 1e6).toFixed(0)} of ${(t / 1e6).toFixed(0)} MB`; job.changed(); } });
    job.setStage('The voice is ready.');
  }).snapshot(),
  'voice.say': (/** @type {string} */ text, /** @type {string} */ voice) => {
    const v = require('./ai/speaker.cjs'), s = settings.get();
    return v.shared().say(String(text).slice(0, 5000), { exe: koboldExe(s), model: v.fileIn(app.getPath('userData')), host: s.voiceHost, voice: String(voice) });
  },
  'dialog.file': async (/** @type {string} */ title, /** @type {string[]} */ exts) => { const r = await dialog.showOpenDialog(win, { title, properties: ['openFile'], filters: exts?.length ? [{ name: 'Files', extensions: exts }] : [] }); return r.canceled ? null : r.filePaths[0]; },
  // Frees the graphics card: unloads every model Ollama has in memory (keep_alive 0).
  'ollama.unloadAll': () => require('./ai/residency.cjs').unloadAll(settings.get().ollamaHost),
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
  'bakeoff.cards': () => require('./core/bakeoff.cjs').cards(RESOURCES).cards.map((/** @type {any} */ c) => ({ id: c.id, card: c.card, mood: c.mood })),
  'bakeoff.current': () => { const bo = require('./core/bakeoff.cjs'); const r = bo.latest(app.getPath('userData')); return r ? { ...bo.blind(r), standings: r.done ? bo.standings(app.getPath('userData'), r) : null } : null; },
  'bakeoff.start': (/** @type {{ cardId?: string, card?: string, models: string[], samples?: number }} */ o) => jobs.start('bakeoff', async job => {
    const bo = require('./core/bakeoff.cjs');
    const host = settings.get().ollamaHost;
    const r = await bo.run(app.getPath('userData'), o, {
      resources: RESOURCES, signal: job.signal, onStage: m => job.setStage(m),
      ensure: m => require('./ai/residency.cjs').ensureOnly(host, m, { onStage: x => job.setStage(x), signal: job.signal }),
      generate: async g => (await ollama.generate(host, { model: g.model, prompt: g.prompt, options: g.options, signal: g.signal, onToken: t => job.token(t) })).text,
    });
    job.result = bo.blind(r);
    job.setStage(`Bake-off ready: ${r.pairs.length} pairs to read.`);
  }).snapshot(),
  'bakeoff.vote': (/** @type {string} */ id, /** @type {number} */ i, /** @type {'a'|'b'|'tie'} */ pick) => {
    const bo = require('./core/bakeoff.cjs');
    const r = bo.vote(app.getPath('userData'), id, i, pick);
    return { ...bo.blind(r), standings: r.done ? bo.standings(app.getPath('userData'), r) : null };
  },
  // Blind comparisons of settings (ADR 068): the same scene with a setting on and off, read without knowing which.
  'compare.current': () => require('./core/compare.cjs').current(app.getPath('userData')),
  'compare.start': (/** @type {{ topic: string, pairs?: number, claude?: boolean }} */ o) => jobs.start('compare', async job => {
    const c = require('./core/compare.cjs'), dir = app.getPath('userData');
    if (c.current(dir).open) throw new Error('Read the open comparison first, or throw it away.');
    const deps = await require('./ai/compareDeps.cjs').make(o.topic, { settings: settings.get(), userData: dir, resources: RESOURCES, claude: !!o.claude, signal: job.signal, onStage: m => job.setStage(m) });   // the text is never streamed: its order would tell which side is which
    const r = await c.run(dir, o, { ...deps, resources: RESOURCES, signal: job.signal, onStage: m => job.setStage(m) });
    job.setStage(`Ready: ${r.pairs.length} pairs to read.`);
  }).snapshot(),
  'compare.vote': (/** @type {string} */ id, /** @type {number} */ i, /** @type {'a'|'b'|'tie'} */ pick) => { const c = require('./core/compare.cjs'), dir = app.getPath('userData'); c.vote(dir, id, i, pick); return c.current(dir); },
  'compare.drop': (/** @type {string} */ id) => { const c = require('./core/compare.cjs'), dir = app.getPath('userData'); c.drop(dir, id); return c.current(dir); },
  'bakeoff.patch': (/** @type {string} */ model) => require('./core/bakeoff.cjs').winnerPatch(model, recommender.load(RESOURCES, app.getPath('userData'))),
  /** Downloads a model; afterwards it becomes the writer, or the settings in `patch` apply (a helper, a sampler preset). */
  'ollama.pull': (/** @type {string} */ model, /** @type {Record<string, any> | undefined} */ patch) => jobs.start('download', async job => {
    job.setStage(`Downloading ${model}`);
    await ollama.pull(settings.get().ollamaHost, model, { signal: job.signal, onProgress: ({ status: st, completed: done, total }) => { job.progress = total ? done / total : 0; job.stage = `${st}${total ? ` ${Math.round((done / total) * 100)}%` : ''}`; job.changed(); } });
    settings.set(patch && typeof patch === 'object' ? patch : { ollamaModel: model });
  }).snapshot(),
  'shell.open': url => { if (/^https?:\/\//.test(url)) shell.openExternal(url); },
  'shell.reveal': rel => shell.showItemInFolder(rel ? need().abs(rel) : need().root),
  'dialog.folder': async title => { const r = await dialog.showOpenDialog(win, { title, properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; },
  'dialog.files': async (title, exts) => { const r = await dialog.showOpenDialog(win, { title, properties: ['openFile', 'multiSelections'], filters: exts ? [{ name: 'Files', extensions: exts }] : [] }); return r.canceled ? [] : r.filePaths; },
  'clipboard.write': (text, html) => writeClipboard(clipboard, ClipboardItem, { text, html }),

  // library
  'library.list': () => {
    const s = settings.get();
    const seen = new Set();
    const out = [];
    const add = (dir, recent) => {
      const k = path.resolve(dir).toLowerCase();
      if (seen.has(k) || !fs.existsSync(dir)) return;
      seen.add(k);
      const n = new Novel(dir);
      const ch = n.chapters();
      let mtime = 0; try { mtime = fs.statSync(dir).mtimeMs; } catch { /* none */ }
      out.push({ root: dir, title: n.title(), chapters: ch.length, recent, mtime, planned: !!n.load('setup.json', null)?.done });
    };
    for (const r of s.recent || []) add(r, true);
    try { for (const d of fs.readdirSync(s.novelsFolder, { withFileTypes: true })) if (d.isDirectory() && !d.name.startsWith('.')) add(path.join(s.novelsFolder, d.name), false); } catch { /* no folder yet */ }
    return out;
  },
  'library.create': ({ title, spark, deep, parent, setup }) => {
    const dir = parent || settings.get().novelsFolder;
    fs.mkdirSync(dir, { recursive: true });
    // No title yet: "Untitled novel", "Untitled novel 2", … (rename the folder any time).
    if (!String(title || '').trim()) {
      title = 'Untitled novel';
      for (let i = 2; fs.existsSync(path.join(dir, title)); i++) title = `Untitled novel ${i}`;
    }
    const n = createNovel(dir, title.trim());
    if (setup) {
      // the Story Setup Wizard comes first: no planning session yet, the idea waits in a new Blueprint (ADR 057)
      const b = require('./core/blueprint.cjs');
      b.save(n, { ...b.fresh(setupLib()), spark: String(spark || ''), ...(deep ? { deep: true } : {}) }, setupLib());   // a ticked "complete series" counts as the author's choice
    } else n.store('setup.json', planner.fresh(title, { spark: spark || '', deep: !!deep }));
    return openNovel(n.root);
  },
  'library.open': dir => openNovel(dir),
  'library.asked': () => { const dir = require('./core/jumpList.cjs').known(askedNovel, settings.get().recent); askedNovel = ''; return dir; },
  // A new title, any time (the folder follows when it was named after the old title). An open novel is closed for the
  // move and opened again; not while a task works on it, because the task holds paths into the old folder.
  'library.rename': (dir, title) => {
    const abs = path.resolve(dir);
    if (sample.isSample(app.getPath('userData'), abs)) throw new Error('The tour’s sample novel can’t be renamed.');
    const isOpen = !!novel && path.resolve(novel.root) === abs;
    if (isOpen && jobs.current?.status === 'running') throw new Error('A task is still working on this novel. Wait for it or stop it, then rename.');
    if (isOpen) { releaseLock(); try { watcher?.close(); } catch { /* closed */ } novel = null; }
    let r;
    try { r = renameNovel(abs, title); } finally { if (isOpen && !r) openNovel(abs); }
    try { recovery.moveNovel(app.getPath('userData'), abs, r.root); } catch { /* locked: the copies stay under the old folder */ }
    try { require('./core/meaning.cjs').move(meaningDir(), abs, r.root); } catch { /* in use: the novel is read again */ }
    const s = new Novel(r.root).load('setup.json', null);
    // the plan's documents carry the title in their headings
    if (s?.started) planner.writeDocs(new Novel(r.root), s, { summary: 'New title' });
    if (r.folderRenamed) settings.set({ recent: (settings.get().recent || []).map(x => path.resolve(x) === abs ? r.root : x) });
    return { ...r, info: isOpen ? openNovel(r.root) : null };
  },
  // "Take the tour": a fresh copy of the sample novel in the app's data folder, never in the author's Novels folder.
  'tour.start': () => { jobs.mayLeave(novel?.root); return openNovel(sample.reset(app.getPath('userData'), SAMPLE_RES)); },
  'library.forget': dir => { settings.set({ recent: (settings.get().recent || []).filter(r => r !== dir) }); refreshJumpList(); return true; },
  // Deleting moves the whole novel folder to the Recycle Bin (restorable), and only folders that are novels.
  'library.trash': async dir => {
    const abs = path.resolve(dir);
    const isNovel = fs.existsSync(path.join(abs, '.margin')) || fs.existsSync(path.join(abs, 'Chapters')) || fs.existsSync(path.join(abs, 'Story Bible.md'));
    if (!isNovel) throw new Error('That folder doesn’t look like a novel, so it was not deleted.');
    if (path.resolve(settings.get().novelsFolder || '') === abs) throw new Error('That is the novels folder itself, not a novel.');
    if (novel && path.resolve(novel.root) === abs) { jobs.mayLeave(novel.root); novel = null; try { watcher?.close(); } catch { /* closed */ } }
    await shell.trashItem(abs);
    settings.set({ recent: (settings.get().recent || []).filter(r => path.resolve(r) !== abs) });
    return true;
  },
  'update.state': () => updateState,
  'update.check': () => checkForUpdates(true),
  // The installer closes Inkwright, so the open page is saved before it starts (ADR 064).
  'update.install': async () => { if (updateState.state === 'ready') { await savePageFirst(); jobs.cancelAll('quit'); claude.killAll(); require('./comfy/client.cjs').stopAll(); setTimeout(() => { const fake = /** @type {any} */ (globalThis).inkwrightTest?.install; if (fake) fake(); else require('electron-updater').autoUpdater.quitAndInstall(); }, 300); } return true; },
  'library.close': () => { jobs.mayLeave(novel?.root); releaseLock(); novel = null; replay.use(null); try { watcher?.close(); } catch { /* closed */ } return true; },

  // novel & chapters
  'novel.info': () => info(),
  'novel.read': rel => need().read(rel),
  // The editor loads a chapter with its hash and saves with that hash, so a change made meanwhile in Margin, by sync
  // or by the agent is never overwritten (FS_CONFLICT: the author's text is kept in History). Returns the new hash.
  'novel.load': rel => { const text = need().read(rel); return { text, hash: sha(text) }; },
  // Recovery copies (ADR 064): typed text that is not saved yet, kept in Inkwright's own folder until it is.
  'recovery.keep': (/** @type {string} */ rel, /** @type {string} */ text, /** @type {string} */ baseHash) => { recovery.keep(app.getPath('userData'), need().root, rel, text, baseHash); return true; },
  'recovery.offer': (/** @type {string} */ rel) => { const n = need(); return recovery.offer(app.getPath('userData'), n.root, rel, n.read(rel)); },
  'recovery.restore': (/** @type {string} */ rel, /** @type {string} */ id) => {
    const n = need(), dir = app.getPath('userData');
    const c = recovery.take(dir, n.root, rel, id);
    ownWrites.set(rel, Date.now());
    try { n.write(rel, c.text, 'edit', 'Recovered: typed before Inkwright stopped', { baseHash: c.baseHash }); }
    catch (e) { if (inHistory(e)) recovery.drop(dir, n.root, rel, id); throw e; }
    recovery.drop(dir, n.root, rel, id);
    return true;
  },
  'recovery.drop': (/** @type {string} */ rel, /** @type {string} */ id) => { recovery.drop(app.getPath('userData'), need().root, rel, id); return true; },
  'window.flushed': (/** @type {number} */ id) => { flushWaits.get(id)?.(); return true; },
  'novel.save': (rel, text, kind = 'edit', baseHash) => { 
    const n = need(); ownWrites.set(rel, Date.now());
    const done = () => recovery.clear(app.getPath('userData'), n.root, rel);
    try { n.write(rel, text, kind, undefined, { baseHash }); } catch (e) { if (inHistory(e)) done(); throw e; }
    done(); return sha(text);
  },
  'novel.hash': (/** @type {string} */ text) => sha(String(text)),
  'novel.newChapter': title => { const n = need(); const rel = n.nextChapterPath(title || 'Untitled'); ownWrites.set(rel, Date.now()); n.write(rel, `# ${title || 'Untitled'}\n\n`, 'edit', 'New chapter'); return rel; },
  'novel.newReference': name => { const n = need(); const rel = `Reference Material/${name.replace(/[\\/:*?"<>|]/g, '-')}.md`; if (!n.exists(rel)) n.write(rel, `# ${name}\n\n`, 'edit', 'New note'); return rel; },
  'novel.rename': (rel, title) => { const n = need(); ownWrites.set(rel, Date.now()); const to = n.renameChapter(rel, title); try { recovery.movePage(app.getPath('userData'), n.root, rel, to); } catch { /* locked: the copies stay under the old name */ } return to; },
  'novel.remove': rel => need().removeChapter(rel),
  // Marks a chapter as explicit ('sexual'): its text then never goes to Claude, only to Ollama on this PC.
  'novel.mature': (rel, level) => guard.setLevel(need(), rel, level),
  'novel.settings': patch => { need().saveSettings(patch); return need().settings; },
  'novel.history': rel => need().versions().filter(v => !rel || v.path === rel).reverse(),
  'novel.version': id => { const n = need(); const v = n.versions().find(x => x.id === id); return v ? n.versionText(v) : null; },
  // Three-way merge after a save conflict (ADR 041): what waits, the author's choices, or keep the text as it is now.
  'merge.pending': rel => require('./core/merge3.cjs').pending(need(), rel),
  'merge.apply': (rel, choices) => { ownWrites.set(rel, Date.now()); return require('./core/merge3.cjs').apply(need(), rel, choices); },
  'merge.dismiss': rel => require('./core/merge3.cjs').dismiss(need(), rel),
  'novel.restore': id => { const n = need(); const v = n.versions().find(x => x.id === id); if (!v) throw new Error('Version not found.'); ownWrites.set(v.path, Date.now()); n.write(v.path, n.versionText(v), 'restore', `Restored the version from ${new Date(v.date).toLocaleString()}`); return v.path; },
  'novel.annotations': rel => need().load('annotations.json', []).filter(a => !rel || a.path === rel),
  'novel.annotate': (rel, quote, note) => { const n = need(); const t = n.read(rel); const i = t.indexOf(quote); const list = n.load('annotations.json', []); list.push({ id: require('./core/novel.cjs').uuid(), path: rel, kind: 'note', anchor: { quote, prefix: t.slice(Math.max(0, i - 32), i), suffix: t.slice(i + quote.length, i + quote.length + 32), hint: Math.max(0, i) }, note, created: new Date().toISOString(), resolved: false, exported: false }); n.store('annotations.json', list); return list.filter(a => a.path === rel); },
  'novel.resolveNote': (id, resolved = true) => { const n = need(); const list = n.load('annotations.json', []); const a = list.find(x => x.id === id); if (a) a.resolved = resolved; n.store('annotations.json', list); return true; },
  'novel.deleteNote': id => { const n = need(); n.store('annotations.json', n.load('annotations.json', []).filter(x => x.id !== id)); return true; },
  'novel.lessons': text => { const n = need(); if (text != null) n.writeData('lessons.md', text); return n.readData('lessons.md'); },

  // planning
  'plan.state': () => plannerState(),
  'plan.start': ({ spark, deep, adopt, blueprint: fromSetup }) => {
    const n = need();
    if (!n.load('setup.json', null) || adopt) n.store('setup.json', planner.fresh(n.title(), { spark: spark || '', deep: !!deep, adopted: !!adopt || n.chapters().length > 0, chapterOffset: n.chapters().length }));
    // Story Setup Wizard (ADR 057): seed the empty fields from the Blueprint, write the documents, mark it applied
    if (fromSetup) {
      const b = require('./core/blueprint.cjs');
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
  'plan.answer': (picked, comment) => {
    const n = need(); const s = n.load('setup.json');
    // the first answer starts the session: an applied Blueprint goes along with it
    const b = require('./core/blueprint.cjs');
    const bp = s.card?.first ? b.load(n).blueprint : null;
    const m = planner.answerAction(s, picked, comment, bp?.status === 'applied' ? b.startBlock(bp, setupLib()) : '');
    n.store('setup.json', s); return plannerTurn(m).snapshot();
  },
  'plan.action': action => plannerTurn(action).snapshot(),   // [MORE] / [YOU DECIDE] / [FILL] / [JUMP] topic / [REVIEW]
  'plan.setField': (key, value) => { const n = need(); const s = n.load('setup.json'); s.values[key] = value; if (!value) delete s.values[key]; s.edited = [...new Set([...(s.edited || []), key])]; s.reviewed = false; n.store('setup.json', s); planner.writeDocs(n, s); return plannerState(); },
  'plan.setEntry': (list, name, fields, rename) => { const n = need(); const s = n.load('setup.json'); planner.upsert(s, list, name, rename, fields); s.edited = [...new Set([...(s.edited || []), `${list}:${rename || name}`])]; s.reviewed = false; n.store('setup.json', s); planner.writeDocs(n, s); planner.syncRoadmap(n, s); return plannerState(); },
  'plan.removeEntry': (list, name) => { const n = need(); const s = n.load('setup.json'); s.lists[list] = (s.lists[list] || []).filter(e => e.name !== name); s.edited = [...new Set([...(s.edited || []), `${list}:${name}`])]; n.store('setup.json', s); planner.writeDocs(n, s); planner.syncRoadmap(n, s); return plannerState(); },
  'plan.dismissFlag': id => { const n = need(); const s = n.load('setup.json'); const f = (s.flags || []).find(x => x.id === id); s.flags = (s.flags || []).filter(x => x.id !== id); if (f) s.edited = [...new Set([...(s.edited || []), `accepted:${f.about} (${f.note.slice(0, 80)})`])]; n.store('setup.json', s); return plannerState(); },
  'plan.acceptIssue': id => { const n = need(); const s = n.load('setup.json'); s.accepted = [...new Set([...(s.accepted || []), id])]; n.store('setup.json', s); return plannerState(); },
  // What the AI added waits for the author (ADR 128): yes (with their changes, if any) or no
  'plan.accept': (/** @type {string[]} */ ids, /** @type {Record<string, any>} */ edits) => { planFree(); require('./core/accepted.cjs').accept(need(), (Array.isArray(ids) ? ids : []).map(String), planner, edits || {}); return plannerState(); },
  'plan.reject': (/** @type {string[]} */ ids) => { planFree(); require('./core/accepted.cjs').reject(need(), (Array.isArray(ids) ? ids : []).map(String)); return plannerState(); },
  'plan.finish': () => { planner.finish(need()); return plannerState(); },
  'plan.preview': doc => planner.preview(need(), doc),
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
    return jobs.start('reconcile', async job => {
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

  // writing
  'write.next': kind => pipeline.nextInfo(need(), kind || 'auto'),
  'write.chapter': ({ kind, extra }) => jobs.start('write', job => pipeline.writeChapter(need(), job, { kind, extra })).snapshot(),
  'write.loop': ({ kind, extra, chapters }) => jobs.start('loop', job => pipeline.writeLoop(need(), job, { kind, extra, chapters: Math.max(0, Math.min(20, Math.round(Number(chapters) || 0))), keepAwake })).snapshot(),
  'write.revise': (rel, note) => jobs.start('revise', async job => { job.result = await pipeline.reviseChapter(need(), rel, job, note, factsOf(need())); }).snapshot(),
  'write.rewrite': (id, passage, instruction, context, rel) => stream(id, (signal, onToken) => pipeline.rewritePassage(need(), passage, instruction, { signal, onToken, context, rel, facts: factsOf(need()) })),
  // Claude directs, local writes (M4): the draft is staged, the author accepts or rejects each beat, then it lands.
  'draft.start': (/** @type {{ note?: string }} */ o = {}) => jobs.start('draft', async job => {
    const n = need();
    const { voice, references, deps } = draftWith(n, job);
    const draft = await require('./core/director.cjs').draftChapter(n, { note: o.note || '' }, deps);
    afterVoiceDraft(n, job, voice, draft);
    afterReferences(job, references, String(draft.text || ''));
    const id = require('./core/staging.cjs').stage(n, draft);
    if (draft.canonFixed?.length) job.say(`The canon check fixed ${draft.canonFixed.length} contradiction(s) in the scene plan before writing.`, 'info');
    job.result = { draft: id, title: draft.title, words: draft.words };
    job.setStage(`Draft ready: “${draft.title}”, ${draft.words} words. Review it to put it into a chapter.`);
  }).snapshot(),
  // Overnight run (M10, ADR 020): N chapters staged for review, resumes after a crash or restart
  'night.state': () => { const n = need(); const o = require('./core/overnight.cjs'); return { run: o.load(n), resumable: o.needsResume(n), running: jobs.current?.kind === 'overnight' && jobs.current.status === 'running' }; },
  'night.start': (/** @type {{ chapters?: number, note?: string, tempLimit?: number, clips?: boolean }} */ o = {}) => { const n = need(); require('./core/overnight.cjs').start(n, o); return nightJob(n).snapshot(); },
  'night.resume': () => nightJob(need()).snapshot(),
  'night.stop': () => { if (jobs.current?.kind === 'overnight' && jobs.current.status === 'running') jobs.current.cancel(); else { require('./core/overnight.cjs').stop(need()); settings.set({ overnightNovel: '' }); } return true; },
  'night.pending': () => {
    const root = settings.get().overnightNovel;
    if (!root || !fs.existsSync(root) || (jobs.current?.kind === 'overnight' && jobs.current.status === 'running')) return null;
    const n = new Novel(root);
    const o = require('./core/overnight.cjs');
    if (!o.needsResume(n)) { settings.set({ overnightNovel: '' }); return null; }
    const r = o.load(n);
    return { root, title: n.title(), done: r.done.length, chapters: r.chapters };
  },
  // Whole-book outline (ADR 038): every chapter to the end with what must happen, by Claude or a local model
  'outline.state': () => {
    const n = need(); const o = require('./core/outline.cjs');
    const setup = n.load('setup.json', null);
    const outline = o.load(n);
    return { outline, stale: { ...o.stale(outline), scenes: require('./core/outlineScenes.cjs').stale(outline) }, next: n.chapters().length + 1, planned: o.plannedChapters(setup), cards: (n.load('roadmap.json', null)?.cards || []).length, hasPlan: !!setup || n.exists('Story Bible.md') };
  },
  // level: 'story' (the whole story), 'arcs', or 'chapters' (all, or one arc's with `arc`); ADR 046
  'outline.generate': (/** @type {{ level?: string, arc?: number, numbers?: number[], most?: number, count?: number, total: number, note?: string, by: string }} */ o) => jobs.start('outline', async job => {
    const n = need(); const ol = require('./core/outline.cjs');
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
      const sc = require('./core/outlineScenes.cjs'), from = n.chapters().length + 1;
      const numbers = sc.pick(ol.load(n), { numbers: Array.isArray(o.numbers) ? o.numbers.map(Number) : undefined, from, most: Math.max(1, Math.min(50, Number(o.most) || 1)) });
      const r = await sc.make(n, { ...input, numbers, count: Number(o.count) || 0, words: require('./core/director.cjs').lengthOf(n).total }, { ...deps, onProgress: (/** @type {number} */ x) => { job.progress = x; } });
      job.result = r; job.setStage(`Scenes worked out for ${r.chapters} chapter${r.chapters === 1 ? '' : 's'}. Change what you like: every writer follows them.`);
    } else if (o.level === 'arcs') { job.result = await ol.makeArcs(n, input, deps); job.setStage(`${job.result.arcs.length} arcs worked out. Check them, then work out the chapters.`); }
    else { job.result = await ol.generate(n, input, deps); job.setStage(`Chapters outlined: ${job.result.chapters.length}. Check them; turn on “Writers follow this outline” to use them.`); }
  }).snapshot(),
  // Talk the outline through (ADR 054): the author directs the story, an arc or an arc's chapters in a conversation
  'outlineChat.thread': (/** @type {string} */ target) => require('./core/outlineChat.cjs').thread(need(), target),
  'outlineChat.send': (/** @type {{ target: string, message: string, by: string }} */ o) => jobs.start('outline-chat', async job => {
    const n = need();
    const plan = outlinePlan(n, n.load('setup.json', null));
    const via = o.by === 'claude' ? 'claude' : 'local';
    job.setStage(via === 'claude' ? 'Claude is thinking it over' : `${o.by} is thinking it over`);
    const ask = async (/** @type {any} */ q) => (await llm.complete({ guard: { purpose: 'outline' }, system: q.system, prompt: q.prompt, schema: q.schema, kind: 'plan', temperature: 0.7, maxTokens: 6000,
      signal: q.signal, onStage: m => job.setStage(m), via, ...(via === 'local' ? { model: o.by } : {}) })).value;
    const thread = await require('./core/outlineChat.cjs').send(n, { target: o.target, message: o.message, plan, ...outlineWritten(n), ...outlineCanon(n, plan, via) }, { ask, by: o.by, signal: job.signal });
    job.result = { target: o.target, thread };
    job.setStage('Answered.');
  }).snapshot(),
  'outlineChat.apply': (/** @type {string} */ target, /** @type {string} */ id) => require('./core/outlineChat.cjs').apply(need(), target, id),
  'outlineChat.clear': (/** @type {string} */ target) => require('./core/outlineChat.cjs').clear(need(), target),
  'outline.edit': (/** @type {number} */ number, /** @type {any} */ patch) => require('./core/outline.cjs').edit(need(), number, patch),
  'outline.scenes': (/** @type {number} */ number, /** @type {any[]} */ scenes) => require('./core/outlineScenes.cjs').set(need(), Number(number), scenes),
  'outline.story': (/** @type {string} */ text) => require('./core/outline.cjs').setStory(need(), text),
  'outline.arc': (/** @type {number} */ i, /** @type {any} */ patch) => require('./core/outline.cjs').editArc(need(), i, patch),
  'outline.removeArc': (/** @type {number} */ i) => require('./core/outline.cjs').removeArc(need(), i),
  'outline.follow': (/** @type {boolean} */ on) => require('./core/outline.cjs').setFollow(need(), on),
  // What Inkwright still keeps from chapters no longer in the book, and forgetting it (ADR 046)
  'forget.plan': () => require('./core/forget.cjs').plan(need()),
  'forget.apply': (/** @type {{ own?: boolean }} */ o) => require('./core/forget.cjs').apply(need(), { own: o?.own === true }),
  'outline.restore': () => require('./core/outline.cjs').restore(need()),
  // Another version of one part (ADR 132); the versions so far stay
  // `from`: keep the part up to a word and go on after another one (ADR 143)
  'draft.again': (/** @type {string} */ id, /** @type {string} */ beatId, /** @type {{ start: number, word: string } | undefined} */ from) => jobs.start('draft-again', async job => {
    const n = need(), st = require('./core/staging.cjs');
    const { d } = st.room(n, id, beatId);
    job.result = { again: id, beat: beatId };   // the review shows which part is being written
    const { voice, references, deps } = draftWith(n, job);
    const r = await require('./core/director.cjs').redoBeat(n, d, beatId, { pending: require('./core/overnight.cjs').earlier(n, d), ...(from ? { from: { start: Number(from.start), word: String(from.word) } } : {}) }, deps);
    afterVoiceDraft(n, job, voice, { ...r, text: r.beat.text });
    afterReferences(job, references, r.beat.text);
    st.addVersion(n, id, beatId, r.beat);
    job.setStage(`Another version is ready (${r.beat.words} words). The one before is still there.`);
  }).snapshot(),
  // Other words the writer considered at one place in a part (ADR 143); nothing is changed
  'draft.words': (/** @type {string} */ id, /** @type {string} */ beatId, /** @type {number} */ start) => jobs.start('draft-words', async job => {
    const n = need(), d = require('./core/staging.cjs').get(n, id);
    job.result = { words: id, beat: beatId, start, version: d.scenes.flatMap((/** @type {any} */ s) => s.beats).find((/** @type {any} */ b) => b.id === beatId)?.pick || 0 };
    const r = await require('./core/director.cjs').wordsAt(n, d, beatId, Number(start), { ...draftWith(n, job).deps, onContext: undefined }, { pending: require('./core/overnight.cjs').earlier(n, d) });
    job.result = { ...job.result, ...r };
    job.setStage(r.list.length ? 'These are the words the writer considered.' : 'The writer considered no other word here.');
  }).snapshot(),
  'draft.pick': (/** @type {string} */ id, /** @type {string} */ beatId, /** @type {number} */ i) => require('./core/staging.cjs').pick(need(), id, beatId, i),
  'draft.list': () => require('./core/staging.cjs').list(need()),
  'draft.get': id => require('./core/staging.cjs').get(need(), id),
  'draft.decide': (id, beatId, decision) => require('./core/staging.cjs').decide(need(), id, beatId, decision),
  'draft.decideAll': (id, decision) => require('./core/staging.cjs').decideAll(need(), id, decision),
  'draft.discard': id => require('./core/staging.cjs').discard(need(), id),
  'draft.land': id => {
    const n = need();
    const r = require('./core/staging.cjs').land(n, id);
    // The local, non-explicit summary replaces the scene-card summary in the chapter log (M7); a failure only leaves the old one.
    // While another task runs, the chapter waits for it (null): it has landed either way.
    r.summaryJob = summaries.add(n, r.file);
    return r;
  },
  'images.status': async () => {
    const c = require('./comfy/client.cjs');
    const s = settings.get();
    const base = comfyHost();
    const installs = comfyInstalls();
    const probe = await c.probe(base);
    if (!probe.running) return { installs, probe, picks: null };
    const art = require('./comfy/art.cjs');
    const m = await c.models(base);
    const picks = Object.fromEntries(Object.keys(art.STYLES).map(st => { const x = art.pickModel(m, { style: st, monetizing: s.monetize !== false, prefer: s.imageModels?.[st] }); return [st, x && { id: x.id, title: x.title, file: x.file, license: x.license }]; }));
    return { installs, probe, picks, counts: { checkpoints: m.checkpoints.length, diffusion: m.diffusion_models.length, loras: m.loras.length } };
  },
  'images.start': () => jobs.start('comfy', async job => { job.result = { base: await comfyBase(m => job.setStage(m)) }; job.setStage('ComfyUI is running.'); }).snapshot(),
  'images.portrait': (/** @type {string} */ name, /** @type {{ extra?: string, style?: string }} */ o = {}) => jobs.start('image', async job => {
    const n = need();
    const base = await comfyBase(m => job.setStage(m));
    job.setStage(`Painting a portrait of ${name}`);
    job.result = await require('./comfy/art.cjs').renderPortrait(n, name, { ...imageOpts(n, o.style), extra: o.extra || '' }, {
      ...gpuDeps(job, base),
    });
    job.setStage(`Saved ${job.result.file}`);
  }).snapshot(),
  // a painted version of a picture from Studio, in the novel's style (ADR 119)
  'images.repaint': (/** @type {string} */ file, /** @type {{ extra?: string, style?: string }} */ o = {}) => jobs.start('image', async job => {
    const n = need();
    const base = await comfyBase(m => job.setStage(m));
    job.setStage('Painting the picture from Studio');
    job.result = await require('./comfy/art.cjs').repaint(n, file, { ...imageOpts(n, o.style), extra: o.extra || '' }, { ...gpuDeps(job, base) });
    job.setStage(`Saved ${job.result.file}`);
  }).snapshot(),
  'images.cast': () => {
    const n = need();
    const art = require('./comfy/art.cjs');
    return require('./ai/minorGate.cjs').bibleFrom(n).map((b, _i, people) => { const p = art.portraitPrompt(n, b.name, { people }); return { name: b.name, age: b.age, look: b.appearance, ok: p.ok, message: p.ok ? '' : /** @type {any} */ (p).message }; });
  },
  'images.models': async (/** @type {string} */ style) => {
    const c = require('./comfy/client.cjs');
    const base = comfyHost();
    if (!(await c.probe(base)).running) return null;
    return require('./comfy/art.cjs').modelsFor(await c.models(base), { style, monetizing: settings.get().monetize !== false });
  },
  'images.install': (/** @type {string} */ id) => jobs.start('download', async job => {
    const model = require('./comfy/art.cjs').catalog().find((/** @type {any} */ m) => m.id === id);
    if (!model) throw new Error('This model is not in the catalog.');
    const inst = comfyInstalls()[0];
    if (!inst) throw new Error('ComfyUI was not found on this PC. Pick its folder in Settings › Images first.');
    const c = require('./comfy/client.cjs');
    const addOn = (await c.probe(comfyHost())).running ? require('./comfy/art.cjs').missingAddOn(model, (await c.models(comfyHost())).nodes) : null;
    if (addOn) throw new Error(`${model.title} needs the ComfyUI add-on ${addOn.name}, which is not installed. Add it in ComfyUI first; nothing was downloaded.`);
    job.setStage(`Downloading ${model.title} into ${inst.root}`);
    job.result = await require('./comfy/download.cjs').installModel(inst, model, { signal: job.signal,
      onProgress: (d, t, file) => { job.progress = t ? d / t : 0; job.stage = `${file}: ${(d / 1e9).toFixed(1)} of ${(t / 1e9).toFixed(1)} GB`; job.changed(); } });
    job.setStage(`${model.title} is installed. ComfyUI sees it on its next job.`);
  }).snapshot(),
  'images.moments': () => require('./comfy/art.cjs').moments(need()),
  'images.moment': (/** @type {string} */ id) => jobs.start('image', async job => {
    const n = need();
    const base = await comfyBase(m => job.setStage(m));
    job.setStage('Painting a story moment');
    job.result = await require('./comfy/art.cjs').renderMoment(n, id, imageOpts(n), {
      ...gpuDeps(job, base),
    });
    job.setStage(`Saved ${job.result.file}`);
  }).snapshot(),
  // clips (M10, ADR 022): Wan 2.2 image→video from Inkwright's own pictures, one now or a queue for later
  'images.clipStatus': async () => {
    const n = need();
    const video = require('./comfy/video.cjs');
    const base = comfyHost();
    /** @type {any} */
    let wan = { ok: false, missing: [], checked: false };
    try { if ((await require('./comfy/client.cjs').probe(base)).running) wan = { ...video.findWan(await require('./comfy/client.cjs').models(base)), checked: true }; } catch { /* ComfyUI not running: checked when it is */ }
    return { wan, clips: video.clips(n).map((/** @type {any} */ c) => ({ ...c, url: appPage.mediaUrl(c.file) })), queue: video.queue(n).items };
  },
  'images.clip': (/** @type {string} */ file, /** @type {string} */ motion, /** @type {number} */ seconds) => jobs.start('clip', async job => {
    const n = need();
    const base = await comfyBase(m => job.setStage(m));
    job.setStage('Making a clip (a few minutes)');
    job.result = await require('./comfy/video.cjs').renderClip(n, { file, motion, seconds }, {
      ...gpuDeps(job, base),
    });
    job.setStage(`Saved ${job.result.file}`);
  }).snapshot(),
  'images.clipQueue': (/** @type {string} */ file, /** @type {string} */ motion, /** @type {number} */ seconds) => require('./comfy/video.cjs').enqueue(need(), { file, motion, seconds }).items,
  'images.clipDequeue': (/** @type {string} */ id) => require('./comfy/video.cjs').dequeue(need(), id).items,
  'images.clipRun': () => jobs.start('clip', async job => {
    const n = need();
    const base = await comfyBase(m => job.setStage(m));
    const done = await require('./comfy/video.cjs').runQueue(n, {
      ...gpuDeps(job, base),
    });
    job.result = { done };
    job.setStage(`${done.length} clip(s) made`);
  }).snapshot(),
  // Image bake-off (ADR 027): blind pairs of pictures from 2–4 image models, local Elo; test pictures stay in the profile
  'imagebake.current': () => { const r = require('./comfy/imageBakeoff.cjs').latest(app.getPath('userData')); return r && imageBakeView(r); },
  'imagebake.subjects': () => require('./comfy/imageBakeoff.cjs').SUBJECTS,
  'imagebake.choices': async (/** @type {string} */ style) => {
    const c = require('./comfy/client.cjs');
    const base = comfyHost();
    if (!(await c.probe(base)).running) return null;
    return require('./comfy/imageBakeoff.cjs').choices(await c.models(base), { style, monetizing: settings.get().monetize !== false });
  },
  'imagebake.start': (/** @type {any} */ o) => jobs.start('imagebake', async job => {
    const base = await comfyBase(m => job.setStage(m));
    const r = await require('./comfy/imageBakeoff.cjs').run(app.getPath('userData'), o, {
      ...gpuDeps(job, base), monetizing: settings.get().monetize !== false,
    });
    job.result = imageBakeView(r);
  }).snapshot(),
  'imagebake.image': (/** @type {string} */ id, /** @type {string} */ entry) => {
    const img = require('electron').nativeImage.createFromPath(require('./comfy/imageBakeoff.cjs').imagePath(app.getPath('userData'), id, entry));
    if (img.isEmpty()) throw new Error('That bake-off picture is gone.');
    return `data:image/jpeg;base64,${img.resize({ width: Math.min(900, img.getSize().width), quality: 'best' }).toJPEG(88).toString('base64')}`;
  },
  'imagebake.vote': (/** @type {string} */ id, /** @type {number} */ i, /** @type {'a'|'b'|'tie'} */ pick) => imageBakeView(require('./comfy/imageBakeoff.cjs').vote(app.getPath('userData'), id, i, pick)),
  // 3D models from words or a picture (ADR 124): { what } is painted first, { file } is one of Inkwright's own pictures
  'images.models3d': async () => {
    const n = need(), m = require('./comfy/model3d.cjs'), c = require('./comfy/client.cjs'), base = comfyHost();
    const can = (await c.probe(base)).running ? m.find(await c.models(base)) : null;   // not running: checked when it is
    return { id: m.ID, can, sizeGB: Math.round(m.catalog().files.reduce((/** @type {number} */ s, /** @type {any} */ f) => s + f.size, 0) / 1e8) / 10, models: m.list(n) };
  },
  'images.model3d': (/** @type {{ what?: string, file?: string, light?: boolean }} */ o) => jobs.start('image', async job => {
    const n = need(), m = require('./comfy/model3d.cjs'), base = await comfyBase(x => job.setStage(x)), deps = gpuDeps(job, base), can = m.find(await require('./comfy/client.cjs').models(base));
    if (!can.ok) throw new Error('This needs TRELLIS.2 in ComfyUI. The section “3D models” on the Images page says what is missing.');   // before anything is painted
    let file = String(o?.file || '');
    if (!file) { job.setStage('Painting it'); file = (await m.paint(n, String(o?.what || ''), imageOpts(n), deps)).file; }
    job.setStage('Building the 3D model (about a minute)');
    job.result = await m.make(n, file, { ...deps, light: !!o?.light });
    job.setStage(`Saved ${job.result.file}`);
  }).snapshot(),
  'images.modelBytes': (/** @type {string} */ file) => fs.readFileSync(require('./comfy/model3d.cjs').place(need(), file)),
  'images.showModel': (/** @type {string} */ file) => { shell.showItemInFolder(require('./comfy/model3d.cjs').place(need(), file)); },
  'images.log': () => { const f = comfyLog(); if (!fs.existsSync(f)) return false; shell.showItemInFolder(f); return true; },
  'images.gallery': () => require('./comfy/art.cjs').gallery(need()),
  'images.reference': (/** @type {string} */ file) => require('./comfy/art.cjs').setReference(need(), file),
  // Cover studio (M9, ADR 018/019): text-free art from ComfyUI, type set by Inkwright, files measured after export
  'cover.get': () => coverState(need()),
  'cover.set': (/** @type {Record<string, any>} */ patch) => { require('./core/coverExport.cjs').saveSpec(need(), patch); return coverState(need()); },
  'cover.paint': (/** @type {string} */ idea) => jobs.start('image', async job => {
    const n = need();
    const ce = require('./core/coverExport.cjs');
    const spec = ce.saveSpec(n, { idea });
    const base = await comfyBase(m => job.setStage(m));
    job.setStage('Painting cover art (no text: Inkwright sets the title)');
    job.result = await require('./comfy/art.cjs').renderCover(n, { book: spec.title, idea, ...imageOpts(n), titlePosition: spec.titlePosition }, {
      ...gpuDeps(job, base),
    });
    ce.saveSpec(n, { art: job.result.file });
    job.setStage(`Saved ${job.result.file}`);
  }).snapshot(),
  // The title in gold, steel, stone… made by Blender on this PC (ADR 113)
  'cover.title3d': () => jobs.start('title3d', async job => {
    const n = need(), ce = require('./core/coverExport.cjs'), spec = ce.spec(n), exe = blenderExe();
    if (!exe) throw new Error('Blender was not found on this PC. Install it (it is free), or pick blender.exe.');
    job.setStage('Blender is making the 3D title (less than a minute with a graphics card)');
    const r = await title3d.render(exe, { title: spec.title, material: spec.titleLook }, { signal: job.signal });
    const file = `Upload/Covers/${require('./core/novel.cjs').safeName(spec.title)} - 3D title ${spec.titleLook}.png`;
    n.writeRaw(file, r.png);
    ce.saveSpec(n, { title3d: { material: spec.titleLook, key: title3d.key(spec.title, spec.titleLook), file, lines: r.lines, width: r.width, height: r.height } });
    job.result = { file };
    job.setStage(`Saved ${file}`);
  }).snapshot(),
  'cover.preview': async () => {
    const n = need();
    const r = await renderEbookCover(n, false);
    const small = require('electron').nativeImage.createFromBuffer(r.jpeg).resize({ width: 480, quality: 'best' });
    return { image: `data:image/jpeg;base64,${small.toJPEG(85).toString('base64')}`, warnings: r.warnings, contrast: r.contrast };
  },
  // A brief for a human designer (ADR 091): a PDF in Upload/Covers. Nothing is sent anywhere.
  'cover.brief': async () => {
    const n = need(), st = coverState(n), brief = require('./core/artBrief.cjs');
    const url = (/** @type {string} */ abs) => `data:image/jpeg;base64,${photo(abs, 900).data.toString('base64')}`;
    const faces = require('./comfy/art.cjs').gallery(n).filter((/** @type {any} */ g) => g.reference), chosen = Array.isArray(st.spec.briefPeople) ? st.spec.briefPeople : [];
    const people = require('./ai/minorGate.cjs').bibleFrom(n).filter(p => chosen.includes(p.name)).map(p => { const f = faces.find((/** @type {any} */ g) => g.character === p.name); return { ...p, picture: f ? url(n.abs(f.file)) : '' }; });
    const html = brief.html({ spec: st.spec, dims: st.dims, estimated: st.estimated, ...brief.story(n), people, picture: st.art ? url(n.abs(st.art.file)) : '' });
    const file = `Upload/Covers/${require('./core/novel.cjs').safeName(st.spec.title || n.title())} - brief for the designer.pdf`;
    fs.mkdirSync(path.dirname(n.abs(file)), { recursive: true });
    await printPDF(html, 8.27, 11.69, n.abs(file));
    shell.showItemInFolder(n.abs(file));
    return file;
  },
  'cover.export': async () => {
    const n = need();
    const ce = require('./core/coverExport.cjs');
    const st = coverState(n);
    if (st.artError) throw new Error(st.artError);
    if (!st.dims) throw new Error(st.sizeError || 'Set the trim size, paper and page count first.');
    if (st.spec.titleLook && !st.title3d.ready) throw new Error(NO_SOLID);
    const name = require('./core/novel.cjs').safeName(st.spec.title || n.title());
    const eb = await renderEbookCover(n, true);
    const problems = ce.checkEbook(eb.jpeg);
    const jpg = `Upload/Covers/${name} - eBook cover.jpg`;
    n.writeRaw(jpg, eb.jpeg);
    const pdf = `Upload/Covers/${name} - paperback cover ${st.spec.trim} ${st.dims.pages}p ${st.spec.paper}.pdf`;
    const art = ce.coverArt(n, st.spec.art);
    const html = require('./core/coverLayout.cjs').wrap({ ...st.spec, artUrl: art ? pictureData(art.abs) : '', ...solidTitle(n, st.spec) }, st.dims, { fontDir: FONT_DIR });
    const bytes = await coverWindow(html, { width: Math.round(st.dims.width * 96), height: Math.round(st.dims.height * 96) },
      w => w.webContents.printToPDF({ pageSize: { width: st.dims.width, height: st.dims.height }, printBackground: true, preferCSSPageSize: true }));
    problems.push(...ce.checkWrap(bytes, st.dims));
    n.writeRaw(pdf, bytes);
    if (problems.length) throw new Error(`The cover files were written but don’t match KDP’s sizes: ${problems.join(' ')}`);
    shell.showItemInFolder(n.abs(pdf));
    return { files: [jpg, pdf], warnings: eb.warnings, dims: st.dims };
  },
  // Series branding presets (ADR 026): one look across the books of a series; other books' folders are only read
  'series.save': (/** @type {string} */ name) => { require('./core/series.cjs').saveFromCover(app.getPath('userData'), need(), name); return coverState(need()); },
  'series.update': () => { require('./core/series.cjs').updateFromCover(app.getPath('userData'), need()); return coverState(need()); },
  'series.apply': (/** @type {string} */ id) => { require('./core/series.cjs').apply(app.getPath('userData'), need(), id); return coverState(need()); },
  'series.adopt': () => { require('./core/series.cjs').adopt(app.getPath('userData'), need()); return coverState(need()); },
  'series.remove': (/** @type {string} */ id) => { require('./core/series.cjs').remove(app.getPath('userData'), id); return coverState(need()); },
  'series.forget': (/** @type {string} */ id, /** @type {string} */ folder) => { require('./core/series.cjs').forget(app.getPath('userData'), id, folder); return 'ok'; },
  'series.overview': (/** @type {string} */ id) => {
    const { nativeImage } = require('electron');
    return require('./core/series.cjs').overview(app.getPath('userData'), id).map(b => {
      let image = '';
      if (b.file) { const img = nativeImage.createFromPath(b.file); if (!img.isEmpty()) image = `data:image/jpeg;base64,${img.resize({ height: 640, quality: 'best' }).toJPEG(85).toString('base64')}`; }
      return { number: b.number, title: b.title, folder: b.folder, gone: b.gone, image, current: !!novel && path.resolve(b.folder).toLowerCase() === path.resolve(novel.root).toLowerCase() };
    });
  },
  // A+ content (ADR 028): pictures cropped to KDP's module sizes, under 2 MB at 300 DPI, and a text check; never uploaded
  'aplus.get': () => {
    const n = need();
    const ap = require('./core/aplus.cjs');
    const pics = require('./comfy/art.cjs').gallery(n).map((/** @type {any} */ g) => ({ file: g.file, kind: g.kind, license: g.license, title: g.title || g.character || g.book || '' }));
    let exported = [];
    try { exported = fs.readdirSync(n.abs('Upload/A+ Content')).filter(f => /.jpe?g$/i.test(f)); } catch { /* nothing exported yet */ }
    return { modules: ap.MODULES, pictures: pics, coverArt: require('./core/coverExport.cjs').spec(n).art || '', exported };
  },
  'aplus.check': (/** @type {string} */ text) => require('./core/aplus.cjs').checkText(text),
  'aplus.preview': (/** @type {{ module: string, file: string, focus: string }} */ o) => {
    const r = aplusImage(need(), o);
    return { image: `data:image/jpeg;base64,${r.img.resize({ width: Math.min(r.module.width, 640), quality: 'best' }).toJPEG(85).toString('base64')}`, warnings: r.warnings };
  },
  'aplus.export': (/** @type {{ module: string, file: string, focus: string, slot?: number }} */ o) => {
    const n = need();
    const ap = require('./core/aplus.cjs');
    const r = aplusImage(n, o);
    const bytes = ap.fitUnder(q => ap.setDpi(r.img.toJPEG(q), ap.DPI), ap.MAX_BYTES);
    const problems = ap.checkFile(bytes, r.module);
    if (problems.length) throw new Error(`Nothing was saved: ${problems.join(' ')}`);
    const book = require('./core/novel.cjs').safeName(require('./core/coverExport.cjs').spec(n).title || n.title());
    const slot = r.module.count > 1 ? ` ${Math.max(1, Math.min(r.module.count, Number(o.slot) || 1))}` : '';
    const file = `Upload/A+ Content/${book} - ${r.module.id}${slot}.jpg`;
    n.writeRaw(file, bytes);
    return { file, kb: Math.round(bytes.length / 1024), warnings: r.warnings };
  },
  'chapter.summarize': (/** @type {string} */ rel) => summarizeJob(need(), rel).snapshot(),
  'memory.view': () => require('./core/memory.cjs').view(need()),
  'memory.refresh': () => memoryJob(need()).snapshot(),
  // Continuity v2 (M7, ADR 013): typed ledger, diffs to approve, deterministic checks
  'continuity.state': () => { const s = require('./core/continuity.cjs').load(need()); return { ...s, snapshots: undefined, pending: s.diffs.filter((/** @type {any} */ d) => d.status === 'pending') }; },
  'continuity.decide': (/** @type {string} */ id, /** @type {'approve'|'reject'} */ how, /** @type {any} */ to) => require('./core/continuity.cjs').decideAndSync(need(), id, how, to === undefined ? {} : { to }),
  'continuity.entity': (/** @type {string} */ id, /** @type {any} */ patch) => require('./core/continuity.cjs').updateEntity(need(), id, patch),
  'continuity.main': (/** @type {string} */ id) => require('./core/continuity.cjs').setMain(need(), id),
  'continuity.check': (/** @type {string} */ rel, /** @type {boolean} */ flashback) => {
    const n = need();
    const number = n.chapters().findIndex((/** @type {any} */ c) => c.path === rel) + 1;
    if (!number) throw new Error('Open a chapter to check it.');
    return { number, ...require('./core/continuity.cjs').afterChapter(n, { number, text: n.read(rel), flashback: !!flashback }) };
  },
  // Codex v2 and the Context Inspector (M7, ADR 014)
  // Character sheets (Builders M12 PR 3, ADR 055): one file per character, bridged to the codex and the ledger
  'cast.list': () => require('./builders/sheets.cjs').list(need()),
  'cast.get': (/** @type {string} */ id) => require('./builders/sheets.cjs').get(need(), id),
  // Story Setup Wizard (ADR 057): the Blueprint lives in .margin/inkwright/blueprint.json, never in setup.json
  'blueprint.library': () => ({ ...require('./core/blueprint.cjs').library(setupLib()), psychPresets: require('./builders/psych.cjs').presetNames(templateLibrary()) }),
  'blueprint.get': () => { const b = require('./core/blueprint.cjs'); return { ...b.load(need()), fresh: b.fresh(setupLib()) }; },
  'blueprint.save': (/** @type {any} */ bp) => require('./core/blueprint.cjs').save(need(), bp, setupLib()),
  // "Edit blueprint" (ADR 070): a draft of its own; nothing in the plan changes until the author approves
  'blueprint.editOpen': () => require('./core/blueprintEdit.cjs').open(need(), setupLib()),
  'blueprint.editSave': (/** @type {any} */ bp) => require('./core/blueprintEdit.cjs').save(need(), bp, setupLib()),
  'blueprint.editDiscard': () => { require('./core/blueprintEdit.cjs').discard(need()); return true; },
  'blueprint.editChanges': (/** @type {any} */ bp) => {
    const n = need(), e = require('./core/blueprintEdit.cjs');
    return e.changes(n.load('setup.json', null) || {}, e.inUse(n), validBlueprint(bp), setupLib());
  },
  'blueprint.editApply': (/** @type {any} */ bp, /** @type {string[]} */ approved) => {
    if (jobs.current?.kind === 'plan' && jobs.current.status === 'running') throw new Error('The planning session is thinking. Wait until it has answered, then apply your changes.');
    require('./core/blueprintEdit.cjs').apply(need(), validBlueprint(bp), Array.isArray(approved) ? approved.map(String) : [], setupLib(), planner);
    return plannerState();
  },
  // Cards for one field or list of a running plan (ADR 112)
  'cards.use': (/** @type {string} */ key, /** @type {any[]} */ items, /** @type {boolean} */ add) => {
    const n = need(), s = n.load('setup.json');
    require('./core/storyCards.cjs').use(s, String(key), items, !!add, planner.upsert);
    n.store('setup.json', s);
    planner.writeDocs(n, s);
    return plannerState();
  },
  // Six more story cards for one question, from the planner's AI (ADR 112)
  'cards.ideas': (/** @type {any} */ bp, /** @type {any} */ deck, /** @type {{ direction?: string, seen?: string[] }} */ o = {}) => jobs.start('cards', async job => {
    const b = require('./core/blueprint.cjs'), v = validBlueprint(bp), premise = need().load('setup.json', null)?.values?.['core.premise'];
    job.setStage('Thinking of more cards');
    const cards = await require('./core/storyCards.cjs').ideas(v, typeof deck === 'string' ? deck : { ...deck }, { direction: String(o.direction || '').slice(0, 600), seen: (Array.isArray(o.seen) ? o.seen : []).map(String), context: [b.compile(v, setupLib(), { audience: 'local', budget: 300, warnings: false }).text, premise && `Premise: ${premise}`].filter(Boolean).join('\n') },
      async q => (await llm.complete({ guard: { purpose: 'plan.cards' }, ...q, kind: 'plan', temperature: 0.9, maxTokens: 1500, signal: job.signal })).value);
    job.result = { deck: typeof deck === 'string' ? deck : deck?.id, cards };
    job.setStage(`${cards.length} new cards`);
  }).snapshot(),
  'blueprint.templates': () => require('./core/storySetup.cjs').loadUser(app.getPath('userData')),
  'blueprint.saveTemplate': (/** @type {any} */ item) => require('./core/storySetup.cjs').saveUser(app.getPath('userData'), item, storySetupLibrary()),
  'blueprint.deleteTemplate': (/** @type {string} */ id) => require('./core/storySetup.cjs').removeUser(app.getPath('userData'), String(id)),
  'blueprint.check': (/** @type {any} */ bp, /** @type {string[]} */ touched) => require('./core/blueprint.cjs').check(bp, setupLib(), Array.isArray(touched) ? touched : []),
  // "What the AI sees" on the review step: the planner's section for both backends and the [START] block
  'blueprint.preview': (/** @type {any} */ bp) => {
    const b = require('./core/blueprint.cjs'); const lib = setupLib();
    const v = validBlueprint(bp);
    return { claude: b.compile(v, lib, { audience: 'claude' }), local: b.compile(v, lib, { audience: 'local' }), start: b.startBlock(v, lib, []), seeds: b.seeds(v, lib) };
  },
  'cast.save': (/** @type {any} */ sheet) => require('./builders/sheets.cjs').save(need(), sheet, templateLibrary()),
  // The figure beside the sheet, drawn without Unreal (ADR 110). Adults only, decided here
  'cast.figure': (/** @type {any} */ sheet) => require('./studio/figure.cjs').figureOf(sheet, templateLibrary()),
  // a poster for readers (ADR 120): what can stand on it, a preview, and the picture for the Art folder
  'cast.posterInfo': (/** @type {string} */ id) => {
    const n = need(), P = require('./core/poster.cjs'), sheet = require('./builders/sheets.cjs').get(n, String(id));
    if (!sheet) throw new Error('Save the character first.');
    return { parts: P.PARTS, looks: Object.entries(P.LOOKS).map(([k, l]) => ({ id: k, title: l.title })), minor: !require('./studio/pictures.cjs').adult(sheet),
      pictures: picturesOf(n, sheet).map(p => ({ file: p.file, label: p.kind === 'studio' ? `Studio: ${p.title}` : `Painted, ${path.basename(p.file, '.png')}` })) };
  },
  'cast.poster': async (/** @type {string} */ id, /** @type {any} */ o) => {
    const r = await posterOf(need(), id, o);
    return { fits: r.fits, url: `data:image/jpeg;base64,${require('electron').nativeImage.createFromBuffer(r.png).resize({ width: 840, quality: 'best' }).toJPEG(88).toString('base64')}` };
  },
  'cast.posterSave': async (/** @type {string} */ id, /** @type {any} */ o) => {
    const n = need(), r = await posterOf(n, id, o);
    if (!r.fits) throw new Error('Not everything fits on the poster. Leave something out.');
    const file = require('./comfy/art.cjs').freeName(n, 'Art/Posters', `${require('./core/novel.cjs').safeName(r.sheet.name)} poster`);
    n.writeRaw(file, r.png);
    // with a painted picture on it the poster names its model too, so it counts as an AI picture (KDP)
    n.writeRaw(file.replace(/\.png$/, '.json'), JSON.stringify({ version: 1, kind: 'poster', character: r.sheet.name, title: 'Poster', from: r.from?.file, model: r.from?.model, license: r.from?.license, created: new Date().toISOString() }, null, 2) + '\n');
    return file;
  },
  'cast.delete': (/** @type {string} */ id) => require('./builders/sheets.cjs').remove(need(), id),
  'cast.preview': (/** @type {any} */ sheet, /** @type {number | null} */ chapter) => require('./builders/sheets.cjs').preview(need(), sheet, chapter == null ? null : Number(chapter), templateLibrary()),
  // "Fill from a description" (ADR 072): the answer is only proposed; the Cast view applies what the author takes
  'cast.describe': (/** @type {{ sheet: any, text: string, by: string }} */ o) => jobs.start('cast', async job => {
    need();
    const via = o.by === 'claude' ? 'claude' : 'local';
    job.setStage(`${via === 'claude' ? 'Claude' : o.by} is reading the description`);
    const ask = async (/** @type {any} */ q) => {
      if (q.explicit) await llm.assertPrivate(settings.get().ollamaHost, o.by);   // never a cloud model or another PC
      return (await llm.complete({ guard: { purpose: q.purpose }, system: q.system, prompt: q.prompt, schema: q.schema, kind: 'plan', temperature: 0.2, maxTokens: 2000,
        signal: q.signal, onStage: m => job.setStage(m), via, ...(via === 'local' ? { model: o.by } : {}) })).value;
    };
    job.result = await require('./builders/describe.cjs').describe(o.sheet, o.text, templateLibrary(), { by: via, ask, signal: job.signal });
    job.setStage('The description is sorted into the sheet. Take what you want.');
  }).snapshot(),
  // The novel's power system (M14, ADR 074)
  'powers.state': () => {
    const P = require('./builders/powers.cjs'), n = need();
    return { ...P.get(n), ...P.choices(templateLibrary(), require('./core/blueprint.cjs').load(n).blueprint, setupLib()) };
  },
  'powers.start': (/** @type {any} */ o) => require('./builders/powers.cjs').start(need(), { ids: (Array.isArray(o?.ids) ? o.ids : []).map(String), ladder: o?.ladder ? String(o.ladder) : undefined, replace: o?.replace === true }, templateLibrary()),
  'powers.save': (/** @type {any} */ system) => require('./builders/powers.cjs').save(need(), system),
  // Levels and loot (ADR 115): worked out here, kept in the power system
  'numbers.levels': (/** @type {any} */ leveling) => { const l = require('./core/levels.cjs'); return { kinds: l.KINDS, ...l.table(leveling || l.START) }; },
  'numbers.odds': (/** @type {any[]} */ entries, /** @type {number} */ tries) => require('./core/levels.cjs').odds(entries, tries),
  'numbers.roll': (/** @type {any[]} */ entries, /** @type {number} */ times) => require('./core/levels.cjs').roll(entries, times),
  // The novel's universe (M16, ADR 078)
  'world.state': () => {
    const lib = templateLibrary(), n = need(), bp = require('./core/blueprint.cjs').load(n).blueprint, pick = (/** @type {Map<string, any>} */ m, /** @type {(x: any) => string} */ more) => [...m.values()].map(x => ({ id: x.id, name: x.name, description: x.description, more: more(x) }));
    return { ...require('./world/store.cjs').list(n), laws: [...lib.laws.values()], celestial: [...lib.celestial.values()],
      cosmologies: pick(lib.cosmologies, c => c.layers.map((/** @type {any} */ l) => l.name).join(' · ')), presets: pick(lib.lawPresets, p => p.laws.map((/** @type {string} */ l) => lib.laws.get(l).name).join(' · ')),
      suggested: setupLib()?.byId.get(bp?.universe?.fromTemplate?.id)?.links?.cosmologies?.[0] || '' };
  },
  'world.start': (/** @type {any} */ o) => require('./world/store.cjs').start(need(), { cosmology: String(o?.cosmology), preset: String(o?.preset), world: String(o?.world || '') }, templateLibrary()),
  'world.add': (/** @type {any} */ o) => { const W = require('./world/store.cjs'), n = need(); const node = W.add(n, { parent: String(o?.parent), scale: String(o?.scale), name: String(o?.name || ''), ...(o?.template ? { template: String(o.template) } : {}), ...(o?.at ? { at: { lat: Number(o.at.lat), lon: Number(o.at.lon), km: Number(o.at.km) } } : {}) }); return { node, ...W.list(n) }; },
  'world.save': (/** @type {any} */ node) => { const n = need(), r = require('./world/store.cjs').save(n, node, templateLibrary()); canonPlaces(n); return r; },
  'world.remove': (/** @type {string} */ id) => { const W = require('./world/store.cjs'), n = need(); W.remove(n, String(id)); canonPlaces(n); return W.list(n); },
  'world.laws': (/** @type {string} */ id) => { const W = require('./world/store.cjs'); return W.lawsAt(W.list(need()).nodes, String(id), templateLibrary()); },
  // A star system with the author's planets on its orbits, or a galaxy (ADR 080)
  'world.space': (/** @type {string} */ id) => {
    const W = require('./world/store.cjs'), S = require('./world/space.cjs'), lib = templateLibrary(), { nodes } = W.list(need()), node = nodes.find(n => n.id === id), kids = nodes.filter(n => n.parent === id);
    if (!node || !['system', 'galaxy'].includes(node.scale)) throw new Error('This place is no longer there.');
    const star = lib.celestial.get(node.template) || lib.celestial.get(node.scale === 'system' ? 'yellow-dwarf' : 'spiral-galaxy');
    if (node.scale === 'galaxy') { const galaxy = S.make(node.generator, { seed: node.seed, type: star.id }); return { star, galaxy, rim: require('./world/travel.cjs').RIM(star.id), places: kids.slice(0, galaxy.places.length).map((k, i) => ({ id: k.id, name: k.name, at: galaxy.places[i] })) }; }
    const sys = S.make(node.generator, { seed: node.seed, star });
    return { star, system: { ...sys, ...S.settle(sys, kids.filter(k => k.scale === 'body'), lib) }, types: Object.fromEntries([...lib.celestial.values()].map(c => [c.id, { name: c.name, description: c.description, colour: c.colour }])) };
  },
  // A suggested planet becomes a place of the author's
  'world.keep': (/** @type {string} */ id, /** @type {number} */ slot) => {
    const W = require('./world/store.cjs'), S = require('./world/space.cjs'), lib = templateLibrary(), n = need(), { nodes } = W.list(n), node = nodes.find(x => x.id === id);
    if (node?.scale !== 'system') throw new Error('This place is no longer there.');
    const sys = S.make(node.generator, { seed: node.seed, star: lib.celestial.get(node.template) || lib.celestial.get('yellow-dwarf') });
    const o = S.settle(sys, nodes.filter(x => x.parent === id && x.scale === 'body'), lib).orbits.find((/** @type {any} */ x) => x.slot === slot);
    if (!o || o.body || o.type === 'asteroid-belt') throw new Error('This orbit is taken.');
    const made = W.add(n, { parent: id, scale: 'body', name: `${node.name} ${o.name}`, template: o.type, slot });
    return { node: made, ...W.list(n) };
  },
  // Peoples, towns and states; realms among the stars (ADR 082)
  'world.people': (/** @type {string} */ id) => { const n = need(); return require('./world/peoples.cjs').view(n, String(id), templateLibrary(), require('./builders/sheets.cjs').list(n).flatMap((/** @type {any} */ s) => (s.ancestry || []).map((/** @type {any} */ a) => a.race))).then((/** @type {any} */ v) => ({ ...v, inStory: require('./world/factions.cjs').list(n).filter(f => f.state?.place === String(id)).map(f => f.state.n) })); },
  // The main character's path (ADR 084)
  'path.view': () => pathView(),
  'path.save': (/** @type {any} */ p) => { require('./world/path.cjs').save(need(), { who: String(p?.who || ''), stops: Array.isArray(p?.stops) ? p.stops : [] }); canonPlaces(need()); return pathView(); },
  'world.known': (/** @type {number} */ upTo) => require('./world/known.cjs').known(need(), upTo),   // what readers know by then (ADR 138)
  // The offline map (ADR 086): the window makes the file, the author says where it goes
  'world.saveMap': async (/** @type {string} */ html, /** @type {number | undefined} */ upTo) => {
    const n = need();
    if (typeof html !== 'string' || !html.startsWith('<!DOCTYPE html>') || html.length > 200e6) throw new Error('The map could not be made.');
    const out = await saveDialog('Save the map', path.join(n.root, `${require('./core/novel.cjs').safeName(n.title())} map${upTo ? ` up to chapter ${Number(upTo)}` : ''}.html`), [{ name: 'Web page', extensions: ['html'] }]);
    if (!out) return null;
    fs.writeFileSync(out, html, 'utf8'); shell.showItemInFolder(out);
    return { file: path.basename(out), mb: Buffer.byteLength(html) / 1e6 };
  },
  // Maps as pages (ADR 087): saved as a file, or kept in the novel for the book
  'world.printSave': async (/** @type {{ kind: string, name: string, data: string }} */ o) => {
    const n = need(), svg = o?.kind === 'svg', data = svg ? Buffer.from(String(o.data), 'utf8') : book.pngOf(o?.data);
    if (svg && !String(o.data).startsWith('<svg')) throw new Error('The map could not be made.');
    const out = await saveDialog('Save the map', path.join(n.root, `${require('./core/novel.cjs').safeName(String(o.name || 'Map'))}.${svg ? 'svg' : 'png'}`), [svg ? { name: 'SVG', extensions: ['svg'] } : { name: 'PNG', extensions: ['png'] }]);
    if (!out) return null;
    fs.writeFileSync(out, data); shell.showItemInFolder(out);
    return path.basename(out);
  },
  'world.printBook': (/** @type {{ place: string, name: string, title: string, data: string }} */ o) => book.addMap(need(), { place: String(o?.place || ''), name: String(o?.name || ''), title: String(o?.title || ''), png: book.pngOf(o?.data) }),
  // Story ideas for a place (ADR 085)
  'world.ideas': (/** @type {string} */ id, /** @type {number} */ round) => require('./world/hooks.cjs').ideas(need(), String(id), Number(round) || 0, templateLibrary()),
  'world.wordIdeas': (/** @type {{ id: string, round: number, by: string }} */ o) => jobs.start('ideas', async job => {
    const n = need(), via = o.by === 'claude' ? 'claude' : 'local';
    job.setStage(`${via === 'claude' ? 'Claude' : o.by} is thinking about this place`);
    const ask = async (/** @type {any} */ q) => (await llm.complete({ guard: { purpose: q.purpose }, system: q.system, prompt: q.prompt, schema: q.schema, kind: 'plan', temperature: 0.8, maxTokens: 3000,
      signal: q.signal, onStage: m => job.setStage(m), via, ...(via === 'local' ? { model: o.by } : {}) })).value;
    job.result = { place: String(o.id), cards: await require('./world/hooks.cjs').worded(n, String(o.id), Number(o.round) || 0, templateLibrary(), { by: via, ask, signal: job.signal }) };
    job.setStage('Ideas are ready. Keep the ones you like.');
  }).snapshot(),
  'world.ideaToRoadmap': (/** @type {any} */ idea) => {
    const n = need(), title = String(idea?.title || '').trim(), map = roadmap.normalize(n.load('roadmap.json', null));
    if (!title) throw new Error('Give the idea a title first.');
    map.nodes.push({ id: roadmap.newID('thread', title), kind: 'thread', title, summary: String(idea.text || '') });
    n.store('roadmap.json', map);
    return true;
  },
  // Region maps (ADR 081): made from the planet, or imported from Azgaar's Fantasy Map Generator
  'world.region': (/** @type {string} */ id) => require('./world/regions.cjs').view(need(), String(id), templateLibrary()),
  'world.keepTown': (/** @type {string} */ id, /** @type {number} */ key) => require('./world/regions.cjs').keep(need(), String(id), Number(key), templateLibrary()),
  'world.import': async (/** @type {string} */ id) => {
    const n = need(), r = await dialog.showOpenDialog(win, { title: 'A map from Azgaar’s Fantasy Map Generator (JSON, Full)', properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
    return r.canceled ? null : require('./world/regions.cjs').importMap(n, String(id), r.filePaths[0], templateLibrary());
  },
  // One planet from its seed (ADR 079): made in a worker, never stored
  'world.planet': async (/** @type {string} */ id) => {
    const W = require('./world/store.cjs'), P = require('./world/planet.cjs'), lib = templateLibrary(), { nodes } = W.list(need());
    const node = nodes.find(n => n.id === id), type = lib.celestial.get(node?.template);
    if (!node || node.scale !== 'body') throw new Error('This place is no longer there.');
    const input = P.inputOf(node, W.lawsAt(nodes, id, lib).laws, lib);
    if (!input) return { planet: null, why: `${type?.name || 'This'} has no ground to make a map of.` };
    const planet = await require('./world/planets.cjs').planet(node.generator, input), s = P.summary(planet, input.biomes);
    const { biomes, ...rest } = input;
    return { planet, input: rest, biomes: biomes.map(b => ({ id: b.id, name: b.name, description: b.description, colour: b.colour })), density: lib.energyDensity.map((/** @type {any} */ d) => ({ name: d.name, value: d.value })), disc: type?.params.shape === 'disc',
      summary: { water: s.water, biomes: s.biomes.map(b => ({ ...b, name: lib.biomes.get(b.id).name })) } };
  },
  // The novel's skill library (M14 item 10, ADR 075)
  'skills.library': () => require('./builders/skills.cjs').library(need(), templateLibrary()),
  'skills.save': (/** @type {any} */ skill) => require('./builders/skills.cjs').save(need(), skill, templateLibrary()),
  'skills.remove': (/** @type {string} */ id) => require('./builders/skills.cjs').remove(need(), String(id), templateLibrary()),
  'skills.suggest': (/** @type {{ sheet: any, by: string }} */ o) => jobs.start('skills', async job => {
    const n = need(), via = o.by === 'claude' ? 'claude' : 'local';
    job.setStage(`${via === 'claude' ? 'Claude' : o.by} is choosing among the skills that fit`);
    const ask = async (/** @type {any} */ q) => (await llm.complete({ guard: { purpose: q.purpose }, system: q.system, prompt: q.prompt, schema: q.schema, kind: 'plan', temperature: 0.7, maxTokens: 2500,
      signal: q.signal, onStage: m => job.setStage(m), via, ...(via === 'local' ? { model: o.by } : {}) })).value;
    job.result = await require('./builders/skillAdvice.cjs').suggest(n, o.sheet, templateLibrary(), { by: via, ask, signal: job.signal });
    job.setStage('Skills suggested. Plan the ones you like.');
  }).snapshot(),
  // Export to Story Bible (M14b, ADR 076): the review, and writing what the author ticked
  'bible.preview': () => require('./builders/storyBible.cjs').preview(need(), templateLibrary(), planner.blank),
  'bible.export': (/** @type {{ stamp: string, take: Record<string, number[]> }} */ o) => {
    if (jobs.current?.kind === 'plan' && jobs.current.status === 'running') throw new Error('The planning session is thinking and may change the Story Bible. Export when it has answered.');
    ownWrites.set('Story Bible.md', Date.now());
    return require('./builders/storyBible.cjs').apply(need(), templateLibrary(), { stamp: String(o?.stamp), take: o?.take || {} }, planner.blank);
  },
  // What the Story Bible still lacks (ADR 077): the list, the brainstorm question of one gap, and the author's answer
  'bible.gaps': () => require('./builders/storyBible.cjs').gaps(need()),
  'bible.gapCard': (/** @type {any} */ gap) => require('./builders/storyBible.cjs').gapCard(need(), gap),
  'bible.fill': (/** @type {any} */ gap, /** @type {string} */ value) => { ownWrites.set('Story Bible.md', Date.now()); return require('./builders/storyBible.cjs').fill(need(), gap, String(value ?? '')); },
  // "Import cast" (ADR 073): who the novel knows without a sheet, and draft sheets for those picked
  'cast.known': () => require('./builders/importCast.cjs').known(need(), templateLibrary()),
  'cast.import': (/** @type {any[]} */ picks) => require('./builders/importCast.cjs').make(need(), (Array.isArray(picks) ? picks : []).map(p => ({ name: String(p?.name), ...(p?.race ? { race: String(p.race) } : {}) })), templateLibrary()).length,
  'cast.newId': (/** @type {string} */ name) => require('./builders/sheets.cjs').newId(need(), name),
  // What the Cast view's pickers offer: names and the few fields they show, not the whole library
  'cast.library': () => {
    const l = templateLibrary();
    const pick = (/** @type {Map<string, any>} */ m, /** @type {(x: any) => any} */ f) => [...m.values()].map(f).sort((a, b) => a.name.localeCompare(b.name));
    return {
      races: pick(l.races, r => ({ id: r.id, name: r.name, family: r.family, statMods: r.statMods, colours: { skin: r.look.skin, eyes: r.look.eyes, hair: r.look.hair }, presets: Object.fromEntries(['male', 'female'].map(x => [x, (({ heightCm, weightKg, build, muscle, bodyFat }) => ({ heightCm, weightKg, build, muscle, bodyFat }))(r.presets[x])])) })),
      overlays: pick(l.overlays, o => ({ id: o.id, name: o.name })),
      traits: pick(l.traits, t => ({ id: t.id, name: t.name, kind: t.kind, category: t.category, description: t.description })),
      outfits: pick(l.outfits, o => ({ id: o.id, name: o.name, removable: o.removable })),
      skeletons: pick(l.skeletons, s => ({ id: s.id, name: s.name })),
      manaLayouts: pick(l.manaLayouts, m => ({ id: m.id, name: m.name })),
      parts: require('./studio/assets.cjs').partChoices(l.parts),
      relations: pick(l.relations, r => ({ id: r.id, name: r.name })),
      psychology: require('./builders/psych.cjs').forCast(l, setupLib().byId),
    };
  },
  // Cast psychology (ADR 059): advisory realism checks for one sheet, run on every change like blueprint.check
  'cast.checkPsych': (/** @type {any} */ sheet) => require('./builders/psych.cjs').checkPsych(sheet, templateLibrary()),
  // B5: what the writer gets, the empty Story Bible fields the profile fills, and the question for "Brainstorm this"
  'cast.portrayal': (/** @type {any} */ sheet) => require('./builders/psych.cjs').card(sheet, templateLibrary()),
  'cast.seedBible': (/** @type {string} */ id) => {
    const n = need();
    const s = n.load('setup.json', null);
    if (!s) throw new Error('Start planning first: the Story Bible is made there.');
    const sheet = require('./builders/sheets.cjs').get(n, id);
    const filled = require('./builders/psych.cjs').seedBible(s, sheet, templateLibrary(), planner);
    if (filled.length) { s.reviewed = false; n.store('setup.json', s); planner.writeDocs(n, s); planner.syncRoadmap(n, s); }
    return filled;
  },
  'cast.brainstormCard': (/** @type {any} */ sheet, /** @type {string} */ part) => require('./builders/psych.cjs').brainstormCard(sheet, templateLibrary(), String(part)),
  'cast.resolve': (/** @type {string} */ id, /** @type {number | null} */ chapter) => require('./builders/sheets.cjs').resolve(need(), id, chapter == null ? null : Number(chapter), templateLibrary()),
  // Talk to a character as they are in a chapter (ADR 144): a model on this PC, and nothing changes the novel
  'talk.about': (/** @type {string} */ id, /** @type {number} */ chapter) => { const n = need(), t = require('./core/characterTalk.cjs'); return { knows: t.background(n, id, Number(chapter) || 0, templateLibrary()).knows, messages: t.thread(n, id, Number(chapter) || 0) }; },
  'talk.send': (/** @type {{ id: string, chapter: number, message: string }} */ o) => jobs.start('character-talk', async job => {
    const n = need(), s = settings.get(), t = require('./core/characterTalk.cjs'), model = s.ollamaModel || s.helperModel;
    const id = String(o.id), chapter = Number(o.chapter) || 0;
    job.result = { id, chapter };
    const play = t.localChat({ host: s.ollamaHost, model, numCtx: Number(s.numCtx) || 16384, signal: job.signal });
    await t.send(n, { id, chapter, message: String(o.message || '') }, { by: model, lib: templateLibrary(), chat: async messages => {
      if (model) await require('./ai/residency.cjs').ensureOnly(s.ollamaHost, model, { onStage: m => job.setStage(m), signal: job.signal });
      job.setStage('Thinking about an answer…');
      return play(messages);
    } });
    job.setStage('Answered.');
  }).snapshot(),
  'talk.clear': (/** @type {string} */ id, /** @type {number} */ chapter) => require('./core/characterTalk.cjs').clear(need(), id, Number(chapter) || 0),
  // how names are spoken when the chapter is read aloud (ADR 148), and the names the novel knows as suggestions
  'spoken.list': () => { const n = need(), c = require('./core/director.cjs').context(n).codex; return { list: require('./core/spokenNames.cjs').list(n), names: [...new Set(c.flatMap((/** @type {any} */ e) => [e.name, ...(e.aliases || [])]).filter(Boolean))] }; },
  'spoken.set': (/** @type {string} */ word, /** @type {string} */ as) => require('./core/spokenNames.cjs').set(need(), word, as),
  'codex.list': () => require('./core/director.cjs').context(need()).codex,
  'codex.cards': (/** @type {string} */ rel) => {
    const n = need(), at = n.chapterPaths().indexOf(rel), ctx = require('./core/director.cjs').context(n);
    return require('./core/codex.cjs').cards(ctx.codex, at < 0 ? ctx.nextNumber : at + 1, require('./comfy/art.cjs').gallery(n).filter((/** @type {any} */ g) => g.reference));
  },
  // The names Ctrl+K knows (ADR 145), with what the codex says of them by a chapter (null: now), never later
  'find.names': (/** @type {number | null} */ chapter) => {
    const n = need(), ctx = require('./core/director.cjs').context(n), sheets = require('./builders/sheets.cjs').list(n);
    const lower = (/** @type {any} */ x) => String(x || '').toLowerCase(), groups = new Set(factionLists(n).factions.map((/** @type {any} */ f) => lower(f.name)));
    const known = require('./core/codex.cjs').cards(ctx.codex, chapter ? Number(chapter) : ctx.nextNumber).map((/** @type {any} */ c) => {
      const s = sheets.find((/** @type {any} */ x) => [x.name, ...(x.aliases || [])].some(a => c.names.some((/** @type {string} */ b) => lower(a) === lower(b))));
      return { name: c.name, names: [...new Set([...c.names, ...(s ? [s.name, ...(s.aliases || [])] : [])])], kind: groups.has(lower(c.name)) ? 'faction' : s ? 'character' : c.kind, sheet: s?.id || '', text: c.text };
    });
    const have = new Set(known.map((/** @type {any} */ k) => k.sheet)), named = new Set(known.map((/** @type {any} */ k) => lower(k.name)));
    return [...known, ...sheets.filter((/** @type {any} */ s) => !have.has(s.id)).map((/** @type {any} */ s) => ({ name: s.name, names: [s.name, ...(s.aliases || [])], kind: 'character', sheet: s.id, text: s.role || '' })),
      ...factionLists(n).factions.filter((/** @type {any} */ f) => !named.has(lower(f.name))).map((/** @type {any} */ f) => ({ name: f.name, names: [f.name], kind: 'faction', sheet: '', text: '' }))];
  },
  'codex.save': (/** @type {any} */ entry) => {
    const n = need();
    const cx = require('./core/codex.cjs');
    const e = cx.validate(entry);
    const all = require('./core/director.cjs').context(n).codex;
    const next = all.some((/** @type {any} */ x) => x.id === e.id) ? all.map((/** @type {any} */ x) => x.id === e.id ? { ...e, seeded: false } : x) : [...all, { ...e, id: e.id || `entry-${Date.now()}`, seeded: false }];
    n.store(cx.STORE, next);
    return next;
  },
  'codex.preview': (/** @type {string} */ text, /** @type {string[]} */ manual) => { const ctx = require('./core/director.cjs').context(need()); return { chapter: ctx.nextNumber, rows: require('./core/codex.cjs').select(ctx.codex, { text: String(text || ''), chapter: ctx.nextNumber, budget: 1500, manual: manual || [] }).map((/** @type {any} */ r) => ({ ...r, text: undefined })) }; },
  'context.log': () => need().load('inkwright/context-log.json', []),
  'write.log': () => pipeline.chapterLog(need()),
  'write.ledger': value => { const n = need(); if (value) { n.store('ledger.json', value); n.write('Progression Ledger.md', pipeline.renderLedger(value, n.title()), 'edit', 'Ledger edited in Inkwright'); } return n.load('ledger.json', { current: {}, perChapter: [], items: [] }); },
  // Stat history: worked out from the ledger, chapter by chapter
  'stats.history': () => require('./core/statHistory.cjs').history(need().load('ledger.json', null)),
  // imagined changes (ADR 136): the same rows, and where level and experience no longer fit together. Nothing is written.
  'stats.whatIf': (/** @type {any[]} */ list) => {
    const n = need(), curve = require('./builders/powers.cjs').get(n).system?.leveling, { mismatch } = require('./core/levels.cjs');
    return require('./core/statHistory.cjs').history(n.load('ledger.json', null), Array.isArray(list) ? list.slice(0, 50) : [])
      .map(p => ({ ...p, rows: p.rows.map(r => ({ ...r, note: curve ? mismatch(curve, r.values, p.name) : '' })) }));
  },
  'stats.window': (/** @type {string} */ who, /** @type {number} */ chapter) => { const h = require('./core/statHistory.cjs'); return h.statusWindow(statPerson(who), Number(chapter) || 0); },
  'stats.csv': (/** @type {string} */ who) => {
    const n = need(), p = statPerson(who), file = `Upload/Stats/${require('./core/novel.cjs').safeName(p.name)} - stat history.csv`;
    n.writeRaw(file, require('./core/statHistory.cjs').csv(p));
    shell.showItemInFolder(n.abs(file));
    return file;
  },
  'job.current': () => jobs.current?.snapshot() || null,
  'job.background': () => jobs.background?.snapshot() || null,
  'job.cancel': (/** @type {string | undefined} */ id) => { if (id) jobs.cancel(id); else jobs.current?.cancel(); return true; },
  'job.stopAfter': () => { if (jobs.current) { jobs.current.stopAfter = true; jobs.current.say('Will stop after this chapter.', 'warn'); } return true; },
  'job.useLocal': () => { jobs.current?.useLocal(); return true; },
  'stream.cancel': id => { streams.get(id)?.abort(); return true; },
  'agent.run': prompt => jobs.start('agent', async job => {
    if (replay.active()) throw new Error(replay.NONE);
    if (llm.backend() !== 'claude') throw new Error('The Claude agent needs the Claude backend (Settings).');
    const n = need();
    const review = require('./core/agentReview.cjs');
    // The agent works in a copy; nothing reaches the novel until the author accepts it (ADR 033).
    const work = review.prepare(n, guard.current());
    let r;
    try {
      job.setStage('Claude is working on a copy of your novel');
      r = await claude.agent({ guard: { purpose: 'agent' }, prompt, cwd: work.dir, signal: job.signal, onLine: l => job.say(l.text, l.kind === 'tool' ? 'tool' : 'info'),
        system: `You are working in a copy of the Markdown files of the novel "${n.title()}" for its author. Chapters are Markdown files in "${n.chapterFolder()}"; the Story Bible, Style Guide and Series Planning are in the root. Do exactly what the author asks, change only what is needed, keep canon, and say briefly what you changed. Apply the anti-AI style rules to anything you write:\n${require('./core/knowledge.cjs').antiAISheet()}` });
    } catch (e) { review.discard(work); throw e; }
    const rv = review.collect(n, work, { prompt, summary: r.text });
    job.result = { ...r, review: rv.changes.length };
    job.say(r.text, 'headline');
    job.say(rv.changes.length ? `${rv.changes.length} file${rv.changes.length === 1 ? '' : 's'} changed. Nothing is saved until you accept the changes in the Claude agent panel.` : 'Claude changed no files.', 'info');
  }).snapshot(),
  'agent.review': () => require('./core/agentReview.cjs').state(need()),
  'agent.decide': (/** @type {string} */ id, /** @type {'accept' | 'reject'} */ how, /** @type {string} */ text) => decideAgent((rv, n, o) => rv.decide(n, id, how === 'accept' ? 'accept' : 'reject', { ...o, text })),
  'agent.decideAll': (/** @type {'accept' | 'reject'} */ how) => decideAgent((rv, n, o) => rv.decideAll(n, how === 'accept' ? 'accept' : 'reject', o)),

  // roadmap
  'roadmap.state': () => roadmapState(),
  // story graph and Obsidian notes (ADR 031)
  'graph.state': () => {
    const n = need();
    const vault = require('./core/vault.cjs');
    const g = vault.graph(n);
    const pictures = require('./comfy/art.cjs').gallery(n);
    return {
      nodes: g.nodes.map(x => ({ ...x, image: x.image ? appPage.mediaUrl(x.image) : '', note: x.kind === 'chapter' ? '' : vault.notePath(x),
        pictures: pictures.filter((/** @type {any} */ p) => p.kind === 'moment' && x.kind === 'event' && p.title === x.title).slice(0, 3).map((/** @type {any} */ p) => appPage.mediaUrl(p.file)) })),
      arcs: require('./core/memory.cjs').spans(n, n.chapters().length),
      links: g.links, people: factionLists(n), storyNotes: !!n.settings.storyNotes, exported: n.load(vault.MANIFEST, null)?.exported || null,
    };
  },
  'graph.export': (/** @type {boolean | undefined} */ keep) => {
    const n = need();
    if (typeof keep === 'boolean') n.saveSettings({ storyNotes: keep });
    return require('./core/vault.cjs').exportNotes(n);
  },
  // The factions of the story (ADR 083)
  'factions.add': (/** @type {string} */ name) => require('./world/factions.cjs').add(need(), { name: String(name || '') }),
  'factions.save': (/** @type {any} */ f) => { require('./world/factions.cjs').save(need(), f); return true; },
  'factions.remove': (/** @type {string} */ id) => { require('./world/factions.cjs').remove(need(), String(id)); return true; },
  'factions.adopt': (/** @type {string} */ place, /** @type {number} */ k) => { const n = need(); return require('./world/peoples.cjs').view(n, String(place), templateLibrary()).then((/** @type {any} */ v) => require('./world/factions.cjs').adopt(n, v, String(place), Number(k))); },
  'graph.reveal': () => { const n = need(); shell.openPath(n.exists('Story Notes') ? n.abs('Story Notes') : n.root); return true; },
  // Obsidian's own link opens the novel folder as a vault (Obsidian asks before it adds a new vault)
  'graph.obsidian': () => shell.openExternal(`obsidian://open?path=${encodeURIComponent(need().root)}`).then(() => true, () => false),
  // Revision passes (ADR 117): local checks only, no model
  'revision.state': (/** @type {string} */ pass) => require('./core/revision.cjs').state(need(), pass ? String(pass) : undefined),
  'revision.look': (/** @type {string} */ pass, /** @type {string} */ rel) => require('./core/revision.cjs').look(need(), String(pass), String(rel), templateLibrary),
  'revision.tick': (/** @type {string} */ pass, /** @type {string} */ rel, /** @type {boolean} */ on) => require('./core/revision.cjs').tick(need(), String(pass), String(rel), on === true),
  'revision.restart': (/** @type {string} */ pass) => require('./core/revision.cjs').restart(need(), String(pass)),
  'revision.own': (/** @type {any} */ o) => require('./core/revision.cjs').own(need(), { question: o?.question, remove: o?.remove ? String(o.remove) : undefined }),
  'plotlines.get': () => require('./core/plotlines.cjs').load(need()),
  'plotlines.plan': (/** @type {string} */ id, /** @type {number} */ number, /** @type {boolean} */ on) => require('./core/plotlines.cjs').plan(need(), String(id), Number(number), on === true),
  'roadmap.save': map => { const n = need(); n.store('roadmap.json', roadmap.normalize(map)); n.writeData('ROADMAP.md', roadmap.markdown(map, n.chapterPaths(), n.title(), [])); return roadmapState(); },
  // when an event happens, where that is not when it is told (ADR 137)
  'roadmap.happens': (/** @type {string} */ id, /** @type {string} */ how, /** @type {string | null} */ to) => { require('./core/storyOrder.cjs').set(need(), String(id), String(how || ''), to == null ? null : String(to)); return roadmapState(); },
  'roadmap.settle': (accept, reject) => { const n = need(); const map = roadmap.settle(roadmap.normalize(n.load('roadmap.json', null)), { accept, reject }); n.store('roadmap.json', map); return roadmapState(); },
  'roadmap.ignore': (id, untilChapter) => { const n = need(); const map = roadmap.normalize(n.load('roadmap.json', null)); map.ignored = [...(map.ignored || []).filter(x => x.split('@')[0] !== id), untilChapter ? `${id}@${untilChapter}` : id]; n.store('roadmap.json', map); return roadmapState(); },
  'roadmap.map': paths => jobs.start('map', async job => {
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
  'style.run': text => style.run(need(), text, { templates: templateLibrary }),
  'style.lint': text => lint.check(text, lint.countWords(text), { banned: (need().load('setup.json', null)?.lists?.banned || []).map(e => e.name), own: require('./core/ownNames.cjs').ownNames(need(), templateLibrary) }),
  'style.stats': text => style.stats(text, need().settings),
  'eval.text': (/** @type {string} */ text) => require('./core/proseEval.cjs').metrics(text),
  'style.checks': () => style.checks(need()),
  'style.feedback': (checkId, action, excerpt, forever) => { style.feedback(need(), checkId, action, excerpt, forever); return true; },
  'style.muted': () => style.muted(need()),
  'style.unmute': (/** @type {string} */ checkId, /** @type {string} */ text) => style.unmute(need(), checkId, text),
  'style.toggle': (id, on) => { style.toggle(need(), id, on); return style.checks(need()); },
  'style.reset': id => { style.resetLearning(need(), id); return style.checks(need()); },
  'style.saveRule': rule => { style.saveCustom(need(), rule); return style.checks(need()); },
  'style.removeRule': id => { style.removeCustom(need(), id); return style.checks(need()); },
  'style.canon': text => { const n = need(); const c = checks.canonFrom(n.load('setup.json', null), roadmap.normalize(n.load('roadmap.json', null))); return checks.canonHits(text, c); },
  // Reference library (ADR 063): the author's own books, picked in main's own dialog, stored in <userData>/library
  'refs.state': () => {
    const s = settings.get(); const sv = require('./library/service.cjs');
    return { ...sv.using(app.getPath('userData'), st => ({ books: st.list(), noteCount: st.noteCount(), notes: st.notes(20) })), local: sv.writerIsLocal(s), on: s.references !== false, tokens: sv.budget(s.referenceTokens) };
  },
  'refs.import': async (/** @type {'folder' | 'files'} */ what) => {
    const r = await dialog.showOpenDialog(win, what === 'folder' ? { title: 'Choose the folder with your books', properties: ['openDirectory'] }
      : { title: 'Add EPUB books', properties: ['openFile', 'multiSelections'], filters: [{ name: 'EPUB books', extensions: ['epub'] }] });
    if (r.canceled || !r.filePaths.length) return null;
    const sv = require('./library/service.cjs');
    const files = what === 'folder' ? sv.scan(/** @type {string} */ (r.filePaths[0])) : r.filePaths.map(f => sv.place(f));
    if (!files.length) throw new Error('No EPUB books were found in that folder.');
    return refsImportJob(files).snapshot();
  },
  'refs.rate': (/** @type {string} */ sha, /** @type {number} */ value, /** @type {number} */ count) => {
    const v = Number(value), c = Math.round(Number(count));
    if (!(v >= 0 && v <= 5) || !(c >= 0)) throw new Error('A rating goes from 0 to 5, with the number of people who rated.');
    require('./library/service.cjs').using(app.getPath('userData'), st => st.setRatings(String(sha), c ? [{ source: 'author', value: v, count: c }] : []));
    return true;
  },
  'refs.remove': (/** @type {string} */ sha) => { require('./library/service.cjs').using(app.getPath('userData'), st => st.removeBook(String(sha))); return true; },
  'refs.notes': (/** @type {number} */ count) => refsNotesJob(Math.max(1, Math.min(1000, Math.round(Number(count)) || 100))).snapshot(),
  'refs.ratings': (/** @type {number} */ count) => refsRatingsJob(Math.max(1, Math.min(1000, Math.round(Number(count)) || 20))).snapshot(),
  'refs.block': (/** @type {number} */ id, on = true) => { require('./library/service.cjs').using(app.getPath('userData'), st => st.block(Number(id), on !== false)); return true; },
  'refs.browse': (/** @type {any} */ o) => require('./library/service.cjs').using(app.getPath('userData'), st => require('./library/browse.cjs').browse(st, o || {})),
  'refs.seen': (/** @type {any[]} */ refs) => require('./library/service.cjs').seen(app.getPath('userData'), refs),
  'refs.passage': (/** @type {number} */ id) => require('./library/service.cjs').using(app.getPath('userData'), st => st.text(Number(id))),
  'refs.try': (/** @type {string} */ text) => { const sv = require('./library/service.cjs'); return sv.using(app.getPath('userData'), st => require('./library/pick.cjs').pick(st, { text: String(text || '').slice(0, 5000), tokens: sv.budget(settings.get().referenceTokens) })); },
  // Voice Lab (ADR 060, C1): books are picked in main's own dialog and stored in <userData>/voice-lab, never in a novel
  'voiceLab.books': () => require('./voice/books.cjs').list(app.getPath('userData')),
  'voiceLab.import': async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Add EPUB books by one author', properties: ['openFile', 'multiSelections'], filters: [{ name: 'EPUB books', extensions: ['epub'] }] });
    if (r.canceled || !r.filePaths.length) return null;
    return require('./voice/books.cjs').importFiles(app.getPath('userData'), r.filePaths);
  },
  'voiceLab.remove': (/** @type {string} */ sha) => { require('./voice/scenes.cjs').remove(app.getPath('userData'), String(sha)); return require('./voice/books.cjs').remove(app.getPath('userData'), String(sha)); },
  'voiceLab.sceneTypes': () => require('./voice/scenes.cjs').sceneTypes(),
  'voiceLab.scenes': (/** @type {string} */ sha) => require('./voice/scenes.cjs').load(app.getPath('userData'), String(sha)),
  'voiceLab.classify': (/** @type {string} */ sha) => voiceLabClassifyJob(String(sha)).snapshot(),
  // C4: training data and the training-tools check (it only looks; nothing is installed)
  'voiceLab.dataset': (/** @type {string[]} */ shas, /** @type {{ standIns?: boolean }} */ o) => voiceLabDatasetJob((shas || []).map(String), !!o?.standIns).snapshot(),
  // Inkwright Studio (M15 PR 13, ADR 050): Unreal Engine + MetaHuman in its own window, reached over Remote Control
  'studio.status': async () => studioStatus(),
  'studio.chooseProject': async () => {
    const r = await dialog.showOpenDialog(win, { title: 'The Inkwright Studio project folder', properties: ['openDirectory'] });
    if (!r.canceled && r.filePaths[0]) {
      if (!require('./studio/bridge.cjs').findProject(r.filePaths[0])) throw new Error('That folder has no Unreal project (.uproject) in it. Pick the Inkwright Studio folder.');
      settings.set({ studioProject: r.filePaths[0] });
    }
    return studioStatus();
  },
  'studio.open': async () => {
    const st = await studioStatus();
    if (st.bridge || st.started) return st;
    if (!st.engine) throw new Error('Unreal Engine 5 was not found on this PC. Install it with MetaHuman from the Epic Games Launcher (see docs/UNREAL-STUDIO.md).');
    if (!st.project) throw new Error('Pick the Inkwright Studio project folder first.');
    const B = require('./studio/bridge.cjs');
    const uproject = /** @type {string} */ (B.findProject(st.project));
    // Studio's own files, as this version of Inkwright needs them (ADR 097)
    /** @type {{ updated: string[], kept: string[], backup: string } | null} */ let files = null; let filesProblem = '';
    try { const F = require('./studio/files.cjs'); files = F.sync(F.source({ isPackaged: app.isPackaged, resourcesPath: process.resourcesPath }), path.dirname(uproject)); }
    catch (e) { filesProblem = `The files of Inkwright Studio could not be updated (${/** @type {any} */ (e)?.code || 'error'}). Studio opens with the old ones.`; }
    // The Choices panel's lists (races, overlays, parts), read by Studio when it starts
    try {
      fs.mkdirSync(path.join(st.project, 'Saved'), { recursive: true });
      fs.writeFileSync(path.join(st.project, 'Saved', 'inkwright-library.json'), JSON.stringify(require('./studio/choices.cjs').panelLibrary(templateLibrary())));
    } catch { /* the panel falls back to the races it already knows */ }
    await require('./comfy/gpuQueue.cjs').queue().run('studio', async () => {
      studioChild = B.launch({ exe: st.engine.exe, uproject });
      studioChild.on('exit', () => { studioChild = null; });
    });
    return { ...await studioStatus(), files, filesProblem };
  },
  // Stops only the Studio Inkwright started; a Studio the author opened by hand is theirs to close
  'studio.close': async () => { studioLink?.stop(''); studioChild?.kill(); studioChild = null; return studioStatus(); },
  // Show in Studio: shapes the character and links it to Studio's Choices panel (14b, ADR 056). Choices made there are
  // checked and saved here, like the Cast view's Save; the window hears about each save ('studio' event).
  // `show`: what glows through the skin (ADR 106); kept while the character is linked
  'studio.apply': async (/** @type {string} */ id, /** @type {any} */ asked = {}) => {
    const show = require('./studio/inside.cjs').wanted(asked);
    const B = require('./studio/bridge.cjs');
    const sheets = require('./builders/sheets.cjs');
    const lib = templateLibrary();
    const n = need();
    const own = () => { if (novel !== n) { studioLink?.stop('Another novel is open, so the Studio character is no longer linked.'); throw new Error('Another novel is open now.'); } return n; };
    studioLink?.stop('');
    studioLink = require('./studio/link.cjs').createLink({
      call: (fn, p, o) => studioClient().call(fn, p, o),
      load: x => sheets.get(own(), x),
      save: sh => sheets.save(own(), sh, lib),
      preview: sh => sheets.preview(own(), sh, null, lib),
      payload: sh => B.applyPayload(sh, lib, studioAssets(), show),
      race: sh => lib.races.get(require('./studio/metahuman.cjs').baseRace(sh) || '') ?? null,
      onSaved: x => send('studio', { saved: x }),
      onStop: reason => send('studio', { stopped: reason }),
    });
    const sheet = sheets.get(n, String(id));
    studioStage = null;
    const r = await studioLink.start(String(id));
    studioStage = { novel: n, ids: [String(id)] };
    return { ...r, problems: B.partProblems(r.report?.parts, r.report), notes: B.applyPayload(sheet, lib, [], show).metahuman.notes, linked: String(id) };
  },
  // The cast side by side (ADR 109). Nobody is linked: the panel and the sliders belong to one character
  'studio.lineup': async (/** @type {any} */ ids, /** @type {any} */ asked = {}) => {
    const L = require('./studio/lineup.cjs');
    L.pick(ids);
    const show = require('./studio/inside.cjs').wanted(asked);
    const B = require('./studio/bridge.cjs');
    const sheets = require('./builders/sheets.cjs');
    const lib = templateLibrary();
    const n = need();
    studioLink?.stop('');
    studioStage = null;
    const r = await L.run(ids, {
      load: id => sheets.get(n, id),
      payload: sh => B.applyPayload(sh, lib, studioAssets(), show),
      problems: B.partProblems,
      call: (fn, p, o) => { if (novel !== n) throw new Error('Another novel is open now.'); return studioClient().call(fn, p, o); },
      onStep: s => send('studio', { lineup: s }),
    });
    studioStage = { novel: n, ids: r.ids };
    return r;
  },
  // Pictures of whoever stands on the stage (ADR 111), into the novel's Art folder. The ages are read again: the sheet may have changed
  'studio.pictures': async (/** @type {any} */ shots) => {
    const n = need(), on = studioStage && studioStage.novel === n ? studioStage.ids : [];
    if (studioShooting) throw new Error('Studio is still taking the pictures before.');
    const P = require('./studio/pictures.cjs'), root = path.join(app.getPath('userData'), 'studio-pictures'), temp = path.join(root, String(Date.now()));
    studioShooting = true;
    try {
      studioTurn = null;
      if (fs.existsSync(root)) for (const old of fs.readdirSync(root)) P.clear(path.join(root, old));   // left over, for example when the app was closed in between
      const people = on.map(id => require('./builders/sheets.cjs').get(n, id));
      const r = await P.take({ novel: n, sheets: people, shots, temp,
        call: (fn, p, o) => { if (studioStage?.ids !== on) throw new Error('Somebody else stands on the stage now.'); return studioClient().call(fn, p, o); },
        freeName: require('./comfy/art.cjs').freeName, onStep: s => send('studio', { pictures: s }) });
      if (r.turn) studioTurn = { novel: n, name: people[0].name, temp, frames: r.turn };
      return r;
    } finally { studioShooting = false; }
  },
  // The character on the stage as a 3D file (ADR 123); with Blender on this PC also as .fbx
  'studio.model': async (/** @type {{ fbx?: boolean }} */ asked) => {
    const n = need(), on = studioStage && studioStage.novel === n ? studioStage.ids : [];
    if (studioShooting) throw new Error('Studio is still busy with the last pictures or file.');
    const exe = asked?.fbx ? blenderExe() : '';
    if (asked?.fbx && !exe) throw new Error('An .fbx needs Blender, which was not found on this PC. Install it (it is free) or pick blender.exe in the Cover studio. The .glb works without it.');
    studioShooting = true;
    try {
      const lib = templateLibrary(), r = await require('./studio/files3d.cjs').take({ novel: n, sheets: on.map(id => require('./builders/sheets.cjs').get(n, id)), blender: exe,
        temp: path.join(app.getPath('userData'), 'studio-models', String(Date.now())), onStep: text => send('studio', { step: text }),
        call: (fn, p, o) => { if (studioStage?.ids !== on) throw new Error('Somebody else stands on the stage now.'); return studioClient().call(fn, p, o); } });
      return { ...r, left: r.left.map((/** @type {string} */ x) => lib.parts?.get(x)?.name.toLowerCase() ?? x) };
    } finally { studioShooting = false; }
  },
  // The turntable (ADR 118): the window asks for the pictures one by one, makes the video and hands it back; null gives up
  'studio.turnFrame': (/** @type {any} */ i) => { if (!studioTurn) throw new Error('There is no turntable to film.'); return require('./studio/pictures.cjs').frame(studioTurn.temp, i); },
  'studio.turnSave': (/** @type {any} */ bytes, /** @type {any} */ fps) => {
    const P = require('./studio/pictures.cjs'), t = studioTurn;
    if (!t) throw new Error('There is no turntable to film.');
    studioTurn = null;
    try { return bytes === null ? '' : P.saveTurn({ novel: t.novel, name: t.name, bytes, seconds: Math.round(t.frames / Math.max(1, Number(fps) || 24)) }); } finally { P.clear(t.temp); }
  },
  // The novel's universe in Studio (M16a, ADR 062): the window sends the places and pictures, Studio reads them from the profile
  'studio.universe': async (/** @type {any} */ world, /** @type {any} */ pictures, /** @type {string} */ to) => {
    const file = require('./studio/worldCache.cjs').write(app.getPath('userData'), need().root, world, pictures);
    studioLink?.stop('The universe is shown in Studio now.');
    studioStage = null;
    return studioClient().call('universe', { show: file, to: String(to || '') }, { timeoutMs: 300000 });
  },
  'studio.universeGo': (/** @type {{ to?: string, layers?: Record<string, boolean>, close?: boolean }} */ o) => studioClient().call('universe', { ...(o?.to ? { to: String(o.to) } : {}), ...(o?.layers ? { layers: o.layers } : {}), ...(o?.close ? { close: true } : {}) }),
  'studio.unlink': () => { studioLink?.stop(''); return null; },
  // Registered models for races and parts (M15 15a, ADR 061): kept in the profile, imported by Studio
  'studio.assets': () => require('./studio/assets.cjs').list(app.getPath('userData')),
  'studio.addAsset': (/** @type {any} */ entry) => {
    const lib = templateLibrary();
    return require('./studio/assets.cjs').add(app.getPath('userData'), entry, { races: [...lib.races.keys()], parts: [...(lib.parts?.keys() || [])] });
  },
  'studio.textures': (/** @type {string[]} */ names) => require('./studio/textures.cjs').explain((Array.isArray(names) ? names : []).map(String)),
  'studio.removeAsset': (/** @type {string} */ id) => require('./studio/assets.cjs').remove(app.getPath('userData'), String(id)),
  'voiceLab.datasets': () => require('./voice/pairs.cjs').listDatasets(app.getPath('userData')),
  'voiceLab.setupCheck': () => {
    const s = settings.get();
    const { execFile } = require('child_process');
    /** @type {(c: string, a: string[]) => Promise<{ code: number, stdout: string }>} */
    const exec = (c, a) => new Promise(res => execFile(c, a, { timeout: 180000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (e, out) => res({ code: e ? 1 : 0, stdout: String(out || '') })));
    return require('./voice/trainSetup.cjs').check({ root: s.voiceLabRoot, writerModel: s.writerBackend === 'koboldcpp' ? s.koboldModel : s.ollamaModel, exec });
  },
  'voiceLab.chooseRoot': async () => {
    const r = await dialog.showOpenDialog(win, { title: 'The Voice Lab training tools folder', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return settings.get().voiceLabRoot;
    return settings.set({ voiceLabRoot: r.filePaths[0] }).voiceLabRoot;
  },
  // C5: training runs (a GPU-queue phase; pause saves a checkpoint, stop keeps the last one; both resume)
  'voiceLab.runs': () => require('./voice/train.cjs').list(app.getPath('userData')),
  'voiceLab.train': async (/** @type {string} */ datasetId, /** @type {any} */ o) => {
    const userData = app.getPath('userData');
    const s = settings.get();
    const exec = (/** @type {string} */ c, /** @type {string[]} */ a) => new Promise(res => require('child_process').execFile(c, a, { timeout: 180000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (e, out) => res({ code: e ? 1 : 0, stdout: String(out || '') })));
    const chk = await require('./voice/trainSetup.cjs').check({ root: s.voiceLabRoot, writerModel: s.writerBackend === 'koboldcpp' ? s.koboldModel : s.ollamaModel, exec });
    if (!chk.ready || !chk.base) throw new Error(`The training tools are not ready: ${chk.steps.filter(x => !x.ok).map(x => x.label).join(', ')}. Use “Check training tools” for details.`);
    const ds = require('./voice/pairs.cjs').listDatasets(userData).find((/** @type {any} */ d) => d.id === datasetId);
    if (!ds) throw new Error('That training data is no longer there.');
    const rank = [8, 16, 32, 64].includes(Number(o?.rank)) ? Number(o.rank) : 16;
    const epochs = Math.min(3, Math.max(1, Number(o?.epochs) || 2));
    const lr = Number(o?.lr) >= 2e-5 && Number(o?.lr) <= 5e-4 ? Number(o.lr) : 2e-4;
    const r = require('./voice/train.cjs').create(userData, { dataset: ds, base: chk.base, settings: { rank, epochs, lr } });
    return voiceTrainJob(r.id).snapshot();
  },
  'voiceLab.resume': (/** @type {string} */ id) => voiceTrainJob(String(id)).snapshot(),
  'voiceLab.pause': (/** @type {string} */ id) => { require('./voice/train.cjs').pause(app.getPath('userData'), String(id)); return true; },
  // C6: test a trained voice against the book (baseline once per dataset), side-by-side review, accept or reject
  'voiceLab.evaluate': (/** @type {string} */ id) => voiceEvalJob(String(id)).snapshot(),
  'voiceLab.evaluation': (/** @type {string} */ id) => {
    const userData = app.getPath('userData');
    const tr = require('./voice/train.cjs');
    const ev = require('./voice/evaluate.cjs');
    const run = tr.load(userData, String(id));
    if (!run) throw new Error('That training run is no longer there.');
    const dir = path.join(tr.runsDir(userData), run.id);
    const rows = fs.existsSync(path.join(run.dataset.dir, 'eval.jsonl')) ? ev.evalRows(run.dataset.dir) : [];
    return { run, rows, baseline: ev.loadBaseline(run.dataset.dir), evaluation: ev.loadEval(dir), review: ev.loadReview(dir) };
  },
  'voiceLab.review': (/** @type {string} */ id, /** @type {any} */ change) => {
    const tr = require('./voice/train.cjs');
    const run = tr.load(app.getPath('userData'), String(id));
    if (!run) throw new Error('That training run is no longer there.');
    const mark = change?.mark === 'good' || change?.mark === 'not-yet' ? change.mark : null;
    return require('./voice/evaluate.cjs').review(path.join(tr.runsDir(app.getPath('userData')), run.id), { ...(change?.id ? { id: String(change.id), mark } : {}), ...(change && 'accepted' in change ? { accepted: change.accepted === null ? null : !!change.accepted } : {}) });
  },
  // C8: the novel's preset voice (voice.json), with what the writer can load right now
  'novelVoice.get': () => {
    const n = need(); const s = settings.get(); const nv = require('./voice/novelVoice.cjs');
    const list = require('./voice/preset.cjs').list(app.getPath('userData'), s.writerBackend === 'koboldcpp' ? s.koboldModel : s.ollamaModel);
    const choice = nv.get(n);
    return { choice, presets: list.map(p => ({ id: p.id, name: p.name, baseModel: p.baseModel, books: p.books, ready: p.ready, matches: p.matches, ollamaModel: p.ollamaModel })), status: nv.resolve(choice, list, s) };
  },
  // Book export reminder (HANDOFF C.1): chapters drafted with a preset voice, and the books it was learned from
  'novelVoice.used': () => {
    const n = need(); const used = require('./voice/novelVoice.cjs').get(n).used;
    if (!used.length) return null;
    const all = require('./voice/preset.cjs').list(app.getPath('userData'));
    const names = [...new Set(used.map(u => u.name))];
    const books = [...new Set(used.flatMap(u => (all.find(p => p.id === u.preset)?.books || []).map((/** @type {any} */ b) => `${b.title}${b.author ? ` (${b.author})` : ''}`)))];
    return { names, books, chapters: [...new Set(used.map(u => u.chapter).filter(Boolean))] };
  },
  'novelVoice.set': (/** @type {{ preset: string | null, strength?: number }} */ c) => {
    const n = need(); const r = require('./voice/novelVoice.cjs').set(n, app.getPath('userData'), { preset: c?.preset || null, ...(c?.strength != null ? { strength: Number(c.strength) } : {}) });
    if (r.filled) planner.writeDocs(n, n.load('setup.json'));
    return r;
  },
  'voiceLab.ollamaVoice': (/** @type {string} */ slug) => voiceOllamaJob(String(slug)).snapshot(),
  // C7: an accepted voice becomes a preset (GGUF adapter, Ollama model, KoboldCpp --lora)
  'voiceLab.savePreset': (/** @type {string} */ id, /** @type {{ name?: string }} */ o) => voicePresetJob(String(id), String(o?.name || '')).snapshot(),
  'voiceLab.presets': () => { const s = settings.get(); return require('./voice/preset.cjs').list(app.getPath('userData'), s.writerBackend === 'koboldcpp' ? s.koboldModel : s.ollamaModel); },
  'voiceLab.removePreset': async (/** @type {string} */ slug) => {
    const preset = require('./voice/preset.cjs');
    const v = preset.remove(app.getPath('userData'), String(slug));
    if (v?.ollamaModel) await preset.ollamaDelete(settings.get().ollamaHost, v.ollamaModel);
    const s = settings.get();
    return preset.list(app.getPath('userData'), s.writerBackend === 'koboldcpp' ? s.koboldModel : s.ollamaModel);
  },
  'voiceLab.removeRun': (/** @type {string} */ id) => require('./voice/train.cjs').remove(app.getPath('userData'), String(id)),
  // C3: how the author's chapters (or a pasted text) differ from the books; numbers only, nothing leaves the PC
  'voiceLab.report': (/** @type {string[]} */ shas, /** @type {{ rels?: string[], text?: string }} */ what) => {
    const userData = app.getPath('userData');
    const books = require('./voice/books.cjs');
    const texts = (shas || []).flatMap(sha => books.get(userData, String(sha)).chapters.map((/** @type {any} */ c) => c.text));
    if (!texts.length) throw new Error('Pick at least one book to compare with.');
    const text = what?.rels?.length ? what.rels.slice(0, 200).map(r => need().read(r)).join('\n\n') : String(what?.text || '');
    if (!text.trim()) throw new Error('There is no text to compare: pick chapters or paste a passage.');
    const stylo = require('./voice/stylo.cjs');
    return { ...stylo.report(texts, text), overlap: stylo.overlap(text, texts) };
  },
  'voice.summary': () => voice.summary(need()),
  'voice.createFromFiles': async (name, files) => { const sources = []; for (const f of files) sources.push({ name: path.basename(f), text: await voice.readSample(f) }); const p = voice.create(need(), name, sources); return { ...voice.summary(need()), created: p.id }; },
  'voice.createFromChapters': (name, rels) => { const n = need(); const p = voice.create(n, name, rels.map(r => ({ name: r, text: n.read(r) }))); return { ...voice.summary(n), created: p.id }; },
  'voice.createFromText': (name, text) => { const p = voice.create(need(), name, [{ name: 'Pasted text', text }]); return { ...voice.summary(need()), created: p.id }; },
  'voice.describe': (id, sid) => stream(sid, (signal, onToken) => voice.describe(need(), id, { signal, onToken })).then(() => voice.summary(need())),
  'voice.setActive': id => { voice.setActive(need(), id); return voice.summary(need()); },
  'voice.remove': id => { voice.remove(need(), id); return voice.summary(need()); },
  'voice.compare': (id, text) => { const p = require('./core/voice.cjs'); const n = need(); const all = n.load('voice-profiles.json', { profiles: [] }).profiles; const prof = all.find(x => x.id === id); if (!prof) throw new Error('No such voice profile.'); return p.compare(prof, text); },

  // notes desk & muse
  'notes.desk': () => notes.desk(need()),
  'notes.send': (text, sid) => stream(sid, signal => notes.send(need(), text, { signal })),
  'notes.apply': (id, edited) => notes.applyProposal(need(), id, edited),
  'notes.skip': id => notes.skipProposal(need(), id),
  'notes.clear': () => notes.clearDesk(need()),
  'muse.get': () => notes.muse(need()),
  'muse.send': (text, sid, selection) => stream(sid, (signal, onToken) => notes.museSend(need(), text, { signal, onToken, selection })),
  'muse.clear': () => notes.museClear(need()),

  // words in the text of the whole novel (Ctrl+K, ADR 133); null: a newer search has begun
  'find.text': (/** @type {string} */ query) => { const mine = ++findNow; return require('./core/find.cjs').find(need(), query, { stale: () => mine !== findNow }); },
  // Search by meaning (ADR 146). `state` says what is missing: Ollama, the model, or the first reading of the novel.
  'find.meaning': async (/** @type {string} */ query) => {
    const m = require('./ai/meaningModel.cjs'), host = settings.get().ollamaHost, n = need();
    if (!ollama.isLocalHost(host)) return { state: 'remote' };   // the whole novel goes to this model: only to one on this PC
    if (!(await ollama.version(host))) return { state: 'off' };
    if (!m.installedIn(await ollama.tags(host))) return { state: 'model', model: m.MODEL, mb: m.MB };
    if (jobs.current?.status === 'running' && jobs.current.kind === 'meaning') return { state: 'reading' };
    const r = await require('./core/meaning.cjs').search(n, query, { dir: meaningDir(), model: m.MODEL, embed: m.embedder(host, { cpu: true }) });
    return { state: r.count ? 'found' : r.unread ? 'new' : 'empty', ...r };
  },
  'find.learn': () => jobs.start('meaning', async job => {
    const m = require('./ai/meaningModel.cjs'), host = settings.get().ollamaHost, n = need();
    job.setStage('Reading the novel for search by meaning');
    await require('./ai/residency.cjs').unloadAll(host);   // the card is free for a minute or two; the writer loads again when it is needed
    try {
      const r = await require('./core/meaning.cjs').learn(n, { dir: meaningDir(), model: m.MODEL, embed: m.embedder(host, { signal: job.signal }), signal: job.signal,
        onProgress: (done, all) => { job.progress = done / all; job.stage = `Reading the novel for search by meaning: ${done} of ${all} passages`; job.changed(); } });
      job.setStage(`Read ${r.read} passages. Search by meaning is ready.`);
    } finally { await m.release(host); }
  }).snapshot(),

  // publishing
  'publish.platforms': () => publish.PLATFORMS,
  'publish.plan': () => publish.plan(need()),
  // Provenance (M4): AI share per chapter and the platform hints; the editor reports accepted AI rewrites.
  'provenance.summary': () => require('./core/provenance.cjs').summary(need(), require('./comfy/art.cjs').gallery(need()).filter((/** @type {any} */ p) => p.model).length),
  // publishing v2 (M10, ADR 021): Patreon tiers + buffer health, Stub Planner, stats import, compliance
  'release.state': () => releaseState(need()),
  'release.tiers': tiers => { const n = need(); publish.setSchedule(n, { tiers: (tiers || []).map(t => ({ name: String(t.name || 'Tier'), ahead: Math.max(0, Math.round(Number(t.ahead) || 0)) })) }); return releaseState(n); },
  'release.stub': opts => { const n = need(); publish.setSchedule(n, { stub: { ...(n.schedule().stub || {}), ...opts } }); return releaseState(n); },
  'release.stats': file => { const n = need(); const r = release.importStats(fs.readFileSync(file, 'utf8'), publish.plan(n).posted); return { ...r, file: path.basename(file) }; },
  'provenance.expect': (rel, text) => { const s = settings.get(); need().newStep(rel); require('./core/provenance.cjs').expect(rel, text, llm.backend() === 'claude' ? 'claude' : s.ollamaModel); return true; },
  'publish.copy': async (rel, platform, opts) => {
    await exportGate(need(), [rel]);
    const f = publish.format(need(), rel, platform, opts);
    await writeClipboard(clipboard, ClipboardItem, publish.withNotes(f));
    return { title: f.title, words: f.words, tip: f.tip };
  },
  'publish.posted': (rel, on) => publish.markPosted(need(), rel, on),
  'publish.schedule': patch => publish.setSchedule(need(), patch),
  'publish.notes': value => { const n = need(); if (value) publish.saveAuthorNotes(n, value); return publish.authorNotes(n); },

  // book export
  'book.settings': patch => (patch ? book.saveBookSettings(need(), patch) : book.bookSettings(need())),
  'book.trims': () => book.TRIMS,
  'statblock.template': kind => require('./core/statblock.cjs').template(kind),
  'book.pickCover': async () => { const r = await dialog.showOpenDialog(win, { title: 'Cover image', filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png'] }], properties: ['openFile'] }); if (r.canceled) return book.bookSettings(need()); picked.add(windowGuard.key(r.filePaths[0])); return book.saveBookSettings(need(), { cover: r.filePaths[0] }); },
  'book.epub': async () => { const n = need(); await exportGate(n, book.selected(n).map(c => c.path)); const out = await saveDialog('Save e-book', path.join(n.root, `${book.bookSettings(n).title}.epub`), [{ name: 'EPUB', extensions: ['epub'] }]); if (!out) return null; const r = await book.epub(n, out, { photo, ...(book.bookSettings(n).cover === 'studio' ? { cover: (await renderEbookCover(n, true)).jpeg } : {}) }); shell.showItemInFolder(out); return r; },
  'book.pdf': async () => { const n = need(); await exportGate(n, book.selected(n).map(c => c.path)); const b = book.bookSettings(n); const out = await saveDialog('Save print PDF', path.join(n.root, `${b.title} (${b.trim}).pdf`), [{ name: 'PDF', extensions: ['pdf'] }]); if (!out) return null; const p = book.printHTML(n, { photo: abs => photo(abs, 2400) }); await printPDF(p.html, p.width, p.height, out); shell.openPath(out); return { file: out, chapters: p.chapters, words: p.words, pictures: p.pictures }; },
  'book.previewHTML': () => book.printHTML(need(), { photo: abs => photo(abs, 800) }).html,
  'book.page': (rel, kind) => book.page(need(), String(rel), String(kind), { photo: abs => photo(abs, 800) }),
  'book.manuscript': async fmt => { const n = need(); await exportGate(n, book.selected(n).map(c => c.path)); const txt = fmt === 'txt' || fmt === 'narration'; const out = await saveDialog(fmt === 'narration' ? 'Save narration script' : 'Save manuscript', path.join(n.root, `${n.title()} ${fmt === 'narration' ? 'narration' : 'manuscript'}.${txt ? 'txt' : 'md'}`), [{ name: txt ? 'Text' : 'Markdown', extensions: [txt ? 'txt' : 'md'] }]); if (!out) return null; fs.writeFileSync(out, book.manuscript(n, fmt), 'utf8'); shell.showItemInFolder(out); return { file: out }; },
};

// E2E tests can slow down one call to reproduce races between the window's requests (test/e2e/reload.e2e.mjs).
if (process.env.INKWRIGHT_E2E) Object.assign(/** @type {any} */ (globalThis).inkwrightTest, { api, updateReady: () => setUpdate({ state: 'ready', version: '9.9.9' }) });

// Only Inkwright's own page may call, and only with pages of the novel, known folders and picked files (ADR 066).
const windowGuard = require('./core/windowGuard.cjs');
const HOME = DEV ? 'http://localhost:5199' : appPage.HOME;
/** What the author chose in a dialog since Inkwright started. @type {Set<string>} */
const picked = new Set();
function callContext() {
  const s = settings.get();
  return { picked, settings: s, novelsFolder: s.novelsFolder || '', get cover() { return novel ? book.bookSettings(novel).cover : ''; }, known: [...(s.recent || []), s.overnightNovel, novel?.root || '', sample.home(app.getPath('userData'))].filter(Boolean) };
}

ipcMain.handle('call', async (e, name, args) => {
  if (!windowGuard.fromApp(e, win?.webContents, HOME)) throw new Error('This page may not use Inkwright.');
  if (!Object.hasOwn(api, name)) throw new Error(`Unknown call: ${name}`);
  const fn = api[name];
  try {
    windowGuard.check(name, args || [], callContext());
    const value = await fn(...(args || []));
    if (/^dialog\./.test(name)) for (const p of [value].flat()) if (typeof p === 'string' && p) picked.add(windowGuard.key(p));
    return { ok: true, value };
  } catch (err) { return { ok: false, error: err.message || String(err), code: err.code, cancelled: !!err.cancelled }; }
});

/** Files or a folder dropped onto the window: asks first, then does it (ADR 092). @param {string[]} files @returns {Promise<any>} */
async function takeDropped(files) {
  const im = require('./core/importChapters.cjs'), isDir = (/** @type {string} */ f) => fs.statSync(f).isDirectory();
  const ask = async (/** @type {string} */ message, /** @type {string} */ detail, /** @type {string} */ yes) => (await dialog.showMessageBox(win, { type: 'question', message, detail, buttons: [yes, 'Cancel'], defaultId: 0, cancelId: 1, noLink: true })).response === 0;
  const busy = () => { if (jobs.current?.status === 'running') throw new Error('Inkwright is still working on this novel. Try again when it is done.'); };
  if (!files.length) throw new Error('Drop a file or folder from the Explorer.');
  if (files.length === 1 && isDir(/** @type {string} */ (files[0]))) {
    const dir = /** @type {string} */ (files[0]);
    busy();
    if (!await ask(`Open “${path.basename(dir)}” as a novel?`, 'Its Markdown files become the chapters. Inkwright adds a hidden .margin folder for its own data.', 'Open')) return null;
    picked.add(windowGuard.key(dir));
    return { open: dir };
  }
  if (files.every(f => /\.epub$/i.test(f) && !isDir(f))) {
    if (!await ask(`Add ${files.length === 1 ? `“${path.basename(/** @type {string} */ (files[0]))}”` : `${files.length} books`} to your reference books?`, 'They stay on this PC. The local writer can learn from their style.', 'Add')) return null;
    const sv = require('./library/service.cjs');
    refsImportJob(files.map(f => sv.place(f)));
    return { message: 'Reading the books. You find them under Reference books.' };
  }
  if (!files.every(f => im.TYPES.test(f) && !isDir(f))) throw new Error('You can drop Word (.docx), Markdown and text files, EPUB books, or one novel folder.');
  const n = need();
  busy();
  const chapters = [];
  for (const f of [...files].sort((x, y) => x.localeCompare(y, undefined, { numeric: true }))) chapters.push(...await im.read(f));
  if (!chapters.length) throw new Error('There is no text in there.');
  const names = chapters.slice(0, 12).map(c => `• ${c.title}`).join('\n') + (chapters.length > 12 ? `\n… and ${chapters.length - 12} more` : '');
  if (!await ask(`Add ${chapters.length === 1 ? 'one chapter' : `${chapters.length} chapters`} to “${n.title()}”?`, `${names}\n\nThey go after your last chapter. Nothing you have is changed. Pictures, comments and footnotes don’t come along.`, 'Add')) return null;
  if (n !== novel) throw new Error('Another novel is open now. Drop the files again.');
  busy();
  im.add(n, chapters, rel => ownWrites.set(rel, Date.now()));
  return { message: `Added ${chapters.length === 1 ? 'one chapter' : `${chapters.length} chapters`}.`, refresh: true };
}
ipcMain.handle('dropped', async (e, files) => {
  if (!windowGuard.fromApp(e, win?.webContents, HOME)) throw new Error('This page may not use Inkwright.');
  try { return { ok: true, value: await takeDropped((Array.isArray(files) ? files : []).filter(f => typeof f === 'string' && path.isAbsolute(f))) }; }
  catch (err) { return { ok: false, error: /** @type {any} */ (err).message || String(err) }; }
});

// The colour the window shows before the page has loaded, so a dark setup doesn't flash white.
function startBackground() {
  const t = settings.get().theme;
  const dark = t === 'dark' || ((t === 'system' || !t) && nativeTheme.shouldUseDarkColors);
  if (t === 'dark') nativeTheme.themeSource = 'dark'; else if (t === 'light' || t === 'sepia') nativeTheme.themeSource = 'light';
  return dark ? '#1d1b19' : t === 'sepia' ? '#efe5d2' : '#f6f3ee';
}

// Mica (Windows 11 22H2+) shows through the title bar and the sidebar; older Windows gets plain theme colours.
const MICA = windowState.micaSupported(process.platform, os.release());
const DEFAULT_SIZE = { width: 1440, height: 920 };

function shownTheme() {
  const t = settings.get().theme;
  return t === 'light' || t === 'sepia' || t === 'dark' ? t : nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
}

// The window opens where it was last on that monitor; a monitor that is gone or changed falls back to the primary one.
function rememberBounds() {
  if (!win || win.isDestroyed() || win.isMinimized()) return;
  const normal = win.getNormalBounds();
  const state = windowState.remember(settings.get().windowState, screen.getDisplayMatching(normal), normal, win.isMaximized());
  settings.set({ windowState: state });
}

// Asks the page to save what is typed and waits for its answer, at most 3 s: a page that hangs must not keep the window
// open, and its recovery copy holds the text (ADR 064).
const recovery = require('./storage/recovery.cjs');
/** After these errors of a save the author's text is in History. */
const inHistory = (/** @type {any} */ e) => e?.code === 'FS_CONFLICT' || e?.code === 'FS_MERGED';
/** @type {Map<number, () => void>} */
const flushWaits = new Map();
let flushId = 0, quitting = false;
function savePageFirst(ms = 3000) {
  if (!win || win.isDestroyed() || win.webContents.isCrashed() || win.webContents.isLoadingMainFrame()) return Promise.resolve();
  const id = ++flushId;
  return new Promise(resolve => {
    const done = () => { clearTimeout(timer); flushWaits.delete(id); resolve(undefined); };
    const timer = setTimeout(done, ms);
    flushWaits.set(id, done);
    win.webContents.send('flush', id);
  });
}

/** New passages for search by meaning, in a quiet moment (ADR 146). */
function readQuietly() {
  const { powerMonitor } = require('electron'), m = require('./ai/meaningModel.cjs'), host = () => settings.get().ollamaHost;
  const tick = require('./core/meaningQuiet.cjs').reader({ novel: () => novel, busy: () => jobs.current?.status === 'running', idle: () => powerMonitor.getSystemIdleTime(), battery: () => powerMonitor.isOnBatteryPower(),
    ready: async () => ollama.isLocalHost(host()) && !!(await ollama.version(host())) && m.installedIn(await ollama.tags(host())),
    dir: meaningDir(), model: m.MODEL, embed: (texts, kind) => m.embedder(host(), { cpu: true })(texts, kind) });
  setInterval(tick, 60000).unref();
  setTimeout(() => require('./core/meaning.cjs').tidy(meaningDir()), 30000).unref();
}

function createWindow() {
  startBackground();
  // E2E windows are fully transparent, let clicks through, stay off the taskbar and never take the focus, so tests run
  // while the author works. They keep their real size and place, unlike a hidden window, so the layout and the timing are
  // the same. INKWRIGHT_E2E_SHOW=1 shows them (on the second monitor, if there is one).
  const unseen = !!process.env.INKWRIGHT_E2E && !process.env.INKWRIGHT_E2E_SHOW;
  const testOn = process.env.INKWRIGHT_E2E ? windowState.testDisplay(screen.getAllDisplays(), screen.getPrimaryDisplay(), process.env.INKWRIGHT_E2E_DISPLAY) : null;
  const b = testOn ? windowState.pickBounds(null, [testOn], testOn, DEFAULT_SIZE)
    : windowState.pickBounds(settings.get().windowState, screen.getAllDisplays(), screen.getPrimaryDisplay(), DEFAULT_SIZE);
  win = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height, minWidth: 980, minHeight: 640, title: 'Inkwright', show: false, ...(unseen ? { opacity: 0, skipTaskbar: true } : {}),
    backgroundColor: MICA ? '#00000000' : startBackground(),
    // Hidden title bar with the native window buttons drawn over the page (Snap Layouts keep working).
    titleBarStyle: 'hidden', titleBarOverlay: windowState.overlayFor(shownTheme(), MICA),
    ...(MICA ? { backgroundMaterial: /** @type {'mica'} */ ('mica') } : {}),
    icon: path.join(__dirname, '..', 'resources', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: true, spellcheck: true },
  });
  if (unseen) win.setIgnoreMouseEvents(true);
  win.once('ready-to-show', () => { if (b.maximized) win.maximize(); if (testOn) win.showInactive(); else win.show(); });
  let boundsTimer = null;
  const later = () => { clearTimeout(boundsTimer); boundsTimer = setTimeout(rememberBounds, 500); };
  win.on('resize', later); win.on('move', later);
  win.on('maximize', rememberBounds); win.on('unmaximize', rememberBounds);
  let saved = false, saving = false;
  win.on('close', e => {
    if (!saved) {
      e.preventDefault();   // this also stops a quit, so the quit is started again afterwards
      if (saving) return;
      saving = true;
      savePageFirst().finally(() => { saved = true; if (quitting) app.quit(); else win?.close(); });
      return;
    }
    clearTimeout(boundsTimer); rememberBounds();
  });
  // Links open in the user's browser, never inside Inkwright.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (windowGuard.isHome(url, HOME)) return; e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); });
  // The feedback browser (webview) gets its own persistent session; popups from it open in the system browser.
  // Every webview is forced into a locked-down configuration, whatever the renderer asked for.
  win.webContents.on('will-attach-webview', (e, prefs, params) => {
    delete prefs.preload;
    prefs.nodeIntegration = false; prefs.nodeIntegrationInSubFrames = false;
    prefs.contextIsolation = true; prefs.sandbox = true; prefs.webSecurity = true;
    if (!/^https:\/\//i.test(params.src || '') || params.partition !== 'persist:feedback') e.preventDefault();
  });
  win.webContents.on('did-attach-webview', (_e, wc) => wc.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) wc.loadURL(url); return { action: 'deny' }; }));
  win.webContents.on('context-menu', (_e, p) => {
    const items = [];
    for (const s of (p.dictionarySuggestions || []).slice(0, 6)) items.push({ label: s, click: () => win.webContents.replaceMisspelling(s) });
    if (p.misspelledWord) items.push({ label: 'Add to dictionary', click: () => win.webContents.session.addWordToSpellCheckerDictionary(p.misspelledWord) }, { type: 'separator' });
    if (p.isEditable || p.selectionText) items.push({ role: 'cut', enabled: p.isEditable }, { role: 'copy' }, { role: 'paste', enabled: p.isEditable });
    if (items.length) Menu.buildFromTemplate(items).popup();
  });
  // A crashed or killed renderer reloads instead of leaving a white window. Text that was not
  // saved yet is offered when its page opens again (ADR 064).
  win.webContents.on('render-process-gone', (_e, d) => {
    console.error('[inkwright] renderer gone:', d.reason, d.exitCode);
    if (d.reason !== 'clean-exit') recordCrash('window', { message: `The window stopped (${d.reason}, exit code ${d.exitCode}) and was reloaded` });
    if (d.reason !== 'clean-exit' && win && !win.isDestroyed()) setTimeout(() => win.reload(), 500);
  });
  if (DEV) win.loadURL('http://localhost:5199');
  else win.loadURL(appPage.HOME);
}

// Updates: on startup the installed app looks for a newer release on GitHub, downloads it in the background,
// and installs it when Inkwright closes (or right away with "Restart and update").
let updateState = { state: 'idle', current: app.getVersion() };
let updaterReady = false;
function setUpdate(s) { updateState = { ...updateState, ...s }; win?.webContents.send('update', updateState); }
/**
 * The minisign check of a downloaded update (ADR 034). Without resources/update-key.pub (builds made before the
 * author created the release key) there is nothing to check against, and the update goes ahead as before.
 * @param {{ version: string, sha512?: string, files?: { sha512?: string }[] }} info
 * @returns {Promise<{ ok: boolean, reason?: string }>}
 */
async function verifyUpdate(info) {
  const keyFile = path.join(__dirname, '..', 'resources', 'update-key.pub');
  if (!fs.existsSync(keyFile)) return { ok: true };
  const pub = require('../package.json').build.publish[0];
  const base = `https://github.com/${pub.owner}/${pub.repo}/releases/download/v${info.version}/`;
  const fetchText = async (/** @type {string} */ name) => {
    const r = await fetch(base + name, { redirect: 'follow' });
    if (r.status === 404) return '';
    if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
    return r.text();
  };
  return require('./core/updateSig.cjs').checkUpdate(info, fetchText, fs.readFileSync(keyFile, 'utf8'));
}

async function checkForUpdates(manual) {
  if (!app.isPackaged) { setUpdate({ state: 'dev' }); return updateState; }
  const { autoUpdater } = require('electron-updater');
  if (!updaterReady) {
    updaterReady = true;
    autoUpdater.autoDownload = true;
    // Installed only after the signature check below passes (ADR 034).
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.on('checking-for-update', () => setUpdate({ state: 'checking' }));
    autoUpdater.on('update-not-available', () => setUpdate({ state: 'latest', checked: Date.now() }));
    autoUpdater.on('update-available', i => setUpdate({ state: 'downloading', version: i.version, percent: 0 }));
    autoUpdater.on('download-progress', p => setUpdate({ state: 'downloading', percent: Math.round(p.percent) }));
    autoUpdater.on('update-downloaded', async i => {
      setUpdate({ state: 'verifying', version: i.version });
      const r = await verifyUpdate(i);
      if (r.ok) { autoUpdater.autoInstallOnAppQuit = true; setUpdate({ state: 'ready', version: i.version }); }
      else setUpdate({ state: 'refused', message: `The update to ${i.version} was not installed: ${r.reason}. Inkwright keeps running as it is.` });
    });
    autoUpdater.on('error', e => setUpdate({ state: 'error', message: String(e?.message || e).split('\n')[0] }));
  }
  try { await autoUpdater.checkForUpdates(); } catch (e) { if (manual) setUpdate({ state: 'error', message: e.message }); }
  return updateState;
}

// One Inkwright at a time: a second launch focuses the existing window (two instances would overwrite each other's files).
// E2E tests (test/e2e) run with their own empty profile folder, so they never see or change the author's settings,
// and their single-instance lock doesn't collide with a running Inkwright.
if (process.env.INKWRIGHT_USER_DATA) app.setPath('userData', path.resolve(process.env.INKWRIGHT_USER_DATA));
// The window loads from app:// instead of file: (ADR 067). Only the window's own session knows this scheme.
protocol.registerSchemesAsPrivileged([{ scheme: appPage.SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
// A start from the taskbar menu names a novel; the window asks for it with `library.asked` (ADR 090).
let askedNovel = require('./core/jumpList.cjs').argOf(process.argv);
if (!app.requestSingleInstanceLock({ novel: askedNovel })) app.quit();
app.on('second-instance', (_e, _argv, _dir, data) => { const dir = /** @type {any} */ (data)?.novel; if (typeof dir === 'string' && dir) { askedNovel = dir; send('open-novel', true); } if (win && !(process.env.INKWRIGHT_E2E && !process.env.INKWRIGHT_E2E_SHOW)) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  // The taskbar and notification id: the installer's appId when installed, another one for dev and test copies.
  if (process.platform === 'win32') app.setAppUserModelId(windowState.appUserModelId(app.isPackaged));
  settings.init(app.getPath('userData'));
  protocol.handle(appPage.SCHEME, req => appPage.respond(req, { dist: path.join(__dirname, '..', 'dist'), novelRoot: novel?.root || '' }));
  // A fresh profile gets the setup wizard, not a "What's new" note (HANDOFF 16.3).
  if (!settings.get().onboarded && !settings.get().seenVersion) settings.set({ seenVersion: app.getVersion() });
  // No camera, microphone, location or devices: not for the window, nor for the reader-comments browser
  const { session } = require('electron'), { limitPermissions, WINDOW_MAY } = require('./core/windowGuard.cjs');
  limitPermissions(session.defaultSession, WINDOW_MAY);
  limitPermissions(session.fromPartition('persist:feedback'), []);
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'File', submenu: [{ role: 'quit', label: 'Exit' }] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: /** @type {Electron.MenuItemConstructorOptions[]} */ ([{ role: 'reload' }, ...(DEV ? [{ role: 'toggleDevTools' }] : []), { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { label: 'Focus mode', accelerator: 'F11', registerAccelerator: false, click: () => send('focus', 'toggle') }]) },
    { label: 'Help', submenu: [{ label: 'Claude Code sign-in help', click: () => shell.openExternal('https://docs.claude.com/en/docs/claude-code/setup') }, { label: 'Ollama', click: () => shell.openExternal('https://ollama.com/download') }] },
  ]));
  createWindow();
  readQuietly();
  refreshJumpList();
  // a ComfyUI that the last run started and couldn't stop (crash, killed): stop exactly that one (never the author's own)
  require('./comfy/orphan.cjs').cleanup(comfyPidFile()).then(r => { if (r === 'stopped') console.log('[inkwright] stopped the ComfyUI left over from the last run'); }).catch(() => {});
  if (settings.get().autoUpdate !== false) setTimeout(() => checkForUpdates(false), 4000);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('child-process-gone', (_e, d) => {
  if (!['clean-exit', 'killed'].includes(d.reason)) recordCrash(String(d.type).toLowerCase(), { message: `The ${d.type} process stopped (${d.reason}, exit code ${d.exitCode})${d.name ? `: ${d.name}` : ''}` });
});
app.on('window-all-closed', () => { jobs.cancelAll('quit'); keepAwake(false); app.quit(); });
// Never leave Claude Code (or anything else we started) running after Inkwright closes.
app.on('before-quit', () => { quitting = true; if (jobs.current?.kind === 'overnight' && jobs.current.status === 'running') jobs.current.cancel('quit'); });
app.on('will-quit', () => { studioLink?.stop(''); studioChild?.kill(); claude.killAll(); require('./ai/koboldRun.cjs').shared().stopNow(); require('./ai/speaker.cjs').shared().stopNow(); require('./comfy/client.cjs').stopAll(); releaseLock(); });
