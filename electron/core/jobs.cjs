// Long-running work (writing chapters, overnight runs, downloads) as observable jobs: one main job at a time, plus one
// download or install next to it.
const crypto = require('crypto');
const path = require('path');
const limit = require('../ai/claudeLimit.cjs');

class Job {
  /** @param {string} kind @param {((snapshot: any) => void) | undefined} [emit] */
  constructor(kind, emit) {
    this.id = crypto.randomUUID();
    this.kind = kind;
    this.status = 'running';     // running | done | error | cancelled
    this.stage = 'Starting';
    /** @type {{ t: number, msg: string, level: string }[]} */
    this.events = [];
    this.text = '';              // live model output of the current step
    /** @type {any} */
    this.result = null;
    /** @type {any} */
    this.early = null;           // ideas that are there already while the others are still being written (ADR 177)
    this.error = '';
    this.progress = 0;
    this.loop = false;
    this.stopAfter = false;
    /** @type {any[]} */
    this.chapters = [];
    /** @type {{ until: any, local: boolean } | null} */
    this.waiting = null;         // { until, local }: waiting for Claude's usage limit to reset (ADR 065)
    /** @type {(() => void) | null} */
    this._local = null;
    this.started = Date.now();
    this.lane = 'main';          // 'main' (one at a time) or 'background' (downloads and installs)
    this.controller = new AbortController();
    this._emit = emit;
    /** @type {NodeJS.Timeout | undefined} */
    this._timer = undefined;
  }
  get signal() { return this.controller.signal; }
  get cancelled() { return this.controller.signal.aborted; }
  /** @param {string} msg @param {string} [level] */
  say(msg, level = 'info') { this.events.push({ t: (Date.now() - this.started) / 1000, msg, level }); this.changed(true); }
  /** @param {string} stage */
  setStage(stage) { this.stage = stage; this.text = ''; this.say(stage, 'stage'); }
  /** @param {string} t */
  token(t) { this.text += t; this.changed(); }
  /**
   * Waits until Claude can be asked again. `local`: the author may choose a local model instead.
   * @param {any} e the CLAUDE_LIMIT error @param {{ local?: boolean }} [o] @returns {Promise<string>} 'again' or 'local'
   */
  async waitLimit(e, { local = false } = {}) {
    const stage = this.stage, until = limit.nextTry(e.resetAt);
    this.waiting = { until, local };
    this.stage = `Waiting for Claude until ${limit.when(until)}`;
    this.say(`Claude’s usage limit is reached. Nothing is lost; the next try is at ${limit.when(until)}.`, 'warn');
    const choice = new Promise(res => { this._local = local ? () => res('local') : null; });
    try { return await limit.wait({ until, signal: this.signal, choice }); }
    finally { this.waiting = null; this._local = null; this.stage = stage; this.changed(true); }
  }
  /** "Continue with the local director" while waiting. */
  useLocal() { this._local?.(); }
  /** @param {any} [reason] 'quit' when the app is closing (an overnight run then resumes on the next start) */
  cancel(reason) { this.controller.abort(reason); }
  snapshot() {
    return { id: this.id, kind: this.kind, lane: this.lane, started: this.started, status: this.status, stage: this.stage, events: this.events, text: this.text.slice(-6000), result: this.result, early: this.early, error: this.error,
      progress: this.progress, loop: this.loop, stopAfter: this.stopAfter, waiting: this.waiting, chapters: this.chapters, elapsed: (Date.now() - this.started) / 1000 };
  }
  changed(now = false) {
    if (!this._emit) return;
    if (now) { clearTimeout(this._timer); this._timer = undefined; this._emit(this.snapshot()); return; }
    if (this._timer) return;
    this._timer = setTimeout(() => { this._timer = undefined; this._emit?.(this.snapshot()); }, 120);
  }
}

// Reading books into the reference library (`refs`) has a thread of its own, and looking up their ratings (`refs-ratings`) only waits on Claude.
// Downloads and installs only wait on the network and don't use the AI or the graphics card, so they run in their own
// lane next to the main work: an 8 GB model download must not block planning or writing for half an hour.
const BACKGROUND = new Set(['download', 'setup', 'refs', 'refs-ratings']);
/** @param {string} kind @returns {'main' | 'background'} */
const laneOf = kind => (BACKGROUND.has(kind) ? 'background' : 'main');

class Jobs {
  /** @param {(snapshot: any) => void} [emit] */
  constructor(emit) {
    this.emit = emit;
    /** @type {Job | null} */
    this.current = null;
    /** @type {Job | null} */
    this.background = null;
  }
  /** @param {string} kind @param {(job: Job) => any} fn */
  start(kind, fn) {
    const lane = laneOf(kind);
    const busy = lane === 'main' ? this.current : this.background;
    if (busy && busy.status === 'running')
      throw new Error(lane === 'main' ? 'Another task is still running. Stop it or wait.' : 'Another download or install, or a book import, is still running. Wait for it to finish.');
    const job = new Job(kind, this.emit);
    job.lane = lane;
    if (lane === 'main') this.current = job; else this.background = job;
    job.changed(true);
    (async () => {
      try {
        await fn(job);
        if (job.status === 'running') { job.status = 'done'; if (job.stage === 'Starting') job.stage = 'Done'; }
      } catch (error) {
        const e = /** @type {any} */ (error);
        if (e.cancelled || job.cancelled) { job.status = 'cancelled'; job.stage = job.loop ? `Stopped. ${job.chapters.length} finished chapter(s) kept; the one in progress was not saved.` : 'Cancelled (nothing was saved for this step)'; job.say(job.stage, 'warn'); }
        else { job.status = 'error'; job.error = e.message || String(e); job.stage = 'Error'; job.say(`Error: ${job.error}`, 'error'); }
      }
      job.changed(true);
    })();
    return job;
  }
  /** Cancels the job with this id (in either lane). @param {string} id */
  cancel(id) {
    const job = [this.current, this.background].find(j => j && j.id === id);
    if (!job) return false;
    job.cancel();
    return true;
  }
  /**
   * Stops a novel from being left (closed, deleted, or changed for another one) while the main task works on it: the list
   * of its explicit chapters protects only the novel that is open. Loading the same novel again is fine.
   * @param {string | null | undefined} from the open novel's folder @param {string} [to]
   */
  mayLeave(from, to) {
    if (!from || this.current?.status !== 'running' || (to && path.resolve(from).toLowerCase() === path.resolve(to).toLowerCase())) return;
    throw new Error('Inkwright is still working on this novel. Wait until it is done, or stop it first.');
  }
  /** @param {any} [reason] */
  cancelAll(reason) { this.current?.cancel(reason); this.background?.cancel(reason); }
}

module.exports = { Job, Jobs, laneOf };
