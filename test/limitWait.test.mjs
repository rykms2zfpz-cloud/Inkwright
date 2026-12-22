// Step 1.3 (ADR 065): Claude's usage limit is recognised, and long work waits for it instead of failing.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');

const limit = require('../electron/ai/claudeLimit.cjs');
const claude = require('../electron/ai/providers/claude.cjs');
const llm = require('../electron/ai/llm.cjs');
const { Job } = require('../electron/core/jobs.cjs');
const overnight = require('../electron/core/overnight.cjs');
const staging = require('../electron/core/staging.cjs');
const { localDirectorSettings, directorOf } = require('../electron/core/director.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const at = (...a) => new Date(...a).getTime();
const NOW = at(2026, 11, 22, 14, 0);   // a Tuesday, 2 pm

test('the messages Claude Code shows at a plan limit are recognised', () => {
  for (const m of ["You've hit your session limit · resets 3:45pm", "You've hit your weekly limit · resets Mon 12:00am", 'You’ve hit your Opus limit · resets 3:45pm',
    "You've hit your org's monthly spend limit", "You've hit your individual usage limit", 'spend limit reached · resets Dec 1', 'Claude AI usage limit reached|1766412000', 'Credit balance is too low'])
    assert.equal(limit.isLimit(m), true, m);
});

test('busy servers, warnings and other errors are not a plan limit', () => {
  for (const m of ['API Error: Server is temporarily limiting requests (not your usage limit)', 'API Error: Repeated 529 Overloaded errors. The API is at capacity',
    'API Error: Request rejected (429) · this may be a temporary capacity issue.', "You've used 85% of your session limit · resets 3:45pm",
    'API Error: Usage credits required for 1M context · run /usage-credits', 'Not logged in', ''])
    assert.equal(limit.isLimit(m), false, m);
});

test('the reset time is read as the next time that clock time comes', () => {
  assert.equal(limit.resetAt('limit · resets 3:45pm', NOW), at(2026, 11, 22, 15, 45));
  assert.equal(limit.resetAt('limit · resets 3pm (Europe/Berlin)', NOW), at(2026, 11, 22, 15, 0));
  assert.equal(limit.resetAt('limit · resets 1:30am', NOW), at(2026, 11, 23, 1, 30));
  assert.equal(limit.resetAt('limit · resets 12:00am', NOW), at(2026, 11, 23, 0, 0));
  assert.equal(limit.resetAt('limit · resets Mon 12:00am', NOW), at(2026, 11, 28, 0, 0));
  assert.equal(limit.resetAt('limit · resets Tue 1:00pm', NOW), at(2026, 11, 29, 13, 0));
  assert.equal(limit.resetAt('spend limit reached · resets Jan 1', NOW), Date.UTC(2027, 0, 1));
  assert.equal(limit.resetAt(`usage limit reached|${NOW / 1000 + 600}`, NOW), NOW + 600000);
  assert.equal(limit.resetAt("You've hit your org's monthly spend limit", NOW), null);
  // said a minute late: it has just reset, not "tomorrow"
  assert.equal(limit.resetAt('limit · resets 1:59pm', NOW), at(2026, 11, 22, 13, 59));
});

test('the next try is a minute after the reset, or in half an hour when the time is unknown', () => {
  assert.equal(limit.nextTry(NOW + 3600000, NOW), NOW + 3660000);
  assert.equal(limit.nextTry(null, NOW), NOW + 1800000);
  assert.equal(limit.nextTry(NOW - 60000, NOW), NOW + 60000);
});

/** Runs claude.once against a fake process that prints one JSON result. */
async function onceWith(result) {
  const saved = { ...claude.deps };
  Object.assign(claude.deps, { find: () => 'claude', spawn: () => {
    const p = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), stdin: Object.assign(new EventEmitter(), { end: () => setImmediate(() => { p.stdout.emit('data', JSON.stringify(result)); p.emit('close', 1); }) }) });
    return p;
  } });
  try { return await claude.once({ guard: { purpose: 'plan.turn' }, prompt: 'hi' }); } finally { Object.assign(claude.deps, saved); }
}

test('a call at the limit fails with a code and the reset time; a busy server does not', async () => {
  const e = await onceWith({ type: 'result', subtype: 'success', is_error: true, result: "You've hit your session limit · resets 3:45pm" }).catch(x => x);
  assert.equal(e.code, 'CLAUDE_LIMIT');
  assert.ok(e.resetAt > Date.now() - 700000);
  assert.match(e.message, /usage limit is reached/);
  const busy = await onceWith({ type: 'result', is_error: true, result: 'API Error: Server is temporarily limiting requests (not your usage limit)' }).catch(x => x);
  assert.equal(busy.code, undefined);
  assert.match(busy.message, /temporarily limiting/);
});

const hit = (resetAt = null) => Object.assign(new Error('Your Claude plan’s usage limit is reached.'), { code: 'CLAUDE_LIMIT', resetAt });

test('llm.complete waits and asks again only when the caller can wait', async () => {
  const real = claude.once;
  let n = 0;
  claude.once = async () => { if (++n < 3) throw hit(); return { value: 'ok' }; };
  try {
    const o = { guard: { purpose: 'write.next' }, prompt: 'x', via: 'claude' };
    await assert.rejects(llm.complete(o), { code: 'CLAUDE_LIMIT' });
    n = 0;
    let waits = 0;
    assert.equal((await llm.complete({ ...o, onLimit: async () => { waits++; } })).value, 'ok');
    assert.equal(waits, 2);
  } finally { claude.once = real; }
});

test('a waiting job says until when, can be told to use the local model, and can be stopped', async () => {
  const job = new Job('overnight', () => {});
  job.stage = 'Planning the scenes';
  const w = job.waitLimit(hit(Date.now() + 3600000), { local: true });
  assert.ok(job.snapshot().waiting.until > Date.now() + 3600000);
  assert.equal(job.snapshot().waiting.local, true);
  job.useLocal();
  assert.equal(await w, 'local');
  assert.equal(job.snapshot().waiting, null);
  assert.equal(job.stage, 'Planning the scenes');
  const stopped = job.waitLimit(hit());
  job.useLocal();                                   // not offered here: nothing happens
  assert.notEqual(job.snapshot().waiting, null);
  job.cancel();
  await assert.rejects(stopped, { cancelled: true });
});

test('the wait follows the clock, so a PC that slept goes on at once', async () => {
  let t = NOW, sleeps = 0;
  const r = await limit.wait({ until: NOW + 5 * 3600000, now: () => t, sleep: async () => { sleeps++; t += sleeps === 2 ? 6 * 3600000 : 30000; } });
  assert.equal(r, 'again');
  assert.equal(sleeps, 2);
});

test('the local director for a waiting run is a model on this PC, also when only KoboldCpp is set up', () => {
  assert.equal(directorOf(localDirectorSettings({ backend: 'claude', director: 'claude', ollamaModel: 'w:12b' })).model, 'w:12b');
  assert.equal(directorOf(localDirectorSettings({ backend: 'claude', director: 'auto', writerBackend: 'koboldcpp', ollamaModel: '' })).kobold, true);
});

// ---------- the overnight run ----------

const words = n => Array.from({ length: n }, (_, i) => `word${i % 89}`).join(' ');
const scene = (...goals) => ({ summary: `Scene ${goals}.`, cast: ['Mara Venn'], mature: 'none', words: 1000, beats: goals.map(goal => ({ goal, words: 500 })) });
const plan = n => ({ title: `Night ${n}`, scenes: [scene('a', 'b'), scene('c', 'd')] });
function night(o = {}) {
  const novel = o.novel || createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-limit-')));
  if (!o.novel) { novel.store('setup.json', { title: 'T', lists: { characters: [{ name: 'Mara Venn', fields: { age: '30' } }] } }); overnight.start(novel, { chapters: 2 }); }
  const calls = { direct: 0, local: 0, write: 0, waits: [], phases: [] };
  const answer = (q, n) => (q.guard.purpose === 'canon-check' ? { conflicts: [] } : plan(n));
  return { novel, calls, deps: {
    draft: { direct: async q => { calls.direct++; if (o.limited?.(calls.direct)) throw hit(Date.now() + 3600000); return answer(q, calls.direct); }, write: async () => { calls.write++; return words(500); }, helper: async () => ({ minorRisk: 'none' }), model: 'mistral-nemo:12b' },
    localDirector: () => ({ phase: async role => { calls.phases.push(role); }, direct: async q => { calls.local++; return answer(q, 10 + calls.local); } }),
    waitLimit: async e => { calls.waits.push({ e, status: overnight.load(novel).status }); return o.wait ? o.wait(calls.waits.length) : 'again'; },
    sleep: async () => {}, ...o.deps } };
}

test('Claude hits the limit in the middle of a night: the run waits, counts no failure and finishes', async () => {
  // five refusals in a row, more than the three failures that end a run; the second one hits the canon check
  const { novel, calls, deps } = night({ limited: n => n === 2 || (n >= 4 && n <= 7) });
  const r = await overnight.run(novel, deps);
  assert.equal(r.status, 'done');
  assert.equal(r.failures, 0);
  assert.equal(calls.waits.length, 5);
  assert.equal(calls.waits[0].status, 'waiting');
  assert.equal(calls.write, 8);
  assert.equal(staging.list(novel).length, 2);
  assert.equal(r.waitUntil, undefined);
});

test('the app closes while the run waits: the next start carries on and no finished chapter is lost', async () => {
  const c = new AbortController();
  const first = night({ limited: n => n >= 3, wait: () => { c.abort('quit'); throw Object.assign(new Error('Cancelled'), { cancelled: true }); }, deps: { signal: c.signal } });
  await assert.rejects(overnight.run(first.novel, first.deps));
  assert.equal(overnight.load(first.novel).status, 'waiting');
  assert.equal(overnight.needsResume(first.novel), true);
  assert.throws(() => overnight.start(first.novel, {}), { code: 'NIGHT_BUSY' });
  const second = night({ novel: first.novel });
  const r = await overnight.run(first.novel, second.deps);
  assert.equal(r.status, 'done');
  assert.equal(second.calls.write, 4);            // only chapter 2
  assert.equal(staging.list(first.novel).length, 2);
});

test('Stop while waiting stops the run', async () => {
  const c = new AbortController();
  const { novel, deps } = night({ limited: () => true, wait: () => { c.abort(); throw Object.assign(new Error('Cancelled'), { cancelled: true }); }, deps: { signal: c.signal } });
  await assert.rejects(overnight.run(novel, deps), { cancelled: true });
  assert.equal(overnight.load(novel).status, 'stopped');
});

test('“Continue with the local director” plans the rest of the run on this PC', async () => {
  const { novel, calls, deps } = night({ limited: () => true, wait: () => 'local' });
  const r = await overnight.run(novel, deps);
  assert.equal(r.status, 'done');
  assert.equal(calls.direct, 1);
  assert.equal(calls.waits.length, 1);
  assert.equal(calls.local, 4);
  assert.ok(calls.phases.every(p => p === 'director') && calls.phases.length);
});

test('with the setting on “local”, the run changes over without waiting', async () => {
  const { novel, calls, deps } = night({ limited: () => true, deps: { onLimit: 'local' } });
  assert.equal((await overnight.run(novel, deps)).status, 'done');
  assert.equal(calls.waits.length, 0);
  assert.equal(calls.local, 4);
});
