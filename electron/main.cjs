// Inkwright main process: window, IPC, background jobs. Everything that touches files or the AI runs here.
/** @typedef {InstanceType<typeof import('./core/jobs.cjs').Job>} Job */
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
const { Undo } = require('./core/undo.cjs');
const jobDock = require('./core/jobDock.cjs');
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
const catalog = require('./core/catalog.cjs');
const book = require('./core/book.cjs');
const edition = require('./edition.cjs');

const DEV = !!process.env.INKWRIGHT_DEV;
/** The computer the window is drawn for; tests can ask for the Mac's keys and words. */
const PLATFORM = (process.env.INKWRIGHT_E2E && process.env.INKWRIGHT_E2E_PLATFORM) || process.platform;
if (process.platform === 'darwin') process.env.PATH = claude.widePath();
/** @type {import('electron').BrowserWindow | null} */
let win = null;
/** @type {InstanceType<typeof Novel> | null} */
let novel = null;
/** The window a system dialog belongs to. */
const parent = () => /** @type {import('electron').BrowserWindow} */ (win);
// claudeGuard reads the open novel's explicit chapters before every AI call (fails closed if it can't).
guard.setSource(() => (novel ? Firewall.forNovel(novel) : new Firewall()));
/** @type {import('fs').FSWatcher | null} */
let watcher = null;
/** @type {number | null} */
let blocker = null;
const streams = new Map();   // id -> AbortController for chat-style calls

const send = (/** @type {any} */ ch, /** @type {any} */ data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };
// Every job update goes to the window (the job dock), to the taskbar button, and, when a job ends while Inkwright is
// in the background, to one Windows notification.
/** @type {{ main: any, background: any }} */
const lastJob = { main: null, background: null };
function jobChanged(/** @type {any} */ snap) {
  send('job', snap);
  if (snap.status !== 'running') { const kept = stepsOpen.get(snap.id); stepsOpen.delete(snap.id); if (kept) tellStep(kept); }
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
// Undo outside the editor (ADR 151). A task (the AI works out scenes) is one step, closed when it ends, also when it was stopped.
const undo = new Undo();
/** @typedef {NonNullable<ReturnType<InstanceType<typeof Undo>['start']>>} Kept */
/** @type {Map<string, Kept>} */
const stepsOpen = new Map();
/** @param {Kept} kept */
function tellStep(kept) {
  try { const step = kept(); if (step) send('changed', { id: step.id }); if (step?.show) send('undo', step); }
  catch (e) { console.warn('[inkwright] this change can’t be undone:', /** @type {Error} */ (e).message); }
}
const summaries = require('./core/laterSummaries.cjs').laterSummaries({ jobs, open: () => (quitting ? null : novel), start: (n, rel) => summarizeJob(n, rel) });
// E2E tests (test/e2e) start fake jobs through this; it only exists when the test runner sets INKWRIGHT_E2E.
if (process.env.INKWRIGHT_E2E) Object.assign(globalThis, { inkwrightTest: { jobs } });

function keepAwake(/** @type {boolean} */ on) {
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
/** The Studio Inkwright started, so it closes only that one. @type {import('child_process').ChildProcess | null} */
let studioChild = null;
/** The character linked to Studio's Choices panel (14b). @type {ReturnType<typeof import('./studio/link.cjs').createLink> | null} */
let studioLink = null;
/** The shipped builder templates (ADR 049), read once on first use: they never change while the app runs. */
let templateLib = /** @type {any} */ (null);
function templateLibrary() { return (templateLib ??= require('./builders/templates.cjs').loadAll()); }
/** The Story Setup Wizard library (ADR 057), read once on first use, like the builder templates. */
let storySetupLib = /** @type {any} */ (null);
function storySetupLibrary() { return (storySetupLib ??= require('./core/storySetup.cjs').load()); }
/** The Story Bible modules (ADR 171). */
const moduleLib = () => require('./core/bibleModules.cjs').shipped(storySetupLibrary());
/** The shipped library plus the author's own templates (shared by all novels, ADR 058). */
function setupLib() {
  const S = require('./core/storySetup.cjs');
  require('./core/blueprint.cjs').setUserDir(app.getPath('userData'));   // the planner's STORY BLUEPRINT section reads them too
  return S.withUser(storySetupLibrary(), S.loadUser(app.getPath('userData')).items);
}
function withKoboldExe(/** @type {any} */ s) { return s.writerBackend === 'koboldcpp' ? { ...s, koboldExe: koboldExe(s) } : s; }

// Crash reports (M11, ADR 025): redacted, kept on this PC only; the author can look at them, copy them or delete them.
const crash = require('./core/crash.cjs');
const meaningDir = () => path.join(app.getPath('userData'), 'meaning');   // numbers for search by meaning (ADR 146)
const crashDir = () => path.join(app.getPath('userData'), 'crash-reports');
function recordCrash(/** @type {string} */ kind, /** @type {any} */ error) {
  try {
    const s = settings.get();
    const ctx = { home: os.homedir(), user: os.userInfo().username, novels: [novel?.root, s.novelsFolder, ...(s.recent || [])].filter(Boolean) };
    crash.save(crashDir(), crash.build({ kind, error, version: app.getVersion(), osRelease: os.release(), ctx }));
  } catch (e) { console.error('[inkwright] could not save a crash report:', e); }
}
// the monitor only watches: the app still behaves as before (Electron's error dialog), the report is just written first
process.on('uncaughtExceptionMonitor', e => recordCrash('main', e));
process.on('unhandledRejection', e => { console.error('[inkwright] unhandled rejection:', e); recordCrash('main', e); });
/** The model behind the last layer of the minor check. The Claude edition has none: the gate then blocks, as it does whenever the model is missing. */
function minorHelper() {
  if (edition.claudeOnly()) return undefined;
  const s = settings.get();
  const model = s.helperModel || s.ollamaModel;
  const ask = require('./ai/minorGate.cjs').localHelper({ host: s.ollamaHost, model });
  return async (/** @type {string} */ t) => { await require('./ai/residency.cjs').ensureOnly(s.ollamaHost, model); return ask(t); };
}

// ---------- novel watching: files changed outside Inkwright (Claude agent, sync, another editor) ----------
const ownWrites = new Map();

function watch(/** @type {any} */ n) {
  try { watcher?.close(); } catch { /* closed */ }
  watcher = null;
  /** @type {NodeJS.Timeout | undefined} */
  let timer;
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
/** @type {NodeJS.Timeout | undefined} */
let heartbeat;
let lockStarted = '';
let othersKey = '';
function holdLock(/** @type {any} */ n) {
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
  clearInterval(heartbeat); heartbeat = undefined;
  if (novel) lock.release(novel.dir, novel.device);
}
function othersNow(/** @type {any} */ n) { try { return lock.others(n.dir, n.device); } catch { return []; } }

function warnings(/** @type {any} */ n) {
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

function openNovel(/** @type {string} */ dir) {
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
    const { same } = require('./core/jumpList.cjs'), hidden = /** @type {string[]} */ (settings.get().jumpHidden || []);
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
  const chapters = n.chapters().map((/** @type {any} */ c) => { const f = n.facts(c.path); return { ...c, words: f.words, title: f.title || c.name }; });
  const setup = n.load('setup.json', null);
  return {
    root: n.root, title: n.title(), chapters, references: n.references(), settings: n.settings,
    planning: setup ? { started: !!setup.started, done: !!setup.done, adopted: !!setup.adopted } : null,
    hasBible: n.exists('Story Bible.md') || !!n.readData('brief.md'),
    totalWords: chapters.reduce((/** @type {any} */ a, /** @type {any} */ c) => a + c.words, 0),
    wordsToday: n.wordsToday(), streak: n.streak(), dailyGoal: n.schedule().dailyGoal, buffer: (() => { try { return require('./core/publish.cjs').buffer(n); } catch { return null; } })(),   // a damaged schedule must not keep the novel from opening
    warnings: warnings(n),
    mature: (() => { try { return guard.load(n).files; } catch { return {}; } })(),
  };
}


function plannerState() {
  const n = need();
  const s = n.load('setup.json', null);
  if (!s) return null;
  return { setup: s, waiting: require('./core/accepted.cjs').list(n), summary: planner.summary(s), catalog: { fields: catalog.fields, lists: catalog.lists, topics: catalog.topicsFor(!!s.deep), cards: require('./core/storyCards.cjs').keys() } };
}





function stream(/** @type {string} */ id, /** @type {any} */ fn) {
  const c = new AbortController();
  streams.set(id, c);
  return fn(c.signal, (/** @type {any} */ t) => send('stream', { id, token: t })).finally(() => streams.delete(id));
}

async function printPDF(/** @type {string} */ html, /** @type {any} */ w, /** @type {any} */ h, /** @type {any} */ out) {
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

async function saveDialog(/** @type {string} */ title, /** @type {any} */ defaultPath, /** @type {any} */ filters) {
  const r = await dialog.showSaveDialog(parent(), { title, defaultPath, filters });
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







/** Everything the Cover studio shows: the design, sizes for KDP, the art and its warnings. @param {any} n */
function coverState(n) {
  const ce = require('./core/coverExport.cjs');
  const cover = require('./core/cover.cjs');
  const spec = ce.spec(n);
  const words = book.selected(n).reduce((/** @type {any} */ a, /** @type {any} */ c) => a + require('./core/novel.cjs').words(n.read(c.path)), 0);
  const pages = Number(spec.pages) || ce.estimatePages(words, spec.trim);
  /** @type {any} */ let dims = null, sizeError = '', art = null, artError = '';
  try { dims = cover.paperback({ trim: spec.trim, pages, paper: spec.paper }); } catch (e) { sizeError = /** @type {Error} */ (e).message; }
  try { art = ce.coverArt(n, spec.art); } catch (e) { artError = /** @type {Error} */ (e).message; }
  const choices = require('./comfy/art.cjs').gallery(n).filter((/** @type {any} */ g) => g.kind === 'cover' || g.kind === 'moment').map((/** @type {any} */ g) => ({ file: g.file, kind: g.kind, license: g.license, model: g.model }));
  return { spec, pages, estimated: !Number(spec.pages), words, dims, sizeError, artError, warnings: [...ce.sharpness(art?.pixels, dims), ...(dims ? require('./core/coverLayout.cjs').fitWrap(spec, dims).warnings : [])],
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
    return { jpeg: img.toJPEG(92), contrast, warnings: [...(spec.titleLook && !m.ink ? [NO_SOLID] : []), ...layout.thumbnailCheck({ titlePx: m.titlePx, contrast, solid: !!m.ink }), ...ce.sharpness(art?.pixels, dims), ...(dims ? layout.fitWrap(spec, dims).warnings : [])] };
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
  return jobs.start('refs-notes', async (/** @type {Job} */ job) => {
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
  return jobs.start('refs-ratings', async (/** @type {Job} */ job) => {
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
  return jobs.start('refs', async (/** @type {Job} */ job) => {
    job.setStage(`Reading ${files.length} book(s)…`);
    const r = await require('./library/service.cjs').importFiles(app.getPath('userData'), files, { signal: job.signal,
      onProgress: (d, t) => { job.progress = d / t; job.stage = `Reading books: ${d} of ${t}…`; job.changed(); } });
    for (const f of r.failed.slice(0, 20)) job.say(`${f.name}: ${f.error}`, 'warn');
    job.result = r;
    job.setStage(`Added ${r.added} book(s) with ${r.passages} passages.${r.known ? ` ${r.known} were already there.` : ''}${r.failed.length ? ` ${r.failed.length} could not be read.` : ''}`);
  });
}


/** Runs the local helper's chapter summary as a background job. @param {any} n @param {string} rel */
function summarizeJob(n, rel) {
  return jobs.start('summary', async (/** @type {Job} */ job) => {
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
    // The sections for the genre (ADR 171): what this chapter changes in them, as proposals. Also here, on this PC.
    try { await require('./core/moduleCheck.cjs').read(n, rel, { local: model, signal: job.signal, onStage: (/** @type {string} */ m) => job.setStage(m) }); }
    catch (e) { console.warn('[inkwright] the genre sections were not checked:', /** @type {any} */ (e)?.code || 'error'); }
  });
}


const api = {
  // Help pages (HANDOFF 16.3): Markdown shipped in resources/help. Only plain page names, never a path.
  'help.page': (/** @type {string} */ id) => {
    if (!/^[a-z][a-z-]*$/.test(String(id))) throw new Error('Unknown help page.');
    const f = path.join(__dirname, '..', 'resources', 'help', `${id}.md`);
    if (!fs.existsSync(f)) throw new Error(`There is no help page called "${id}".`);
    return fs.readFileSync(f, 'utf8');
  },
  'crash.list': () => crash.list(crashDir()),
  'crash.text': (/** @type {string} */ id) => { const r = crash.list(crashDir()).find(x => x.id === id); return r ? crash.shareText(r) : null; },
  'crash.copy': (/** @type {string} */ id) => { const r = crash.list(crashDir()).find(x => x.id === id); if (r) clipboard.writeText(crash.shareText(r)); return !!r; },
  'crash.clear': () => { crash.clear(crashDir()); return []; },
  // errors in the window: the message and stack only, redacted like the others
  'crash.report': (/** @type {any} */ e) => { recordCrash('window', { name: String(e?.name || ''), message: String(e?.message || 'error'), stack: String(e?.stack || '') }); return true; },
  'settings.get': () => settings.get(),
  'settings.set': (/** @type {Record<string, any>} */ patch) => { const s = settings.set(patch); if (patch && 'jumpList' in patch) refreshJumpList(); return s; },
  // Title bar, menus and scrollbars follow the app's theme ('system' = follow Windows).
  'window.zoom': (/** @type {any} */ factor) => { const f = Math.min(2, Math.max(0.75, Number(factor) || 1)); win?.webContents.setZoomFactor(f); return f; },
  'window.theme': (/** @type {any} */ source, /** @type {any} */ shown) => {
    if (['system', 'light', 'dark'].includes(source)) nativeTheme.themeSource = source;
    if (win && !win.isDestroyed() && ['light', 'sepia', 'dark'].includes(shown) && process.platform !== 'darwin') win.setTitleBarOverlay(windowState.overlayFor(shown, MICA));
    return nativeTheme.shouldUseDarkColors;
  },
  'window.fullscreen': (/** @type {boolean} */ on) => { if (win && !win.isDestroyed()) win.setFullScreen(!!on); return !!on; },
  'window.info': () => ({ mica: MICA, titleBar: windowState.TITLE_BAR }),
  'window.title': (/** @type {string} */ title) => { if (win && !win.isDestroyed()) win.setTitle(String(title || 'Inkwright').slice(0, 200)); return true; },
  'dialog.file': async (/** @type {string} */ title, /** @type {string[]} */ exts) => { const r = await dialog.showOpenDialog(parent(), { title, properties: ['openFile'], filters: exts?.length ? [{ name: 'Files', extensions: exts }] : [] }); return r.canceled ? null : r.filePaths[0]; },
  'shell.open': (/** @type {string} */ url) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); },
  'shell.reveal': (/** @type {string | undefined} */ rel = undefined) => shell.showItemInFolder(rel ? need().abs(rel) : need().root),
  'dialog.folder': async (/** @type {string} */ title) => { const r = await dialog.showOpenDialog(parent(), { title, properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; },
  'dialog.files': async (/** @type {string} */ title, /** @type {any} */ exts) => { const r = await dialog.showOpenDialog(parent(), { title, properties: ['openFile', 'multiSelections'], filters: exts ? [{ name: 'Files', extensions: exts }] : [] }); return r.canceled ? [] : r.filePaths; },
  'clipboard.write': (/** @type {string} */ text, /** @type {string | undefined} */ html = undefined) => writeClipboard(clipboard, ClipboardItem, { text, html }),

  // library
  'library.list': () => {
    const s = settings.get();
    const seen = new Set();
    /** @type {any[]} */
    const out = [];
    const add = (/** @type {string} */ dir, /** @type {any} */ recent) => {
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
  'library.create': (/** @type {{ title: string, spark?: string, deep?: boolean, parent?: string, setup?: boolean }} */ { title, spark, deep, parent, setup }) => {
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
  'library.open': (/** @type {string} */ dir) => openNovel(dir),
  'library.asked': () => { const dir = require('./core/jumpList.cjs').known(askedNovel, settings.get().recent); askedNovel = ''; return dir; },
  // A new title, any time (the folder follows when it was named after the old title). An open novel is closed for the
  // move and opened again; not while a task works on it, because the task holds paths into the old folder.
  'library.rename': (/** @type {string} */ dir, /** @type {string} */ title) => {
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
  'library.forget': (/** @type {string} */ dir) => { settings.set({ recent: (settings.get().recent || []).filter(r => r !== dir) }); refreshJumpList(); return true; },
  // Deleting moves the whole novel folder to the Recycle Bin (restorable), and only folders that are novels.
  'library.trash': async (/** @type {string} */ dir) => {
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
  // One step back on a page outside the editor, or forward again (ADR 151)
  'undo.step': (/** @type {{ page?: string, id?: number, again?: boolean }} */ o) => {
    if (stepsOpen.size) throw new Error('Inkwright is still working on this page. Try again when it is done.');
    return undo.go(need(), { page: String(o?.page || ''), ...(o?.id ? { id: Number(o.id) } : {}), again: o?.again === true });
  },
  'library.close': () => { jobs.mayLeave(novel?.root); releaseLock(); novel = null; replay.use(null); try { watcher?.close(); } catch { /* closed */ } return true; },

  // novel & chapters
  'novel.info': () => info(),
  'novel.read': (/** @type {string} */ rel) => need().read(rel),
  // The editor loads a chapter with its hash and saves with that hash, so a change made meanwhile in Margin, by sync
  // or by the agent is never overwritten (FS_CONFLICT: the author's text is kept in History). Returns the new hash.
  'novel.load': (/** @type {string} */ rel) => { const text = need().read(rel); return { text, hash: sha(text) }; },
  // Recovery copies (ADR 064): typed text that is not saved yet, kept in Inkwright's own folder until it is.
  'recovery.keep': async (/** @type {string} */ rel, /** @type {string} */ text, /** @type {string} */ baseHash) => { await recovery.keep(app.getPath('userData'), need().root, rel, text, baseHash); return true; },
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
  // Keys come through while the disk works (ADR 176); calls made meanwhile wait for `saving`.
  'novel.save': async (/** @type {string} */ rel, /** @type {string} */ text, kind = 'edit', /** @type {any} */ baseHash) => {
    const n = need();
    const done = recovery.saving(app.getPath('userData'), n.root, rel);
    try { await n.writeLater(rel, text, kind, { baseHash }, () => ownWrites.set(rel, Date.now())); } catch (e) { if (inHistory(e)) done(); throw e; }
    done(); return sha(text);
  },
  'novel.hash': (/** @type {string} */ text) => sha(String(text)),
  'novel.newChapter': (/** @type {string} */ title) => { const n = need(); const rel = n.nextChapterPath(title || 'Untitled'); ownWrites.set(rel, Date.now()); n.write(rel, `# ${title || 'Untitled'}\n\n`, 'edit', 'New chapter'); return rel; },
  'novel.newReference': (/** @type {string} */ name) => { const n = need(); const rel = `Reference Material/${name.replace(/[\\/:*?"<>|]/g, '-')}.md`; if (!n.exists(rel)) n.write(rel, `# ${name}\n\n`, 'edit', 'New note'); return rel; },
  'novel.rename': (/** @type {string} */ rel, /** @type {string} */ title) => { const n = need(); ownWrites.set(rel, Date.now()); const to = n.renameChapter(rel, title); try { recovery.movePage(app.getPath('userData'), n.root, rel, to); } catch { /* locked: the copies stay under the old name */ } return to; },
  'novel.remove': (/** @type {string} */ rel) => need().removeChapter(rel),
  // Marks a chapter as explicit ('sexual'): its text then never goes to Claude, only to Ollama on this PC.
  'novel.mature': (/** @type {string} */ rel, /** @type {any} */ level) => guard.setLevel(need(), rel, level),
  'novel.settings': (/** @type {Record<string, any>} */ patch) => { need().saveSettings(patch); return need().settings; },
  'novel.history': (/** @type {string} */ rel) => need().versions().filter((/** @type {any} */ v) => !rel || v.path === rel).reverse(),
  'novel.version': (/** @type {string} */ id) => { const n = need(); const v = n.versions().find((/** @type {any} */ x) => x.id === id); return v ? n.versionText(v) : null; },
  'novel.restore': (/** @type {string} */ id) => { const n = need(), v = n.restorable(id); ownWrites.set(v.path, Date.now()); n.write(v.path, v.text, 'restore', `Restored the version from ${new Date(v.date).toLocaleString()}`); return v.path; },
  'novel.annotations': (/** @type {string} */ rel) => need().load('annotations.json', []).filter((/** @type {any} */ a) => !rel || a.path === rel),
  'novel.annotate': (/** @type {string} */ rel, /** @type {any} */ quote, /** @type {string} */ note) => { const n = need(); const t = n.read(rel); const i = t.indexOf(quote); const list = n.load('annotations.json', []); list.push({ id: require('./core/novel.cjs').uuid(), path: rel, kind: 'note', anchor: { quote, prefix: t.slice(Math.max(0, i - 32), i), suffix: t.slice(i + quote.length, i + quote.length + 32), hint: Math.max(0, i) }, note, created: new Date().toISOString(), resolved: false, exported: false }); n.store('annotations.json', list); return list.filter((/** @type {any} */ a) => a.path === rel); },
  'novel.resolveNote': (/** @type {string} */ id, resolved = true) => { const n = need(); const list = n.load('annotations.json', []); const a = list.find((/** @type {any} */ x) => x.id === id); if (a) a.resolved = resolved; n.store('annotations.json', list); return true; },
  'novel.deleteNote': (/** @type {string} */ id) => { const n = need(); n.store('annotations.json', n.load('annotations.json', []).filter((/** @type {any} */ x) => x.id !== id)); return true; },
  'novel.lessons': (/** @type {string | undefined} */ text = undefined) => { const n = need(); if (text != null) n.writeData('lessons.md', text); return n.readData('lessons.md'); },


  'job.current': () => jobs.current?.snapshot() || null,
  'job.background': () => jobs.background?.snapshot() || null,
  'job.cancel': /** @param {string} [id] */ id => { if (id) jobs.cancel(id); else jobs.current?.cancel(); return true; },
  'job.stopAfter': () => { if (jobs.current) { jobs.current.stopAfter = true; jobs.current.say('Will stop after this chapter.', 'warn'); } return true; },
  'job.useLocal': () => { jobs.current?.useLocal(); return true; },


  // Reference library (ADR 063): the author's own books, picked in main's own dialog, stored in <userData>/library
  'refs.state': () => {
    const s = settings.get(); const sv = require('./library/service.cjs');
    return { ...sv.using(app.getPath('userData'), st => ({ books: st.list(), noteCount: st.noteCount(), notes: st.notes(20) })), local: sv.writerIsLocal(s), on: s.references !== false, tokens: sv.budget(s.referenceTokens) };
  },
  'refs.import': async (/** @type {'folder' | 'files'} */ what) => {
    const r = await dialog.showOpenDialog(parent(), what === 'folder' ? { title: 'Choose the folder with your books', properties: ['openDirectory'] }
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
  // Story bibles of the author's own books (ADR 172): only shown, never part of a prompt
  'bibles.list': () => require('./library/bibles.cjs').list(app.getPath('userData')),
  'bibles.import': async () => {
    const r = await dialog.showOpenDialog(parent(), { title: 'Choose the folder with your story bibles', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths.length) return null;
    const b = require('./library/bibles.cjs'), root = /** @type {string} */ (r.filePaths[0]);
    if (!b.scan(root).length) throw new Error(`No story bibles were found in that folder. Each one is a file called ${b.FILE}, in a folder of its own.`);
    return b.importFolder(app.getPath('userData'), root);
  },
  'bibles.read': (/** @type {string} */ id) => require('./library/bibles.cjs').read(app.getPath('userData'), id),
  'bibles.search': (/** @type {string} */ text) => require('./library/bibles.cjs').search(app.getPath('userData'), text),
  'bibles.remove': (/** @type {string} */ id) => require('./library/bibles.cjs').remove(app.getPath('userData'), id),
  'refs.browse': (/** @type {any} */ o) => require('./library/service.cjs').using(app.getPath('userData'), st => require('./library/browse.cjs').browse(st, o || {})),
  'refs.seen': (/** @type {any[]} */ refs) => require('./library/service.cjs').seen(app.getPath('userData'), refs),
  'refs.passage': (/** @type {number} */ id) => require('./library/service.cjs').using(app.getPath('userData'), st => st.text(Number(id))),
  'refs.try': (/** @type {string} */ text) => { const sv = require('./library/service.cjs'); return sv.using(app.getPath('userData'), st => require('./library/pick.cjs').pick(st, { text: String(text || '').slice(0, 5000), tokens: sv.budget(settings.get().referenceTokens) })); },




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

// What the calls in electron/ipc share with this file.
const ctx = {
  RESOURCES,
  picked,
  keepAwake, meaningDir, minorHelper, ownWrites, streams, summaries, summarizeJob,
  afterReferences, afterVoiceDraft, sceneNotes, voiceFor, withKoboldExe,
  moduleLib, plannerState, saveDialog, setupLib, storySetupLibrary,
  koboldExe, stream,
  send, templateLibrary,
  FONT_DIR, NO_SOLID, blenderExe, comfyBase, comfyHost, comfyInstalls, comfyLog, coverState, coverWindow, gpuDeps, jobs, need, photo, pictureData, printPDF, renderEbookCover, solidTitle,
  get novel() { return novel; },
  get win() { return win; },
  get studioChild() { return studioChild; },
  set studioChild(v) { studioChild = v; },
  get studioLink() { return studioLink; },
  set studioLink(v) { studioLink = v; },
};
Object.assign(api, require('./ipc/pictures.cjs')(ctx));
Object.assign(api, require('./ipc/studio.cjs')(ctx));
Object.assign(api, require('./ipc/voice.cjs')(ctx));
Object.assign(api, require('./ipc/world.cjs')(ctx));
Object.assign(api, require('./ipc/planning.cjs')(ctx));
Object.assign(api, require('./ipc/text.cjs')(ctx));
Object.assign(api, require('./ipc/publishing.cjs')(ctx));
Object.assign(api, require('./ipc/models.cjs')(ctx));
/**
 * Every call the window can make. The pages are checked against it (types/api.d.ts, ADR 181).
 * @typedef {typeof api & ReturnType<typeof import('./ipc/pictures.cjs')> & ReturnType<typeof import('./ipc/studio.cjs')> & ReturnType<typeof import('./ipc/voice.cjs')>
 *   & ReturnType<typeof import('./ipc/world.cjs')> & ReturnType<typeof import('./ipc/planning.cjs')> & ReturnType<typeof import('./ipc/text.cjs')>
 *   & ReturnType<typeof import('./ipc/publishing.cjs')> & ReturnType<typeof import('./ipc/models.cjs')>} Api
 */

/** The save the editor asked for, while it runs. @type {Promise<void> | null} */
let saving = null;
ipcMain.handle('call', async (e, name, args) => {
  if (!windowGuard.fromApp(e, win?.webContents, HOME)) throw new Error('This page may not use Inkwright.');
  if (!Object.hasOwn(api, name)) throw new Error(`Unknown call: ${name}`);
  const fn = /** @type {Record<string, any>} */ (api)[name];
  /** @type {Kept | null} */
  let kept = null;
  try {
    edition.check(name);
    // Everything after a save sees the page as it was saved, as if saving took no time. Only the copy for a crash goes on.
    while (saving && name !== 'recovery.keep') await saving;
    windowGuard.check(name, args || [], callContext());
    try { kept = undo.start(novel, name, args || []); } catch { /* a file can't be read: the call itself says so */ }
    const running = fn(...(args || []));
    if (name === 'novel.save') { const mine = saving = Promise.resolve(running).then(() => {}, () => {}).finally(() => { if (saving === mine) saving = null; }); }
    const value = await running;
    if (kept && value?.status === 'running' && value.id === jobs.current?.id && jobs.current?.status === 'running') { stepsOpen.set(value.id, kept); kept = null; }
    if (/^dialog\./.test(name)) for (const p of [value].flat()) if (typeof p === 'string' && p) picked.add(windowGuard.key(p));
    return { ok: true, value };
  } catch (e) { const err = /** @type {any} */ (e); return { ok: false, error: err.message || String(err), code: err.code, cancelled: !!err.cancelled }; }
  finally { if (kept) tellStep(kept); }
});

/** Files or a folder dropped onto the window: asks first, then does it (ADR 092). @param {string[]} files @returns {Promise<any>} */
async function takeDropped(files) {
  const im = require('./core/importChapters.cjs'), isDir = (/** @type {string} */ f) => fs.statSync(f).isDirectory();
  const ask = async (/** @type {string} */ message, /** @type {string} */ detail, /** @type {string} */ yes) => (await dialog.showMessageBox(parent(), { type: 'question', message, detail, buttons: [yes, 'Cancel'], defaultId: 0, cancelId: 1, noLink: true })).response === 0;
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
    edition.check('refs.import');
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
  const id = ++flushId, page = win.webContents;
  return new Promise(resolve => {
    const done = () => { clearTimeout(timer); flushWaits.delete(id); resolve(undefined); };
    const timer = setTimeout(done, ms);
    flushWaits.set(id, done);
    page.send('flush', id);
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
    titleBarStyle: 'hidden', ...(process.platform === 'darwin' ? { trafficLightPosition: { x: 14, y: 11 } } : {}), titleBarOverlay: windowState.overlayFor(shownTheme(), MICA),
    ...(MICA ? { backgroundMaterial: /** @type {'mica'} */ ('mica') } : {}),
    icon: path.join(__dirname, '..', 'resources', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: true, spellcheck: true,
      additionalArguments: [`--inkwright-edition=${edition.claudeOnly() ? 'claude' : 'full'}`, `--inkwright-platform=${PLATFORM}`] },
  });
  if (unseen) win.setIgnoreMouseEvents(true);
  const made = win;
  made.once('ready-to-show', () => { if (b.maximized) made.maximize(); if (testOn) made.showInactive(); else made.show(); });
  /** @type {NodeJS.Timeout | undefined} */
  let boundsTimer;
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
    /** @type {import('electron').MenuItemConstructorOptions[]} */
    const items = [];
    for (const s of (p.dictionarySuggestions || []).slice(0, 6)) items.push({ label: s, click: () => win?.webContents.replaceMisspelling(s) });
    if (p.misspelledWord) items.push({ label: 'Add to dictionary', click: () => win?.webContents.session.addWordToSpellCheckerDictionary(p.misspelledWord) }, { type: 'separator' });
    if (p.isEditable || p.selectionText) items.push({ role: 'cut', enabled: p.isEditable }, { role: 'copy' }, { role: 'paste', enabled: p.isEditable });
    if (items.length) Menu.buildFromTemplate(items).popup();
  });
  // A crashed or killed renderer reloads instead of leaving a white window. Text that was not
  // saved yet is offered when its page opens again (ADR 064).
  win.webContents.on('render-process-gone', (_e, d) => {
    console.error('[inkwright] renderer gone:', d.reason, d.exitCode);
    if (d.reason !== 'clean-exit') recordCrash('window', { message: `The window stopped (${d.reason}, exit code ${d.exitCode}) and was reloaded` });
    if (d.reason !== 'clean-exit' && win && !win.isDestroyed()) setTimeout(() => win?.reload(), 500);
  });
  if (DEV) win.loadURL('http://localhost:5199');
  else win.loadURL(appPage.HOME);
}

// Updates: on startup the installed app looks for a newer release on GitHub, downloads it in the background,
// and installs it when Inkwright closes (or right away with "Restart and update").
let updateState = { state: 'idle', current: app.getVersion() };
let updaterReady = false;
function setUpdate(/** @type {any} */ s) { updateState = { ...updateState, ...s }; win?.webContents.send('update', updateState); }
/**
 * The minisign check of a downloaded update (ADR 034). Without resources/update-key.pub (builds made before the
 * author created the release key) there is nothing to check against, and the update goes ahead as before.
 * @param {{ version: string, sha512?: string, files?: { sha512?: string }[] }} info
 * @returns {Promise<{ ok: boolean, reason?: string }>}
 */
async function verifyUpdate(info) {
  const keyFile = path.join(__dirname, '..', 'resources', 'update-key.pub');
  if (!fs.existsSync(keyFile)) return { ok: true };
  const pub = /** @type {{ owner: string, repo: string }} */ (require('../package.json').build.publish[0]);
  const base = `https://github.com/${pub.owner}/${pub.repo}/releases/download/v${info.version}/`;
  const fetchText = async (/** @type {string} */ name) => {
    const r = await fetch(base + name, { redirect: 'follow' });
    if (r.status === 404) return '';
    if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
    return r.text();
  };
  return require('./core/updateSig.cjs').checkUpdate(info, fetchText, fs.readFileSync(keyFile, 'utf8'));
}

async function checkForUpdates(/** @type {any} */ manual) {
  if (!app.isPackaged || edition.claudeOnly()) { setUpdate({ state: 'dev' }); return updateState; }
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
  try { await autoUpdater.checkForUpdates(); } catch (e) { if (manual) setUpdate({ state: 'error', message: /** @type {Error} */ (e).message }); }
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
    ...(process.platform === 'darwin' ? [/** @type {Electron.MenuItemConstructorOptions} */ ({ role: 'appMenu' })] : [{ label: 'File', submenu: [/** @type {Electron.MenuItemConstructorOptions} */ ({ role: 'quit', label: 'Exit' })] }]),
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: /** @type {Electron.MenuItemConstructorOptions[]} */ ([{ role: 'reload' }, ...(DEV ? [{ role: 'toggleDevTools' }] : []), { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { label: 'Focus mode', accelerator: 'F11', registerAccelerator: false, click: () => send('focus', 'toggle') }]) },
    ...(process.platform === 'darwin' ? [/** @type {Electron.MenuItemConstructorOptions} */ ({ role: 'windowMenu' })] : []),
    { label: 'Help', submenu: [{ label: 'Claude Code sign-in help', click: () => shell.openExternal('https://docs.claude.com/en/docs/claude-code/setup') }, ...(edition.claudeOnly() ? [] : [{ label: 'Ollama', click: () => shell.openExternal('https://ollama.com/download') }])] },
  ]));
  createWindow();
  if (!edition.claudeOnly()) readQuietly();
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
