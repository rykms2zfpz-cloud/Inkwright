// M10 (HANDOFF Part 4 item 15, acceptance scenario 14): the overnight run drafts N chapters in a row, each staged
// for review in the morning, survives a crash or restart (resumes at the last finished beat), pauses while the GPU is
// too hot, and stops after 3 failures in a row. Everything runs offline with stubs.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const overnight = require('../electron/core/overnight.cjs');
const staging = require('../electron/core/staging.cjs');
const hardware = require('../electron/core/hardware.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const words = (n, tag) => `${tag} ` + Array.from({ length: n }, (_, i) => `word${i % 89}`).join(' ');
function novelFixture() {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-night-')));
  novel.store('setup.json', { title: 'T', lists: { characters: [{ name: 'Mara Venn', fields: { age: '30' } }] } });
  return novel;
}
const plan = n => ({ title: `Night ${n}`, scenes: [
  { summary: `Scene A of night ${n}.`, cast: ['Mara Venn'], mature: 'none', words: 1000, beats: [{ goal: 'a', words: 500 }, { goal: 'b', words: 500 }] },
  { summary: `Scene B of night ${n}.`, cast: ['Mara Venn'], mature: 'none', words: 1000, beats: [{ goal: 'c', words: 500 }, { goal: 'd', words: 500 }] },
] });
function deps(o = {}) {
  const calls = { direct: [], write: [], temps: 0, sleeps: [] };
  return {
    calls,
    deps: {
      draft: {
        direct: async input => { if (input.guard?.purpose === 'canon-check') { (calls.checks ||= []).push(input); return o.check ? o.check(input) : { conflicts: [] }; } calls.direct.push(input); return plan(calls.direct.length); },
        write: async req => { calls.write.push(req); if (o.write) return o.write(req, calls.write.length); return words(500, `W${calls.write.length}`); },
        helper: async () => ({ minorRisk: 'none' }),
        model: 'mistral-nemo:12b',
      },
      temperature: async () => { calls.temps++; return o.temps ? o.temps(calls.temps) : 60; },
      sleep: async ms => { calls.sleeps.push(ms); },
      now: () => Date.now() + calls.temps * 31000,   // every check counts as a new 30-second slot
      ...o.deps,
    },
  };
}

test('an overnight run drafts the chapters one after another and stages each for review; nothing lands in the book', async () => {
  const novel = novelFixture();
  const before = novel.allMarkdown().sort();
  overnight.start(novel, { chapters: 3, note: 'keep it tense' });
  const { calls, deps: d } = deps();
  const r = await overnight.run(novel, d);
  assert.equal(r.status, 'done');
  assert.equal(r.done.length, 3);
  assert.equal(calls.direct.length, 3);
  assert.equal(calls.write.length, 12);
  assert.deepEqual(staging.list(novel).map(x => x.title).sort(), ['Night 1', 'Night 2', 'Night 3']);
  assert.match(calls.direct[1].prompt, /Plan chapter 2/);              // the night's first draft counts as chapter 1
  assert.match(calls.direct[1].prompt, /Night 1 \(drafted tonight/);
  assert.match(calls.direct[0].prompt, /keep it tense/);
  assert.deepEqual(novel.allMarkdown().sort(), before);
});

test('a forced restart mid-chapter resumes at the last finished beat: no beat is written twice, no chapter is lost', async () => {
  const novel = novelFixture();
  overnight.start(novel, { chapters: 2 });
  // the "app" dies during chapter 2, beat 3 (the 7th beat of the night)
  const first = deps({ write: (_r, n) => { if (n === 7) throw Object.assign(new Error('killed'), { fatal: true }); return words(500, `W${n}`); } });
  await assert.rejects(overnight.run(novel, first.deps), /killed/);
  const mid = overnight.load(novel);
  assert.equal(mid.status, 'running');           // still marked running: the next start resumes it
  assert.equal(mid.done.length, 1);
  assert.ok(overnight.needsResume(novel));
  const second = deps({ write: (_r, n) => words(500, `R${n}`) });
  const r = await overnight.run(novel, second.deps);
  assert.equal(r.status, 'done');
  assert.equal(second.calls.direct.length, 0);   // chapter 2's plan came from the checkpoint
  assert.equal(second.calls.write.length, 2);    // beats 3 and 4 of chapter 2 only
  const ch2 = staging.list(novel).find(x => x.title === 'Night 2');
  const beats = staging.get(novel, ch2.id).scenes.flatMap(s => s.beats).map(b => b.text.split(' ')[0]);
  assert.deepEqual(beats, ['W5', 'W6', 'R1', 'R2']);
  assert.equal(overnight.needsResume(novel), false);
});

test('above the temperature limit the run pauses, checking every 30 s, and goes on when the card is 5 °C cooler', async () => {
  const novel = novelFixture();
  overnight.start(novel, { chapters: 1, tempLimit: 83 });
  const temps = [60, 85, 84, 79, 70];
  const { calls, deps: d } = deps({ temps: n => temps[Math.min(n - 1, temps.length - 1)] });
  const stages = [];
  const r = await overnight.run(novel, { ...d, onStage: m => stages.push(m) });
  assert.equal(r.status, 'done');
  assert.ok(calls.sleeps.length >= 2 && calls.sleeps.every(ms => ms === 30000), JSON.stringify(calls.sleeps));
  assert.ok(stages.some(m => /85 °C/.test(m) && /pausing/i.test(m)), stages.join('\n'));
  assert.ok(r.events.some(e => /cooled/i.test(e.msg)));
});

test('3 failures in a row stop the run with a plain message; a failure that is followed by success resets the count', async () => {
  const novel = novelFixture();
  overnight.start(novel, { chapters: 1 });
  const { deps: d } = deps({ write: () => { throw new Error('Ollama is not answering'); } });
  await assert.rejects(overnight.run(novel, d), /3 times in a row.*Ollama is not answering/s);
  assert.equal(overnight.load(novel).status, 'failed');
  assert.equal(overnight.needsResume(novel), false);

  const n2 = novelFixture();
  overnight.start(n2, { chapters: 1 });
  const flaky = deps({ write: (_r, n) => { if (n === 2 || n === 3) throw new Error('timeout'); return words(500, `W${n}`); } });
  const r = await overnight.run(n2, flaky.deps);
  assert.equal(r.status, 'done');
});

test('a minor-gate block drops that chapter\'s checkpoint, so nothing of the blocked draft is reused', async () => {
  const novel = novelFixture();
  overnight.start(novel, { chapters: 1 });
  let n = 0;
  const { deps: d } = deps({ write: (_r, k) => { n = k; if (k === 3) throw Object.assign(new Error('blocked'), { code: 'MINOR_GATE' }); return words(500, `W${k}`); } });
  await overnight.run(novel, d).catch(() => {});
  assert.ok(n >= 3);
  assert.equal(overnight.checkpoint(novel).load(), null);
});

test('stopping keeps what is finished and marks the run stopped (no resume after a restart)', async () => {
  const novel = novelFixture();
  overnight.start(novel, { chapters: 3 });
  const ac = new AbortController();
  const { deps: d } = deps({ write: (_r, k) => { if (k === 5) ac.abort(); return words(500, `W${k}`); } });
  await assert.rejects(overnight.run(novel, { ...d, signal: ac.signal }), e => e.cancelled === true);
  const s = overnight.load(novel);
  assert.equal(s.status, 'stopped');
  assert.equal(s.done.length, 1);
  assert.equal(overnight.needsResume(novel), false);
});

test('with "then make the queued clips", the clips come after the last chapter, each behind the temperature guard; a clip problem does not fail the night', async () => {
  const novel = novelFixture();
  overnight.start(novel, { chapters: 1, clips: true });
  const order = [];
  const temps = [60, 60, 90, 70];
  const { deps: d } = deps({ temps: n => temps[Math.min(n - 1, temps.length - 1)], write: (_r, k) => { order.push(`beat${k}`); return words(500, `W${k}`); } });
  const r = await overnight.run(novel, { ...d, clips: async ({ beforeEach }) => { for (const c of ['c1', 'c2']) { await beforeEach(); order.push(c); } return ['Art/Clips/a.mp4', 'Art/Clips/b.mp4'] ; } });
  assert.equal(r.status, 'done');
  assert.deepEqual(order.slice(-2), ['c1', 'c2']);
  assert.ok(order.indexOf('c1') > order.indexOf('beat4'));
  assert.equal(r.clipsDone, 2);
  assert.ok(r.events.some(e => /2 clip/.test(e.msg)));

  const n2 = novelFixture();
  overnight.start(n2, { chapters: 1, clips: true });
  const bad = deps();
  const r2 = await overnight.run(n2, { ...bad.deps, clips: async () => { throw new Error('ComfyUI was not found'); } });
  assert.equal(r2.status, 'done');
  assert.ok(r2.events.some(e => e.level === 'warn' && /clips.*ComfyUI was not found/i.test(e.msg)));

  const n3 = novelFixture();   // without the option the clips are left alone
  overnight.start(n3, { chapters: 1 });
  let called = false;
  await overnight.run(n3, { ...deps().deps, clips: async () => { called = true; return []; } });
  assert.equal(called, false);
});

test('the GPU temperature is read from nvidia-smi output; no NVIDIA card means no reading', () => {
  assert.equal(hardware.parseTemperature('67\n'), 67);
  assert.equal(hardware.parseTemperature('71\n58\n'), 71);   // the hottest card counts
  assert.equal(hardware.parseTemperature('37.28\r\n'), 37.28); // newer drivers print decimals
  assert.equal(hardware.parseTemperature(''), null);
  assert.equal(hardware.parseTemperature('[N/A]'), null);
});

test('a draft of the night that was already put into the book no longer counts as waiting: no chapter is counted twice', async () => {
  const novel = novelFixture();
  overnight.start(novel, { chapters: 3 });
  let n = 0;
  const { calls, deps: d } = deps({ write: (_req, i) => { if (i === 5) { n++; throw Object.assign(new Error('app closing'), { fatal: true }); } return words(500, `W${i}`); } });
  await assert.rejects(overnight.run(novel, d));
  assert.equal(n, 1);
  // the author lands chapter 1 of the night before resuming
  const first = staging.list(novel)[0];
  staging.decideAll(novel, first.id, 'accepted');
  staging.land(novel, first.id);
  const again = deps();
  await overnight.run(novel, again.deps);
  assert.match(again.calls.direct.at(-1).prompt, /Plan chapter 3/);
  assert.doesNotMatch(again.calls.direct.at(-1).prompt, /Night 1 \(drafted tonight/);
  assert.equal(calls.direct.length, 2);
});
