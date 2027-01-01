// Voice Lab training runs (ADR 060, PR C5). A run trains one adapter from one dataset with `tools/voice-train/train.py`
// (a child process; one JSON event per stdout line). Runs live in `<userData>/voice-lab/runs/<id>/`: `run.json` (state
// and loss history), `train.log` (everything else the trainer printed), `checkpoints/`, and `adapter/` when done.
//
// Pause: a PAUSE file in the run folder; the trainer saves a checkpoint and stops. Stop (cancel) kills the process; the
// last checkpoint stays, so both can be resumed. If the card runs out of memory, the run is retried once from its last
// checkpoint with half the training length (12 GB cards; HANDOFF C.2 step 7).
const fs = require('fs');
const path = require('path');
const { storeJSON, readJSON } = require('../storage/atomic.cjs');

/** @type {Readonly<{ rank: number, epochs: number, lr: number, seqLen: number, maxSteps?: number }>} */
const DEFAULTS = Object.freeze({ rank: 16, epochs: 2, lr: 2e-4, seqLen: 4096 });
const ID = /^[\w.-]{1,100}$/;

/** @param {string} userData */
const runsDir = userData => path.join(userData, 'voice-lab', 'runs');
/** @param {string} userData @param {string} id */
function runDir(userData, id) {
  if (!ID.test(String(id))) throw Object.assign(new Error('That is not a Voice Lab run id.'), { code: 'VOICE_ID' });
  return path.join(runsDir(userData), id);
}

/** Reads a run, or null. @param {string} userData @param {string} id @returns {any} */
const load = (userData, id) => readJSON(path.join(runDir(userData, id), 'run.json'), null);
/** @param {string} userData @param {any} run */
const save = (userData, run) => { storeJSON(path.join(runDir(userData, run.id), 'run.json'), run); return run; };

/** All runs, newest first. @param {string} userData */
function list(userData) {
  const d = runsDir(userData);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter(x => ID.test(x)).map(x => load(userData, x)).filter(Boolean)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

/**
 * A new run for a dataset. @param {string} userData
 * @param {{ dataset: { id: string, dir: string, train: number }, base: { name: string, dir: string }, settings?: Partial<typeof DEFAULTS> }} o
 */
function create(userData, o) {
  const id = `${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}-${o.base.name}`.replace(/[^\w.-]/g, '-').slice(0, 100);
  fs.mkdirSync(runDir(userData, id), { recursive: true });
  return save(userData, {
    schemaVersion: 1, id, createdAt: new Date().toISOString(), dataset: { id: o.dataset.id, dir: o.dataset.dir, train: o.dataset.train },
    base: { name: o.base.name, dir: o.base.dir }, settings: { ...DEFAULTS, ...(o.settings || {}) },
    status: 'new', step: 0, total: 0, loss: [], evalLoss: [], retries: 0, adapter: null, error: '',
  });
}

/** Asks a running trainer to save a checkpoint and stop. @param {string} userData @param {string} id */
function pause(userData, id) { fs.writeFileSync(path.join(runDir(userData, id), 'PAUSE'), ''); }

/** Splits a stream into lines. @param {(line: string) => void} onLine */
function lines(onLine) {
  let buf = '';
  return {
    push(/** @type {Buffer | string} */ chunk) { buf += String(chunk); let i; while ((i = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, i).replace(/\r$/, '')); buf = buf.slice(i + 1); } },
    end() { if (buf) onLine(buf); buf = ''; },
  };
}

/**
 * Runs (or resumes) the trainer once and resolves with the run's new state.
 * @param {string} userData @param {string} id
 * @param {{ python: string, pythonArgs?: string[], script: string, spawn: typeof import('child_process').spawn, signal?: AbortSignal, onUpdate?: (run: any) => void, env?: Record<string, string> }} deps
 */
function runOnce(userData, id, deps) {
  const dir = runDir(userData, id);
  /** @type {any} */
  const run = load(userData, id);
  const resume = run.step > 0 || fs.existsSync(path.join(dir, 'checkpoints'));
  const s = run.settings;
  const args = [...(deps.pythonArgs ?? ['-I', '-u']), deps.script, '--dataset', run.dataset.dir, '--base', run.base.dir, '--out', dir,
    '--rank', String(s.rank), '--epochs', String(s.epochs), '--lr', String(s.lr), '--seq-len', String(s.seqLen), ...(resume ? ['--resume'] : []), ...(s.maxSteps ? ['--max-steps', String(s.maxSteps)] : [])];
  const log = fs.createWriteStream(path.join(dir, 'train.log'), { flags: 'a' });
  log.write(`\n=== ${new Date().toISOString()} ${resume ? 'resume' : 'start'} seq-len ${s.seqLen}\n`);
  fs.rmSync(path.join(dir, 'PAUSE'), { force: true });   // a stale request must not stop the new run at once
  Object.assign(run, { status: 'running', error: '' });
  save(userData, run);
  deps.onUpdate?.(run);
  return new Promise(resolve => {
    const child = deps.spawn(deps.python, args, { cwd: dir, windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8', ...(deps.env || {}) } });
    /** @type {any} */
    let last = null;
    const onEvent = (/** @type {any} */ e) => {
      last = e;
      if (e.event === 'start') run.total = e.total;
      if (e.event === 'progress') { run.step = e.step; run.total = e.total || run.total; run.epoch = e.epoch; run.loss.push([e.step, e.loss]); if (run.loss.length > 2000) run.loss.splice(0, run.loss.length - 2000); }
      if (e.event === 'eval') run.evalLoss.push([e.step, e.loss]);
      if (e.event === 'checkpoint') run.checkpoint = e.step;
      if (e.event === 'done') { run.adapter = e.adapter; run.step = e.step; }
      if (e.event === 'error') run.error = e.message;
      if (['start', 'progress', 'eval', 'checkpoint'].includes(e.event)) { save(userData, run); deps.onUpdate?.(run); }
    };
    const out = lines(l => {
      if (l.startsWith('{')) { try { const e = JSON.parse(l); if (e && typeof e.event === 'string') { onEvent(e); return; } } catch { /* log text */ } }
      log.write(`${l}\n`);
    });
    const err = lines(l => log.write(`${l}\n`));
    child.stdout?.on('data', out.push);
    child.stderr?.on('data', err.push);
    const kill = () => { try { child.kill(); } catch { /* gone */ } };
    deps.signal?.addEventListener('abort', kill, { once: true });
    let settled = false;
    const finish = (/** @type {number | null} */ code, /** @type {string} */ spawnError = '') => {
      if (settled) return;
      settled = true;
      out.end(); err.end();
      deps.signal?.removeEventListener('abort', kill);
      run.status = deps.signal?.aborted ? 'stopped' : last?.event === 'done' ? 'done' : last?.event === 'paused' ? 'paused'
        : last?.event === 'error' && last.code === 'OOM' ? 'oom' : 'failed';
      if (spawnError) run.error = spawnError;
      else if (run.status === 'failed' && !run.error) run.error = `The trainer stopped unexpectedly (exit code ${code}). See train.log.`;
      try { fs.rmSync(path.join(dir, 'PAUSE'), { force: true }); } catch { /* none */ }
      save(userData, run);
      deps.onUpdate?.(run);
      log.end(() => resolve(run));   // after the log is on disk
    };
    child.on('error', e => finish(null, `The trainer could not start: ${e.message}`));
    child.on('close', code => finish(code));
  });
}

/**
 * Runs to the end, a pause or a stop; out of memory → one retry with half the length, from the last checkpoint.
 * @param {string} userData @param {string} id @param {Parameters<typeof runOnce>[2]} deps
 */
async function run(userData, id, deps) {
  let r = await runOnce(userData, id, deps);
  if (r.status === 'oom' && r.retries < 1 && r.settings.seqLen > 1024) {
    r.retries++;
    r.settings.seqLen = Math.floor(r.settings.seqLen / 2);
    r.notes = [...(r.notes || []), `The graphics card ran out of memory; continuing with a training length of ${r.settings.seqLen} tokens.`];
    save(userData, r);
    r = await runOnce(userData, id, deps);
  }
  if (r.status === 'oom') { r.status = 'failed'; r.error = 'The graphics card ran out of memory even with a shorter training length. Close other programs that use the GPU, or use a lower rank.'; save(userData, r); }
  return r;
}

/** Removes a run that is not running. @param {string} userData @param {string} id */
function remove(userData, id) {
  const r = load(userData, id);
  if (r?.status === 'running') throw new Error('Stop the training first.');
  fs.rmSync(runDir(userData, id), { recursive: true, force: true });
  return list(userData);
}

/** Where train.py is: next to the packaged app, or in the repo. @param {{ isPackaged: boolean, resourcesPath?: string }} app */
function scriptPath(app) {
  return app.isPackaged && app.resourcesPath ? path.join(app.resourcesPath, 'voice-train', 'train.py') : path.join(__dirname, '..', '..', 'tools', 'voice-train', 'train.py');
}

module.exports = { lines, DEFAULTS, create, load, list, pause, run, runOnce, remove, scriptPath, runsDir };
