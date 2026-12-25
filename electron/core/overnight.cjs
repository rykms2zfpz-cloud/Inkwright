// Overnight run (HANDOFF Part 4 item 15, Part 7.1 "durable jobs", acceptance scenario 14). Drafts N chapters in a row
// with the local writer; each one is staged for review in the morning, nothing goes into the book by itself.
// - Durable: the run lives in .margin/inkwright/overnight.json and the chapter in progress in overnight-chapter.json
//   (atomic writes after every beat), so a crash, a forced restart or a Windows update loses at most one beat.
// - Thermal guard: the GPU temperature is checked at most every 30 s; above the limit the run pauses until the card
//   is 5 °C cooler.
// - Claude's usage limit is not a failure (ADR 065): the run waits for the reset, or the local director takes over.
// - Stops after 3 failures in a row. A minor-gate block drops the chapter in progress completely.
const crypto = require('crypto');
const director = require('./director.cjs');
const staging = require('./staging.cjs');
const limit = require('../ai/claudeLimit.cjs');
const { appError } = require('../storage/atomic.cjs');

const RUN = 'inkwright/overnight.json';
const CHAPTER = 'inkwright/overnight-chapter.json';
const SLOT = 30000;          // ms between temperature checks
const COOL = 5;              // °C below the limit before going on
const MAX_FAILS = 3;
const RETRY_WAIT = 15000;

/** @param {any} novel */
const load = novel => { const r = novel.load(RUN, null); return Array.isArray(r?.done) ? r : null; };
/** @param {any} novel @param {any} run */
function save(novel, run) { run.updated = new Date().toISOString(); run.events = (run.events || []).slice(-200); novel.store(RUN, run); return run; }
/** @param {any} run @param {string} msg @param {string} [level] */
function say(run, msg, level = 'info') { run.events.push({ at: new Date().toISOString(), msg, level }); }

/** The chapter in progress, saved after every beat. @param {any} novel */
function checkpoint(novel) {
  return {
    load: () => novel.load(CHAPTER, null),
    save: (/** @type {any} */ s) => novel.store(CHAPTER, s),
    clear: () => novel.store(CHAPTER, null),
  };
}

/**
 * Sets up a new overnight run (replacing a finished one). @param {any} novel
 * @param {{ chapters?: number, note?: string, tempLimit?: number, clips?: boolean }} o
 */
function start(novel, { chapters = 3, note = '', tempLimit = 83, clips = false } = {}) {
  const cur = load(novel);
  if (cur && needsResume(novel)) throw appError('NIGHT_BUSY', 'An overnight run is still going in this novel. Stop it first.');
  checkpoint(novel).clear();
  const n = Math.max(1, Math.min(20, Math.round(Number(chapters)) || 1));
  return save(novel, { version: 1, id: crypto.randomUUID(), status: 'running', chapters: n, note: String(note || ''), tempLimit: Math.max(60, Math.min(95, Number(tempLimit) || 83)), clips: !!clips,
    done: [], failures: 0, started: new Date().toISOString(), events: [{ at: new Date().toISOString(), msg: `Started: ${n} chapter(s)`, level: 'stage' }] });
}

/** True when a run was going when the app stopped: the next start resumes it. @param {any} novel */
function needsResume(novel) { const r = load(novel); return !!r && ['running', 'paused', 'waiting'].includes(r.status); }

/** Marks a run stopped without running it (the author said no to resuming). @param {any} novel */
function stop(novel) { const r = load(novel); if (!r) return null; if (needsResume(novel)) { r.status = 'stopped'; say(r, 'Stopped by the author'); } return save(novel, r); }

/** The night's drafts still waiting for review, as the chapters before the next one (a landed draft is a real chapter now, a discarded one is gone). @param {any} novel @param {any} run */
function pending(novel, run) {
  return asChapters(novel, run.done.map((/** @type {any} */ d) => d.draftId));
}

/** The open drafts of the same night that come before this one (ADR 132). @param {any} novel @param {any} draft */
function earlier(novel, draft) {
  const [run, n] = String(draft.night || '').split('#');
  if (!n) return [];
  const at = (/** @type {any} */ d) => Number(d.night.split('#')[1]);
  return asChapters(novel, staging.list(novel).filter((/** @type {any} */ d) => d.night.startsWith(`${run}#`) && at(d) < Number(n)).sort((/** @type {any} */ a, /** @type {any} */ b) => at(a) - at(b)).map((/** @type {any} */ d) => d.id));
}

/** @param {any} novel @param {string[]} ids */
function asChapters(novel, ids) {
  const out = [];
  for (const id of ids) {
    try {
      const g = staging.get(novel, id);
      if (g.status !== 'open') continue;
      out.push({ title: g.title, scenes: g.scenes, text: g.scenes.map((/** @type {any} */ s) => s.beats.map((/** @type {any} */ b) => b.text).join('').trim()).join('\n\n') });
    } catch { /* the author already discarded it: it no longer counts */ }
  }
  return out;
}

/**
 * Runs (or resumes) the overnight run of this novel until every chapter is drafted.
 * `signal` aborted with reason 'quit' (the app is closing, Windows restarts) leaves the run "running", so the next
 * start resumes it; any other abort stops it.
 * @param {any} novel
 * @param {{ draft: any, temperature?: () => Promise<number | null>, sleep?: (ms: number) => Promise<void>, now?: () => number,
 *   signal?: AbortSignal, onStage?: (m: string) => void, onChapter?: (d: { draftId: string, title: string }) => void,
 *   waitLimit?: (e: any) => Promise<string>, localDirector?: () => any, onLimit?: string,
 *   clips?: (o: { beforeEach: () => Promise<void> }) => Promise<string[]> }} deps
 */
async function run(novel, deps) {
  const r = load(novel);
  if (!r) throw appError('NIGHT_NONE', 'There is no overnight run to continue.');
  if (!needsResume(novel)) return r;
  const { signal } = deps;
  if (r.status === 'waiting') { r.status = 'running'; delete r.waitUntil; }
  const sleep = deps.sleep || (ms => new Promise(res => setTimeout(res, ms)));
  const now = deps.now || Date.now;
  const stage = (/** @type {string} */ m, level = 'stage') => { say(r, m, level); save(novel, r); deps.onStage?.(m); };
  const quitting = () => signal?.aborted && signal.reason === 'quit';
  const cancelled = () => Object.assign(new Error('Cancelled'), { cancelled: true });
  let lastCheck = -Infinity;

  // Thermal guard, before every beat (at most one nvidia-smi call per 30 s).
  async function cool() {
    if (!deps.temperature || now() - lastCheck < SLOT) return;
    lastCheck = now();
    let t = await deps.temperature();
    if (t == null || t < r.tempLimit) return;
    r.status = 'paused';
    stage(`GPU at ${t} °C: pausing until it cools to ${r.tempLimit - COOL} °C`, 'warn');
    while (t != null && t > r.tempLimit - COOL) {
      if (signal?.aborted) throw cancelled();
      await sleep(SLOT);
      lastCheck = now();
      t = await deps.temperature();
    }
    r.status = 'running';
    stage(`GPU cooled to ${t ?? '?'} °C, going on`);
  }

  // Claude's usage limit, at any call of the director: the call is made again after the wait, so no plan is lost.
  // Once the author (or the setting) picks the local director, it plans the rest of this run.
  /** @type {any} */
  let local = null;
  const direct = async (/** @type {any} */ req) => {
    for (;;) {
      if (r.localDirector && deps.localDirector) {
        local ||= deps.localDirector();
        await local.phase?.('director');
        return local.direct(req);
      }
      try { return await deps.draft.direct(req); }
      catch (e) {
        const err = /** @type {any} */ (e);
        if (err.code !== 'CLAUDE_LIMIT') throw e;
        let next = deps.localDirector && deps.onLimit === 'local' ? 'local' : '';
        if (!next) {
          const until = limit.nextTry(err.resetAt);
          r.status = 'waiting'; r.waitUntil = new Date(until).toISOString();
          say(r, 'Claude’s usage limit is reached: waiting', 'warn'); save(novel, r);
          next = await (deps.waitLimit ? deps.waitLimit(err) : limit.wait({ until, signal, now, sleep }));
          r.status = 'running'; delete r.waitUntil;
        }
        if (next === 'local') { r.localDirector = true; stage('Claude’s usage limit is reached: the local director plans the rest of this run', 'warn'); }
        else stage('Asking Claude again');
      }
    }
  };

  const cp = checkpoint(novel);
  const write = async (/** @type {any} */ req) => {
    await cool();
    const out = await deps.draft.write(req);
    if (r.failures) { r.failures = 0; save(novel, r); }
    return out;
  };

  try {
    while (r.done.length < r.chapters) {
      if (signal?.aborted) throw cancelled();
      const n = r.done.length + 1;
      const key = `${r.id}#${n}`;
      stage(`Chapter ${n} of ${r.chapters}`);
      try {
        await cool();
        const draft = await director.draftChapter(novel, { note: r.note, pending: pending(novel, r) },
          { ...deps.draft, direct, write, signal, checkpoint: cp, onStage: (/** @type {string} */ m) => { deps.onStage?.(`Chapter ${n} of ${r.chapters}: ${m}`); deps.draft.onStage?.(m); } });
        // staged once, even if the app dies between staging and saving the run
        const existing = staging.list(novel).find((/** @type {any} */ d) => d.night === key);
        const draftId = existing ? existing.id : staging.stage(novel, { ...draft, night: key });
        r.done.push({ draftId, title: draft.title, words: draft.words });
        r.failures = 0;
        cp.clear();
        stage(`Chapter ${n} drafted: “${draft.title}”, ${draft.words} words, waiting for your review`);
        deps.onChapter?.({ draftId, title: draft.title });
      } catch (e) {
        const err = /** @type {any} */ (e);
        if (err.fatal || err.cancelled || quitting() || signal?.aborted) throw e;
        if (err.code === 'MINOR_GATE') { cp.clear(); stage(`Chapter ${n} was blocked by the age check and is started again from a new plan.`, 'warn'); }
        r.failures = (r.failures || 0) + 1;
        stage(`Chapter ${n}: ${err.message} (${r.failures} of ${MAX_FAILS})`, 'error');
        if (r.failures >= MAX_FAILS) {
          r.status = 'failed';
          save(novel, r);
          throw appError('NIGHT_FAILED', `The overnight run stopped after failing ${MAX_FAILS} times in a row. Last error: ${err.message}`);
        }
        await sleep(RETRY_WAIT);
      }
    }
    // then the queued clips (ADR 022), each behind the same temperature guard; a clip problem never fails the night
    if (r.clips && deps.clips && r.clipsDone == null) {
      stage('Making the queued clips');
      try {
        const made = await deps.clips({ beforeEach: async () => { lastCheck = -Infinity; await cool(); } });
        r.clipsDone = made.length;
        stage(`${made.length} clip(s) made`);
      } catch (e) {
        const err = /** @type {any} */ (e);
        if (err.fatal || err.cancelled || quitting() || signal?.aborted) throw e;
        r.clipsDone = 0;
        stage(`The clips were not made: ${err.message}`, 'warn');
      }
    }
    r.status = 'done';
    stage(`Done: ${r.done.length} chapter(s) are waiting for your review${r.clipsDone ? `, ${r.clipsDone} clip(s) in Art/Clips` : ''}`);
    return r;
  } catch (e) {
    const err = /** @type {any} */ (e);
    if (err.fatal || quitting()) throw e;   // the app is going away: stay "running", resume on the next start
    if (err.cancelled || signal?.aborted) { r.status = 'stopped'; say(r, 'Stopped'); save(novel, r); throw err.cancelled ? e : cancelled(); }
    throw e;
  }
}

module.exports = { earlier, start, run, load, stop, needsResume, checkpoint, RUN, CHAPTER };
