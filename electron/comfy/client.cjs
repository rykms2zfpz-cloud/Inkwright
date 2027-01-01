// ComfyUI on this PC (HANDOFF Part 5.1 and 5.4 step 3; ADR 015). Finds an install, checks a running server, reads
// the model lists from the loader nodes, and runs API-format workflows: POST /prompt, progress over the WebSocket
// /ws?clientId=…, results from /history/<id> + /view, cancel with /interrupt, free the card with /free.
// ComfyUI has no authentication, so only a server on this PC is used, and one listening on the network is flagged.
// Node's built-in fetch and WebSocket are used (no package).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const { appError } = require('../storage/atomic.cjs');

const DEFAULT = 'http://127.0.0.1:8188';
const LOOPBACK = ['127.0.0.1', 'localhost', '[::1]', '::1'];
const exists = (/** @type {string} */ p) => { try { return fs.existsSync(p); } catch { return false; } };

/** @param {string} base */
function isLocal(base) { try { return LOOPBACK.includes(new URL(base).hostname); } catch { return false; } }
/** @param {string} base */
function local(base) {
  if (!isLocal(base)) throw appError('COMFY_REMOTE', `Inkwright only uses a ComfyUI on this PC (${DEFAULT}). ComfyUI has no password, so a server elsewhere is not used.`);
  return base.replace(/\/+$/, '');
}

/** The Python that runs a ComfyUI folder, or ''. @param {string} root */
function pythonFor(root) {
  for (const p of [path.join(root, 'venv', 'Scripts', 'python.exe'), path.join(root, '.venv', 'Scripts', 'python.exe'), path.join(root, '..', 'python_embeded', 'python.exe'), path.join(root, 'venv', 'bin', 'python'), path.join(root, '.venv', 'bin', 'python')]) {
    if (exists(p)) return path.normalize(p);
  }
  return '';
}

/**
 * Installs found in the given folders (a ComfyUI folder or the portable folder that holds one) and the ComfyUI
 * Desktop config. @param {{ folders?: string[], appData?: string, localAppData?: string }} [o]
 * @returns {{ kind: 'folder' | 'portable' | 'desktop', root: string, python: string }[]}
 */
function detect({ folders = [], appData = process.env.APPDATA || '', localAppData = process.env.LOCALAPPDATA || '' } = {}) {
  /** @type {{ kind: 'folder' | 'portable' | 'desktop', root: string, python: string }[]} */
  const out = [];
  const add = (/** @type {any} */ x) => { if (x.python && !out.some(o => path.resolve(o.root).toLowerCase() === path.resolve(x.root).toLowerCase())) out.push(x); };
  for (const f of folders) {
    if (!f) continue;
    if (exists(path.join(f, 'main.py'))) add({ kind: exists(path.join(f, '..', 'python_embeded')) ? 'portable' : 'folder', root: f, python: pythonFor(f) });
    else if (exists(path.join(f, 'ComfyUI', 'main.py'))) add({ kind: exists(path.join(f, 'python_embeded')) ? 'portable' : 'folder', root: path.join(f, 'ComfyUI'), python: pythonFor(path.join(f, 'ComfyUI')) });
  }
  // ComfyUI Desktop keeps its models and venv in a base folder named in its config
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(appData, 'ComfyUI', 'config.json'), 'utf8'));
    if (cfg.basePath) add({ kind: 'desktop', root: cfg.basePath, python: pythonFor(cfg.basePath), app: path.join(localAppData, 'Programs', 'ComfyUI', 'ComfyUI.exe') });
  } catch { /* no Desktop app config: nothing to add */ }
  return out;
}

/** Folders worth a look on Windows: `X:\ComfyUI*` and one level deeper (`X:\StableDiffusion\ComfyUI`). */
function commonFolders() {
  if (process.platform !== 'win32') return [path.join(require('os').homedir(), 'ComfyUI')];
  /** @type {string[]} */
  const out = [path.join(require('os').homedir(), 'ComfyUI'), path.join(require('os').homedir(), 'Documents', 'ComfyUI')];
  for (const d of 'CDEFGH') {
    const root = `${d}:\\`;
    /** @type {string[]} */
    let names;
    try { names = fs.readdirSync(root, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name); } catch { continue; }   // no such drive
    for (const n of names) {
      if (/comfy/i.test(n)) out.push(path.join(root, n));
      else if (/^(ai|sd|stable.?diffusion|tools|apps|programs?)$/i.test(n)) {
        try { for (const m of fs.readdirSync(path.join(root, n))) if (/comfy/i.test(m)) out.push(path.join(root, n, m)); } catch { /* unreadable folder: skip it */ }
      }
    }
  }
  return out;
}

/** @param {string} url @param {RequestInit & { timeout?: number }} [o] */
async function req(url, o = {}) {
  const r = await fetch(url, { ...o, signal: o.signal || AbortSignal.timeout(o.timeout || 10000) });
  if (!r.ok) throw appError('COMFY_HTTP', `ComfyUI answered ${r.status} for ${new URL(url).pathname}.`);
  return r;
}

/** True if ComfyUI was started to listen on every network address (`--listen` with no host, or 0.0.0.0/::). @param {string[]} argv */
function openToNetwork(argv) {
  const i = argv.indexOf('--listen');
  if (i < 0) return false;
  const v = argv[i + 1];
  if (!v || v.startsWith('--')) return true;
  return v.split(',').some(h => !LOOPBACK.includes(h.trim()));
}

/**
 * Is a ComfyUI running at `base`? @param {string} [base]
 * @returns {Promise<{ running: false } | { running: true, version: string, gpu: string, vramTotalGB: number, vramFreeGB: number, openToNetwork: boolean }>}
 */
async function probe(base = DEFAULT) {
  const b = local(base);
  let s;
  try { s = await (await req(`${b}/system_stats`, { timeout: 3000 })).json(); } catch { return { running: false }; }
  const dev = (s.devices || [])[0] || {};
  const gb = (/** @type {number} */ n) => Math.round((Number(n) || 0) / 1e8) / 10;
  return { running: true, version: String(s.system?.comfyui_version || ''), gpu: String(dev.name || '').replace(/^cuda:\d+\s*/, '').replace(/\s*:\s*cudaMallocAsync$/, ''),
    vramTotalGB: gb(dev.vram_total), vramFreeGB: gb(dev.vram_free), openToNetwork: openToNetwork((s.system?.argv || []).map(String)) };
}

/** A loader node's file list from /object_info, in either input format. @param {any} info @param {string} node @param {string} field */
function combo(info, node, field) {
  const spec = info?.[node]?.input?.required?.[field];
  if (!spec) return [];
  if (Array.isArray(spec[0])) return spec[0].map(String);
  if (spec[0] === 'COMBO' && Array.isArray(spec[1]?.options)) return spec[1].options.map(String);
  return [];
}

/** The model files ComfyUI can load, by folder, and the node types it has. @param {string} [base] */
async function models(base = DEFAULT) {
  const info = await (await req(`${local(base)}/object_info`, { timeout: 30000 })).json();
  return {
    checkpoints: combo(info, 'CheckpointLoaderSimple', 'ckpt_name'),
    diffusion_models: [...combo(info, 'UNETLoader', 'unet_name'), ...combo(info, 'UnetLoaderGGUF', 'unet_name')],
    vae: combo(info, 'VAELoader', 'vae_name'),
    text_encoders: combo(info, 'CLIPLoader', 'clip_name'),
    loras: combo(info, 'LoraLoader', 'lora_name'),
    upscale_models: combo(info, 'UpscaleModelLoader', 'model_name'),
    clip_vision: combo(info, 'CLIPVisionLoader', 'clip_name'),
    background_removal: combo(info, 'LoadBackgroundRemovalModel', 'bg_removal_name'),
    nodes: Object.keys(info),
  };
}

const cancelled = () => Object.assign(appError('CANCELLED', 'Cancelled.'), { cancelled: true });

/**
 * Runs one API-format workflow and returns its images.
 * @param {string} base @param {Record<string, any>} workflow
 * `lostMs`: how long ComfyUI may stay unreachable during a job before the job fails (it crashed or froze).
 * @param {{ onProgress?: ((p: { value: number, max: number, node?: string }) => void) | undefined, onStage?: ((m: string) => void) | undefined, signal?: AbortSignal | undefined, timeoutMs?: number, lostMs?: number }} [o]
 * @returns {Promise<{ promptId: string, images: { filename: string, subfolder: string, type: string, bytes: Buffer }[] }>}
 */
async function run(base, workflow, { onProgress, onStage, signal, timeoutMs = 30 * 60000, lostMs = 60000 } = {}) {
  const b = local(base);
  if (signal?.aborted) { await interrupt(b); throw cancelled(); }
  const clientId = crypto.randomUUID();
  const ws = new WebSocket(`${b.replace(/^http/, 'ws')}/ws?clientId=${clientId}`);
  await new Promise(resolve => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', resolve, { once: true }); setTimeout(resolve, 5000); });
  /** @type {string} */
  let promptId = '';
  try {
    const r = await fetch(`${b}/prompt`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt: workflow, client_id: clientId }), signal: AbortSignal.timeout(30000) });
    const answer = await r.json().catch(() => ({}));
    if (!r.ok || answer.error) {
      const errs = Object.values(answer.node_errors || {}).flatMap((/** @type {any} */ e) => (e.errors || []).map((/** @type {any} */ x) => x.details || x.message)).filter(Boolean);
      throw appError('COMFY_PROMPT', `ComfyUI refused the job: ${answer.error?.message || `error ${r.status}`}${errs.length ? ` (${errs.slice(0, 3).join('; ')})` : ''}.`);
    }
    promptId = answer.prompt_id;
    onStage?.('Queued in ComfyUI');
    await new Promise((resolve, reject) => {
      const done = (/** @type {any} */ e = undefined) => { clearInterval(poll); clearTimeout(timer); signal?.removeEventListener('abort', onAbort); e ? reject(e) : resolve(undefined); };
      const onAbort = () => { interrupt(b).finally(() => done(cancelled())); };
      signal?.addEventListener('abort', onAbort, { once: true });
      const timer = setTimeout(() => { interrupt(b).finally(() => done(appError('COMFY_TIMEOUT', 'ComfyUI took too long; the job was stopped.'))); }, timeoutMs);
      ws.addEventListener('message', ev => {
        if (typeof ev.data !== 'string') return;   // binary frames are live previews
        let m;
        try { m = JSON.parse(ev.data); } catch { return; }   // not JSON: nothing we use
        const d = m.data || {};
        if (d.prompt_id && d.prompt_id !== promptId) return;
        if (m.type === 'execution_start') onStage?.('Rendering in ComfyUI');
        else if (m.type === 'progress') onProgress?.({ value: d.value, max: d.max, node: d.node });
        else if (m.type === 'execution_error') done(appError('COMFY_FAILED', `ComfyUI stopped with an error: ${d.exception_message || 'unknown error'}`.trim()));
        else if (m.type === 'execution_interrupted') done(cancelled());
        else if ((m.type === 'executing' && d.node == null) || m.type === 'execution_success') done();
      });
      // a backup in case WebSocket messages are missed: the history says when the job is finished. It also notices
      // a ComfyUI that crashed or froze: no answer for `lostMs` fails the job.
      let seen = Date.now();
      const poll = setInterval(async () => {
        try {
          const h = (await (await req(`${b}/history/${promptId}`, { timeout: Math.min(10000, lostMs) })).json())[promptId];
          seen = Date.now();
          if (h?.status?.completed) done();
          else if (h?.status?.status_str === 'error') done(appError('COMFY_FAILED', 'ComfyUI stopped with an error.'));
        } catch {   // busy for a moment: try again on the next tick, unless it has been gone too long
          if (Date.now() - seen > lostMs) done(appError('COMFY_LOST', `ComfyUI stopped answering in the middle of the job (for ${Math.round(lostMs / 1000)} s). It may have crashed or run out of memory; Images › Show ComfyUI log shows what it said.`));
        }
      }, Math.min(2000, Math.max(100, lostMs / 4)));
    });
  } finally { try { ws.close(); } catch { /* already closed */ } }

  const h = (await (await req(`${b}/history/${promptId}`)).json())[promptId] || {};
  const images = [];
  for (const out of Object.values(h.outputs || {})) {
    for (const im of [.../** @type {any} */ (out).images || [], .../** @type {any} */ (out)['3d'] || []]) {   // pictures, clips and 3D models
      const q = new URLSearchParams({ filename: im.filename, subfolder: im.subfolder || '', type: im.type || 'output' });
      images.push({ filename: im.filename, subfolder: im.subfolder || '', type: im.type || 'output', bytes: Buffer.from(await (await req(`${b}/view?${q}`)).arrayBuffer()) });
    }
  }
  return { promptId, images };
}

/** @param {string} [base] */
async function interrupt(base = DEFAULT) { try { await req(`${local(base)}/interrupt`, { method: 'POST' }); } catch { /* nothing running or ComfyUI gone: nothing to stop */ } }
/** Unloads ComfyUI's models so the card is free for Ollama again. @param {string} [base] */
async function free(base = DEFAULT) {
  await req(`${local(base)}/free`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ unload_models: true, free_memory: true }) });
}

/** Uploads a reference image for a workflow's LoadImage node. @param {string} base @param {Buffer} bytes @param {string} name */
async function upload(base, bytes, name) {
  const form = new FormData();
  form.append('image', new Blob([new Uint8Array(bytes)], { type: 'image/png' }), name);
  form.append('subfolder', 'inkwright');
  form.append('overwrite', 'true');
  const r = await (await req(`${local(base)}/upload/image`, { method: 'POST', body: form })).json();
  return r.subfolder ? `${r.subfolder}/${r.name}` : r.name;
}

const live = new Set();
/**
 * Starts an installed ComfyUI hidden, on this PC only. Resolves when it answers, or rejects after `waitMs`.
 * Its output goes to `logFile` (kept small: a log over 5 MB starts again), so a crash can be explained.
 * `pidFile`: where the started process is written down, so the next start can stop it if Inkwright couldn't (orphan.cjs).
 * @param {{ root: string, python: string }} install @param {{ port?: number, waitMs?: number, onStage?: (m: string) => void, logFile?: string, pidFile?: string }} [o]
 */
async function start(install, { port = 8188, waitMs = 180000, onStage, logFile, pidFile } = {}) {
  if (!install?.python || !exists(install.python)) throw appError('COMFY_MISSING', 'ComfyUI\'s Python was not found. Pick the ComfyUI folder again in Settings › Images.');
  /** @type {number | 'ignore'} */
  let out = 'ignore';
  if (logFile) {
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    try { if (fs.statSync(logFile).size > 5e6) fs.renameSync(logFile, `${logFile}.old`); } catch { /* no log yet */ }
    out = fs.openSync(logFile, 'a');
    fs.writeSync(out, `\n===== ${new Date().toISOString()} Inkwright starts ComfyUI in ${install.root} =====\n`);
  }
  const cannot = (/** @type {any} */ e) => appError('COMFY_START', `ComfyUI could not be started (${e.message}). Pick its folder again in Settings › Images.`);
  let p;
  try { p = spawn(install.python, ['main.py', '--listen', '127.0.0.1', '--port', String(port), '--disable-auto-launch'], { cwd: install.root, windowsHide: true, stdio: ['ignore', out, out] }); } catch (e) { throw cannot(e); }
  finally { if (typeof out === 'number') fs.closeSync(out); }   // the child keeps its own handle
  const tail = () => { if (!logFile) return ''; try { const t = fs.readFileSync(logFile, 'utf8').trim().split(/\r?\n/).slice(-4).join(' / '); return t ? ` Its last words: ${t.slice(-400)}` : ''; } catch { return ''; } };
  live.add(p);
  /** @type {Error | null} */ let failed = null;
  p.on('error', e => { failed = e; live.delete(p); });   // e.g. the Python was moved or is damaged
  if (pidFile && p.pid) require('./orphan.cjs').record(pidFile, { pid: p.pid, python: install.python, root: install.root, port });
  p.on('close', () => { live.delete(p); if (pidFile) require('./orphan.cjs').forget(pidFile); });
  const base = `http://127.0.0.1:${port}`;
  const t = Date.now();
  while (Date.now() - t < waitMs) {
    if (failed) throw cannot(failed);
    if (p.exitCode != null) throw appError('COMFY_START', `ComfyUI stopped while starting (exit code ${p.exitCode}).${tail() || ' Start it once by hand to see the error.'}`);
    onStage?.(`Starting ComfyUI (${Math.round((Date.now() - t) / 1000)} s)`);
    if ((await probe(base)).running) return base;
    await new Promise(r => setTimeout(r, 1500));
  }
  stop(p);
  throw appError('COMFY_START', 'ComfyUI did not answer within 3 minutes.');
}

/** Stops a ComfyUI we started, with everything it started. @param {any} p */
function stop(p) {
  if (!p || p.exitCode != null) return;
  try { if (process.platform === 'win32' && p.pid) execFile('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }, () => {}); else p.kill('SIGINT'); } catch { /* already gone */ }
}
function stopAll() { for (const p of live) stop(p); }

module.exports = { detect, commonFolders, probe, models, run, interrupt, free, upload, start, stopAll, isLocal, openToNetwork, DEFAULT };
