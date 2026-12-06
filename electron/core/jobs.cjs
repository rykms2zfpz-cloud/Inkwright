// Long-running work (writing chapters, overnight runs, downloads) as observable jobs. One job at a time per novel.
const crypto = require('crypto');

class Job {
  constructor(kind, emit) {
    this.id = crypto.randomUUID();
    this.kind = kind;
    this.status = 'running';     // running | done | error | cancelled
    this.stage = 'Starting';
    this.events = [];
    this.text = '';              // live model output of the current step
    this.result = null;
    this.error = '';
    this.progress = 0;
    this.loop = false;
    this.stopAfter = false;
    this.chapters = [];
    this.started = Date.now();
    this.controller = new AbortController();
    this._emit = emit;
    this._timer = null;
  }
  get signal() { return this.controller.signal; }
  get cancelled() { return this.controller.signal.aborted; }
  say(msg, level = 'info') { this.events.push({ t: (Date.now() - this.started) / 1000, msg, level }); this.changed(true); }
  setStage(stage) { this.stage = stage; this.text = ''; this.say(stage, 'stage'); }
  token(t) { this.text += t; this.changed(); }
  /** @param {any} [reason] 'quit' when the app is closing (an overnight run then resumes on the next start) */
  cancel(reason) { this.controller.abort(reason); }
  snapshot() {
    return { id: this.id, kind: this.kind, status: this.status, stage: this.stage, events: this.events, text: this.text.slice(-6000), result: this.result, error: this.error,
      progress: this.progress, loop: this.loop, stopAfter: this.stopAfter, chapters: this.chapters, elapsed: (Date.now() - this.started) / 1000 };
  }
  changed(now = false) {
    if (!this._emit) return;
    if (now) { clearTimeout(this._timer); this._timer = null; this._emit(this.snapshot()); return; }
    if (this._timer) return;
    this._timer = setTimeout(() => { this._timer = null; this._emit(this.snapshot()); }, 120);
  }
}

class Jobs {
  constructor(emit) { this.emit = emit; this.current = null; }
  start(kind, fn) {
    if (this.current && this.current.status === 'running') throw new Error('Another task is still running. Stop it or wait.');
    const job = new Job(kind, this.emit);
    this.current = job;
    job.changed(true);
    (async () => {
      try {
        await fn(job);
        if (job.status === 'running') { job.status = 'done'; if (job.stage === 'Starting') job.stage = 'Done'; }
      } catch (e) {
        if (e.cancelled || job.cancelled) { job.status = 'cancelled'; job.stage = job.loop ? `Stopped. ${job.chapters.length} finished chapter(s) kept; the one in progress was not saved.` : 'Cancelled (nothing was saved for this step)'; job.say(job.stage, 'warn'); }
        else { job.status = 'error'; job.error = e.message || String(e); job.stage = 'Error'; job.say(`Error: ${job.error}`, 'error'); }
      }
      job.changed(true);
    })();
    return job;
  }
}

module.exports = { Job, Jobs };
