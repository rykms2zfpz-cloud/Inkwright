// KoboldCpp run by Inkwright itself (author's list, 2026-12-14; ADR 036). Before, KoboldCpp had to be downloaded,
// started with a model and kept running by hand, and nothing said how. Now Inkwright:
// - downloads the official Windows build from KoboldCpp's GitHub releases (after the author clicks, with the size
//   shown), checked against the SHA-256 GitHub publishes for that file;
// - offers the GGUF files Ollama already has on disk as KoboldCpp models (Ollama keeps them as plain GGUF blobs), so
//   no second copy of a model is needed;
// - starts KoboldCpp headless with the picked model, waits until it answers, and stops it again (whole process tree)
//   to free the graphics card when another model needs it. KoboldCpp has no documented "unload" call: stopping the
//   process is the only sure way to give the VRAM back.
// Flags (KoboldCpp wiki and README, 1.126): --model, --port, --contextsize, --gpulayers -1 (autofit), --usecuda /
// --usevulkan, --skiplauncher (no GUI launcher), --quiet (no prompts or output in its console).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn: realSpawn, execFile, execFileSync } = require('child_process');
const { appError } = require('../storage/atomic.cjs');
const kobold = require('./providers/koboldcpp.cjs');

const RELEASE_API = 'https://api.github.com/repos/LostRuins/koboldcpp/releases/latest';
/** The Windows builds: koboldcpp.exe is for NVIDIA cards, the nocuda build runs on any card through Vulkan. */
const VARIANTS = { cuda: 'koboldcpp.exe', vulkan: 'koboldcpp-nocuda.exe' };
const RETRIES = 5;   // each version check waits up to 3 s for an answer
const START_TIMEOUT = 5 * 60 * 1000;   // a 14 GB model from a hard disk can take minutes

/** Where Inkwright keeps its own copy. @param {string} userData */
function defaultExe(userData) { return path.join(userData, 'koboldcpp', 'koboldcpp.exe'); }

const EXE_NAMES = ['koboldcpp.exe', 'koboldcpp-nocuda.exe', 'koboldcpp-oldpc.exe', 'koboldcpp_cu12.exe'];

/** Drive roots that exist (C:\ to Z:\), for the "X:\KoboldCpp" folders people make. */
function driveRoots() {
  if (process.platform !== 'win32') return [];
  const out = [];
  for (let c = 67; c <= 90; c++) { const r = `${String.fromCharCode(c)}:\\`; try { if (fs.existsSync(r)) out.push(r); } catch { /* no drive */ } }
  return out;
}

/**
 * A KoboldCpp already on this PC (author, 2026-12-14: "it should already be somewhere on my machine"): Inkwright's own
 * copy first, then `KoboldCpp` folders at a drive root, in the home folder, Downloads, Desktop and Programs. Only
 * looks at these places (no disk search), so it is quick. Null when there is none.
 * @param {{ userData: string, roots?: string[], home?: string }} o
 */
function find({ userData, roots = driveRoots(), home = os.homedir() }) {
  const dirs = [path.join(userData, 'koboldcpp')];
  for (const r of roots) dirs.push(path.join(r, 'KoboldCpp'), path.join(r, 'koboldcpp'));
  for (const d of ['', 'Downloads', 'Desktop', 'Documents', path.join('AppData', 'Local', 'Programs')]) dirs.push(path.join(home, d, 'KoboldCpp'), path.join(home, d));
  for (const d of dirs) for (const n of EXE_NAMES) { const p = path.join(d, n); try { if (fs.statSync(p).isFile()) return p; } catch { /* not here */ } }
  return null;
}

/**
 * The .gguf model files next to koboldcpp.exe and in its `models` folder: { name, file, size }. Read only.
 * @param {string} exe
 */
function ggufNear(exe) {
  const dir = path.dirname(exe);
  /** @type {{ name: string, file: string, size: number }[]} */
  const out = [];
  for (const d of [dir, path.join(dir, 'models')]) {
    let names;
    try { names = fs.readdirSync(d); } catch { continue; }
    for (const n of names) {
      if (!/\.gguf$/i.test(n)) continue;
      const file = path.join(d, n);
      try { out.push({ name: n.replace(/\.gguf$/i, ''), file, size: fs.statSync(file).size }); } catch { /* gone */ }
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The newest release and its Windows builds, with the SHA-256 GitHub publishes for each file.
 * @param {typeof fetch} [fetchFn]
 */
async function latest(fetchFn = fetch) {
  let r;
  try { r = await fetchFn(RELEASE_API, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'Inkwright' } }); } catch { throw appError('KOBOLD_OFFLINE', 'Couldn’t reach GitHub to find KoboldCpp. Check the internet connection and try again.'); }
  if (!r.ok) throw appError('KOBOLD_OFFLINE', `GitHub didn’t answer (error ${r.status}). Try again later.`);
  const j = /** @type {any} */ (await r.json());
  const assets = (j.assets || []).filter((/** @type {any} */ a) => Object.values(VARIANTS).includes(a.name)).map((/** @type {any} */ a) => ({
    name: String(a.name), size: Number(a.size), url: String(a.browser_download_url), sha256: String(a.digest || '').replace(/^sha256:/, '') }));
  return { version: String(j.tag_name || '').replace(/^v/, ''), assets };
}

/**
 * Downloads the build for this PC's card into Inkwright's data folder (as koboldcpp.exe, whichever build it is).
 * @param {string} userData
 * @param {{ variant?: 'cuda' | 'vulkan', fetchFn?: typeof fetch, download?: typeof import('../comfy/download.cjs').downloadFile, onProgress?: (done: number, total: number) => void, signal?: AbortSignal }} [o]
 */
async function install(userData, { variant = 'cuda', fetchFn, download, onProgress, signal } = {}) {
  const rel = await latest(fetchFn);
  const a = rel.assets.find((/** @type {any} */ x) => x.name === VARIANTS[variant]);
  if (!a) throw appError('KOBOLD_MISSING', `The newest KoboldCpp release has no ${VARIANTS[variant]}. Download it by hand from https://github.com/LostRuins/koboldcpp/releases and pick it under “I already have KoboldCpp”.`);
  if (!/^[0-9a-f]{64}$/.test(a.sha256)) throw appError('DOWNLOAD_HASH', 'GitHub gave no SHA-256 for this KoboldCpp file, so it is not downloaded (it could not be checked).');
  if (!/^https:\/\/github\.com\/LostRuins\/koboldcpp\/releases\/download\//.test(a.url)) throw appError('DOWNLOAD_URL', 'That KoboldCpp download address is not on KoboldCpp’s own GitHub page.');
  const dest = defaultExe(userData);
  await (download || require('../comfy/download.cjs').downloadFile)({ url: a.url, sha256: a.sha256, size: a.size, dest }, { allowHosts: ['github.com'], onProgress, signal });
  return { exe: dest, version: rel.version, file: a.name, size: a.size };
}

/** Ollama's models folder (OLLAMA_MODELS, or ~/.ollama/models). @param {NodeJS.ProcessEnv} [env] */
function ollamaModelsDir(env = process.env) { return env.OLLAMA_MODELS || path.join(os.homedir(), '.ollama', 'models'); }

/**
 * The GGUF files of the models Ollama has downloaded: { name (as Ollama shows it), file, size }. Read only.
 * @param {string} [dir] Ollama's models folder
 */
function ollamaModels(dir = ollamaModelsDir()) {
  const root = path.join(dir, 'manifests');
  /** @type {{ name: string, file: string, size: number }[]} */
  const out = [];
  /** @param {string} d @param {string[]} parts */
  const walk = (d, parts) => {
    /** @type {fs.Dirent[]} */
    let items;
    try { items = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }   // no Ollama models
    for (const it of items) {
      const p = path.join(d, it.name);
      if (it.isDirectory()) { walk(p, [...parts, it.name]); continue; }
      try {
        const m = JSON.parse(fs.readFileSync(p, 'utf8'));
        const layer = (m.layers || []).find((/** @type {any} */ l) => l.mediaType === 'application/vnd.ollama.image.model');
        if (!layer?.digest) continue;
        const file = path.join(dir, 'blobs', String(layer.digest).replace(':', '-'));
        if (!fs.existsSync(file)) continue;
        const [host, ...rest] = parts;
        const repo = host === 'registry.ollama.ai' && rest[0] === 'library' ? rest.slice(1).join('/') : [host, ...rest].join('/');
        out.push({ name: `${repo}:${it.name}`, file, size: Number(layer.size) || 0 });
      } catch { /* not a manifest */ }
    }
  };
  walk(root, []);
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** The chat template a model needs, guessed from its name (ChatML for Qwen and most fine-tunes of it). @param {string} name */
function templateFor(name) { return /qwen|chatml|hermes|dolphin|yi-/i.test(String(name)) ? 'chatml' : 'mistral'; }

/** @param {string} host */
function portOf(host) { try { const u = new URL(host); return Number(u.port) || (u.protocol === 'https:' ? 443 : 80); } catch { return 5001; } }

/**
 * The command line for one start; `lora` is a preset voice's adapter (ADR 060, C7). @param {{ model: string, lora?: string, loramult?: number, port?: number, contextsize?: number | undefined, gpu?: 'cuda' | 'vulkan' | 'cpu' | undefined }} o
 */
function args({ model, lora = '', loramult = 1, port = 5001, contextsize = 16384, gpu = 'cuda' }) {
  return ['--model', model, ...(lora ? ['--lora', lora, ...(loramult !== 1 ? ['--loramult', String(loramult)] : [])] : []), '--port', String(port), '--contextsize', String(contextsize), '--gpulayers', gpu === 'cpu' ? '0' : '-1',
    ...(gpu === 'cuda' ? ['--usecuda'] : gpu === 'vulkan' ? ['--usevulkan'] : []), '--skiplauncher', '--quiet'];
}

/**
 * One KoboldCpp process that Inkwright started. A KoboldCpp the author started by hand is used as it is and never
 * stopped by Inkwright.
 * @param {{ spawn?: typeof realSpawn, version?: (host: string) => Promise<string | null>, kill?: (pid: number) => void, sleep?: (ms: number) => Promise<void>, now?: () => number, args?: (o: any) => string[] }} [deps] `args`: another command line (the voice, ADR 147)
 */
function runner(deps = {}) {
  const spawn = deps.spawn || realSpawn;
  const version = deps.version || kobold.version;
  const sleep = deps.sleep || (ms => new Promise(r => setTimeout(r, ms)));
  const now = deps.now || Date.now;
  const kill = deps.kill || ((/** @type {number} */ pid) => {
    if (process.platform === 'win32') execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => {});
    else try { process.kill(pid); } catch { /* already gone */ }
  });
  /** @type {{ proc: any, model: string, lora?: string, loramult?: number, host: string, exited: boolean, log: string } | null} */
  let cur = null;

  /** @param {string} host */
  async function waitGone(host) { for (let i = 0; i < 40 && await version(host); i++) await sleep(250); }

  return {
    /** What runs now: 'inkwright' (ours, with which model), 'external' (started by hand) or 'stopped'. @param {string} host */
    async state(host) {
      const v = await version(host);
      if (!v) return { state: 'stopped', version: null, model: null };
      return cur && !cur.exited && cur.host === host ? { state: 'inkwright', version: v, model: cur.model } : { state: 'external', version: v, model: null };
    },
    /**
     * Makes sure KoboldCpp answers at `host` with `model`: starts it if nothing runs, restarts ours if it has another
     * model. An external KoboldCpp is used as it is.
     * @param {{ exe: string, model: string, lora?: string, loramult?: number, host: string, contextsize?: number, gpu?: 'cuda' | 'vulkan' | 'cpu', onStage?: (m: string) => void, signal?: AbortSignal }} o
     */
    async ensure({ exe, model, lora = '', loramult = 1, host, contextsize, gpu, onStage, signal }) {
      let running = await version(host);
      // A program that is writing can miss a check: ask again before believing it hangs. A second one next to it would
      // take the memory twice, and nobody would ever stop the first.
      for (let i = 0; !running && i < RETRIES && cur && !cur.exited && cur.host === host; i++) {
        if (signal?.aborted) throw Object.assign(new Error('Cancelled'), { cancelled: true });
        if (!i) onStage?.('KoboldCpp does not answer; asking again');
        await sleep(1000);
        running = await version(host);
      }
      if (running && cur && !cur.exited && cur.host === host && cur.model === model && (cur.lora || '') === lora && (cur.loramult ?? 1) === loramult) return { started: false, ms: 0, external: false };
      if (running && !(cur && !cur.exited && cur.host === host)) return { started: false, ms: 0, external: true };
      if (running) await this.stop(host);
      if (!exe || !fs.existsSync(exe)) throw appError('KOBOLD_MISSING', 'KoboldCpp isn’t installed yet. Get it in Settings › AI › KoboldCpp.');
      if (!model || !fs.existsSync(model)) throw appError('KOBOLD_MODEL', 'Pick the model KoboldCpp should run in Settings › AI › KoboldCpp.');
      if (lora && !fs.existsSync(lora)) throw appError('KOBOLD_LORA', 'The preset voice’s adapter file is missing on this PC.');
      if (cur && !cur.exited) await this.stop(cur.host);   // it hangs, or runs at an address from before
      const t = now();
      onStage?.(`Starting KoboldCpp with ${path.basename(model)}${lora ? ' and the preset voice' : ''}`);
      const proc = spawn(exe, (deps.args || args)({ model, lora, loramult, port: portOf(host), contextsize, gpu }), { cwd: path.dirname(exe), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      const me = { proc, model, lora, loramult, host, exited: false, log: '' };
      cur = me;
      const keep = (/** @type {any} */ d) => { me.log = (me.log + String(d)).slice(-4000); };
      proc.stdout?.on('data', keep); proc.stderr?.on('data', keep);
      proc.on('exit', () => { me.exited = true; });
      proc.on('error', (/** @type {Error} */ e) => { me.exited = true; me.log += `\n${e.message}`; });
      while (!(await version(host))) {
        if (signal?.aborted) { this.stop(host); throw Object.assign(new Error('Cancelled'), { cancelled: true }); }
        if (me.exited) {
          const last = me.log.trim().split(/\r?\n/).filter(Boolean).slice(-2).join(' ');
          cur = null;
          throw appError('KOBOLD_START', `KoboldCpp stopped while loading the model${last ? ` (it said: ${last.slice(0, 300)})` : ''}. If the graphics card is too small for this model, pick a smaller one or lower the context size.`);
        }
        if (now() - t > START_TIMEOUT) { this.stop(host); throw appError('KOBOLD_START', 'KoboldCpp didn’t finish loading the model within 5 minutes, so it was stopped.'); }
        await sleep(1000);
      }
      return { started: true, ms: now() - t, external: false };
    },
    /** Stops KoboldCpp if Inkwright started it (frees the graphics card). Returns true when it stopped one. @param {string} [host] */
    async stop(host) {
      if (!cur || cur.exited) { cur = null; return false; }
      const h = host || cur.host, me = cur;
      kill(me.proc.pid);
      cur = null;
      await waitGone(h);
      for (let i = 0; i < 40 && !me.exited; i++) await sleep(250);   // one that hangs is silent long before it is gone
      return true;
    },
    /** For quitting the app: waits until Windows has stopped it, or it could outlive Inkwright and keep the graphics card. */
    stopNow() {
      if (cur && !cur.exited) {
        if (deps.kill || process.platform !== 'win32') kill(cur.proc.pid);
        else try { execFileSync('taskkill', ['/PID', String(cur.proc.pid), '/T', '/F'], { windowsHide: true, timeout: 5000, stdio: 'ignore' }); } catch { /* already gone */ }
      }
      cur = null;
    },
  };
}

/** @type {ReturnType<typeof runner> | null} */
let one = null;
/** The app's one runner (there is one graphics card). */
function shared() { return (one ||= runner()); }

module.exports = { shared, latest, install, defaultExe, find, ggufNear, ollamaModels, ollamaModelsDir, templateFor, args, portOf, runner, VARIANTS, RELEASE_API };
