// ADR 068: blind comparisons of settings. Same scene and seed on both sides, random sides, nothing given away before the
// end, ties allowed, and honest words about how sure a score is.
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const c = require('../electron/core/compare.cjs');
const bo = require('../electron/core/bakeoff.cjs');
const { make } = require('../electron/ai/compareDeps.cjs');
const { pick } = require('../electron/library/pick.cjs');
const RES = path.resolve('resources');
const dirs = [];
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-compare-')); dirs.push(d); return d; };
const sample = async (side, item, seed) => `${side === 'fresh' || side === 'with' || side === 'rare' ? 'One' : 'Two'} ${item.id} ${seed}`;
const go = (dir, topic = 'words', pairs = 20, s = sample) => c.run(dir, { topic, pairs }, { sample: s, resources: RES, by: 'test-model' });
/** Votes so that `side` wins `wins` times, then the other side; `ties` first. */
function judge(dir, r, side, wins, ties = 0) {
  const of = new Map(r.entries.map(e => [e.id, e.model]));
  r.pairs.forEach((p, i) => { const isA = of.get(p.a) === side, want = i - ties < wins; c.vote(dir, r.id, i, i < ties ? 'tie' : isA === want ? 'a' : 'b'); });
}

test('20 different scenes, the same scene and seed for both sides, sides at random', async () => {
  const seen = [];
  const dir = tmp();
  const r = await go(dir, 'words', 20, async (side, item, seed) => { seen.push([side, item.id, seed]); return sample(side, item, seed); });
  assert.equal(r.pairs.length, 20);
  assert.equal(new Set(seen.map(x => x[1])).size, 20);
  for (let i = 0; i < seen.length; i += 2) assert.deepEqual([seen[i][0], ...seen[i].slice(1)], ['fresh', ...seen[i + 1].slice(1)]);
  let onA = 0;
  for (let k = 0; k < 5; k++) { const x = await go(tmp()); onA += x.pairs.filter(p => x.entries.find(e => e.id === p.a).model === 'fresh').length; }
  assert.ok(onA > 20 && onA < 80, `fresh stood left in ${onA} of 100`);   // chance of failing by accident: under 1 in a billion
  assert.equal(c.material(RES, 'notes').length, 20);
});

test('nothing tells which side is which before the end, and unfinished scores are not shown', async () => {
  const dir = tmp();
  const r = await go(dir);
  const view = c.current(dir);
  assert.equal(view.open.pairs.length, 20);
  const text = JSON.stringify(view.open);
  for (const hint of ['"fresh"', '"classic"', 'Adaptive', 'DRY', 'test-model', '"model"']) assert.ok(!text.includes(hint), hint);
  c.vote(dir, r.id, 0, 'a');
  assert.deepEqual(c.current(dir).results, []);
  judge(dir, r, 'fresh', 20);
  assert.equal(c.current(dir).open, null);
  assert.equal(c.current(dir).results[0].by, 'test-model');
});

test('counts are honest: ties count as ties, few answers prove nothing, runs add up', async () => {
  const dir = tmp();
  judge(dir, await go(dir, 'words', 8), 'fresh', 8);
  let [row] = c.results(dir);
  assert.deepEqual([row.sides.map(s => s.wins), row.verdict], [[8, 0], 'few']);
  judge(dir, await go(dir, 'words', 12), 'fresh', 6, 2);   // 2 ties, 6 fresh, 4 classic
  [row] = c.results(dir);
  assert.deepEqual([row.sides.map(s => s.wins), row.ties, row.verdict, row.ahead], [[14, 4], 2, 'clear', 'Fresh (Adaptive-P)']);
  assert.ok(Math.abs(c.chance(5, 5) - 1) < 1e-9);
  assert.ok(Math.abs(c.chance(15, 5) - 0.0414) < 0.001);
  assert.deepEqual([c.verdict(15, 5), c.verdict(14, 6), c.verdict(11, 9), c.verdict(9, 0)], ['clear', 'leaning', 'none', 'few']);
  assert.ok(!JSON.stringify(c.results(dir)).includes('cmp-'), 'counts only, no text');
});

test('equal texts and scenes without a text are left out and counted; the voice bake-off stays separate', async () => {
  const dir = tmp();
  let n = 0;
  const r = await go(dir, 'words', 6, async side => { const i = Math.floor(n++ / 2); return i === 0 ? 'same' : i === 1 && side === 'classic' ? '' : `${side} ${i}`; });
  assert.deepEqual([r.pairs.length, r.identical, r.skipped], [4, 1, 1]);
  assert.equal(bo.latest(dir), null);
  judge(dir, r, 'fresh', 4);
  assert.deepEqual(bo.elo(dir), { ratings: {}, games: 0 });
  await assert.rejects(go(tmp(), 'words', 3, async () => 'same'), /exactly the same/);
  await assert.rejects(go(tmp(), 'constructor'), /Unknown comparison/);
});

test('a stopped run keeps the finished pairs; an unread one can be thrown away, a finished one cannot', async () => {
  const dir = tmp();
  let n = 0;
  await assert.rejects(go(dir, 'words', 10, async (...a) => { if (++n > 6) throw Object.assign(new Error('Cancelled'), { cancelled: true }); return sample(...a); }), /Cancelled/);
  const { open } = c.current(dir);
  assert.equal(open.pairs.length, 3);
  c.drop(dir, open.id);
  assert.equal(c.current(dir).open, null);
  const r = await go(dir, 'words', 2);
  judge(dir, r, 'fresh', 2);
  assert.throws(() => c.drop(dir, r.id), /unfinished/);
});

test('text from the author’s books is not kept after the last vote', async () => {
  const dir = tmp();
  const r = await go(dir, 'rare', 40);
  assert.equal(r.pairs.length, 20, 'each scene once: the same scene finds the same passages');
  judge(dir, r, 'rare', 10);
  assert.ok(!fs.readFileSync(path.join(dir, 'bakeoff', `${r.id}.json`), 'utf8').includes('One lamp-quiet'));
  assert.deepEqual(c.results(dir)[0].sides.map(s => s.wins), [10, 10]);
});

test('word choice: only the sampler differs, and the wrong program is refused in plain words', async () => {
  const base = { settings: { writerBackend: 'koboldcpp', koboldTemplate: 'mistral' }, userData: tmp(), resources: RES };
  const calls = [];
  const realDeps = s => ({ template: 'mistral', phase: async () => {}, write: async req => { calls.push({ sampler: s.koboldSampler, prompt: req.prompt, seed: req.options.seed }); return 'text'; } });
  const kobold = v => ({ version: async () => v, model: async () => 'Rocinante', atLeast: require('../electron/ai/providers/koboldcpp.cjs').atLeast });
  const d = await make('words', { ...base, realDeps, kobold: kobold('1.110') });
  const item = c.material(RES, 'words')[0];
  await d.sample('fresh', item, 7); await d.sample('classic', item, 7);
  assert.deepEqual(calls.map(x => [x.sampler, x.seed]), [['auto', 7], ['classic', 7]]);
  assert.equal(calls[0].prompt, calls[1].prompt);
  assert.equal(d.by, 'Rocinante');
  await assert.rejects(make('words', { ...base, realDeps, kobold: kobold('1.90') }), /only knows Classic/);
  await assert.rejects(make('words', { ...base, realDeps, kobold: kobold(null) }), /does not answer/);
  await assert.rejects(make('words', { ...base, settings: {} }), /only exists with KoboldCpp/);
  await assert.rejects(make('notes', { ...base, brainstormDeps: () => ({ local: async () => ({}), localModel: 'x' }) }), /no scene notes yet/);
  await assert.rejects(make('rare', base), /Add some books/);
});

test('finding passages, on a real library file: both sides come from it, and rare words weigh more', async () => {
  const dir = tmp();
  const { open } = require('../electron/library/store.cjs');
  const st = open(dir);
  const para = s => Array.from({ length: 14 }, (_, i) => `${s} The boats came in slowly over the grey water while bell number ${i} rang.`).join('\n\n');
  const book = (c, text) => st.addBook({ sha256: c.repeat(64), title: `Book ${c}`, author: `Author ${c}`, words: 1000, chapters: 2, genre: '', lead: '' }, [{ chapter: 1, position: 'whole', words: 300, dialogue: 0, adult: false, prose: 0.9, text: para(text) }]);
  book('a', 'She trimmed the lamp in the tower.'); book('b', 'Night fell on the page of the ledger.'); book('c', 'Night fell on the tower.');
  const w = st.rarity(['ledger', 'tower', 'absent']);
  st.close();
  assert.ok(w.get('absent') > w.get('ledger') && w.get('ledger') > w.get('tower'));
  const d = await make('rare', { settings: {}, userData: dir, resources: RES });
  for (const side of ['rare', 'same']) assert.match(await d.sample(side, c.material(RES, 'rare')[0], 1), /boats came in/);
});

test('with `rare`, a passage with the rare word beats one with two common words; without it nothing changes', () => {
  const words = { 1: 'lighthouse', 2: 'evening window' };
  const store = { search: () => [1, 2].map(id => ({ id, sha256: `s${id}`, title: `B${id}`, author: `A${id}`, genre: '', lead: '', words: 300, prose: 1, weight: 1, rank: 1 })),
    text: id => Array.from({ length: 12 }, (_, i) => `They stood by the ${words[id]} harbour and counted ${i} boats that came in slowly over the grey water.`).join('\n\n'),
    rarity: ws => new Map(ws.map(w => [w, w === 'lighthouse' ? 6 : 0.4])) };
  const text = 'lighthouse evening window harbour';
  assert.equal(pick(store, { text, max: 1 })[0].id, 2);
  assert.equal(pick(store, { text, max: 1, rare: true })[0].id, 1);
});
