// M6: voice bake-off (HANDOFF 2.2b, Part 4 P2 #14): same card and seed, 2–4 models, 2 samples each, blind A/B pairs,
// local Elo, and the winner's preset saved.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const bo = require('../electron/core/bakeoff.cjs');
const RES = path.resolve('resources');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-bake-'));

const fakeGen = async (/** @type {any} */ o) => `Sample with seed ${o.options.seed} (${o.model.length} letters). The rain came in under the shutter.`;

test('a run writes 2 samples per model with the same card and seeds, and pairs only different models, blind', async () => {
  const dir = tmp();
  const ensured = [];
  const run = await bo.run(dir, { cardId: 'lamp-quiet', models: ['a:12b', 'b:12b', 'c:12b'], samples: 2 }, { generate: fakeGen, ensure: async m => { ensured.push(m); }, resources: RES });
  assert.equal(run.entries.length, 6);
  assert.deepEqual(ensured, ['a:12b', 'b:12b', 'c:12b']);              // one load per model, not per sample
  const seeds = run.entries.filter(e => e.model === 'a:12b').map(e => e.seed);
  assert.deepEqual(run.entries.filter(e => e.model === 'b:12b').map(e => e.seed), seeds);   // same seeds for every model
  assert.equal(run.pairs.length, 3 * 2);                                 // 3 model pairs × 2 samples
  for (const p of run.pairs) assert.notEqual(run.entries.find(e => e.id === p.a).model, run.entries.find(e => e.id === p.b).model);
  const view = bo.blind(run);
  assert.equal(JSON.stringify(view.pairs).includes('a:12b'), false);    // the author can't see who wrote what
  assert.ok(view.pairs[0].a.text && view.pairs[0].b.text);
  assert.ok(run.entries[0].metrics.slopScore >= 0);
  assert.deepEqual(bo.load(dir, run.id).id, run.id);
});

test('votes update the local Elo; the standings reveal models and metrics once every pair is decided', async () => {
  const dir = tmp();
  const run = await bo.run(dir, { cardId: 'lamp-quiet', models: ['a', 'b'], samples: 2 }, { generate: fakeGen, ensure: async () => {}, resources: RES });
  let r = run;
  for (const [i, p] of r.pairs.entries()) {
    const aModel = r.entries.find(e => e.id === p.a).model;
    r = bo.vote(dir, r.id, i, aModel === 'a' ? 'a' : 'b');   // the author always prefers model a
  }
  assert.equal(r.done, true);
  const s = bo.standings(dir, r);
  assert.equal(s.rows[0].model, 'a');
  assert.equal(s.rows[0].wins, 2);
  assert.ok(s.rows[0].elo > 1000 && s.rows[1].elo < 1000);
  assert.ok('slopScore' in s.rows[0]);
  assert.equal(s.winner, 'a');
  assert.throws(() => bo.vote(dir, r.id, 99, 'a'), /pair/i);
  const elo = bo.elo(dir);
  assert.equal(elo.games, 2);
});

test('a tie moves nobody much; the winner preset comes from the catalog when the model is in it', () => {
  const e = bo.updateElo({ ratings: {}, games: 0 }, 'x', 'y', 0.5);
  assert.equal(e.ratings.x, 1000);
  const catalog = { models: [{ id: 'r', pullRef: 'hf.co/x/r:Q5_K_M', samplerPreset: { temperature: 0.9, min_p: 0.05, repeat_penalty: 1.03 } }] };
  assert.deepEqual(bo.winnerPatch('hf.co/x/r:Q5_K_M', catalog), { ollamaModel: 'hf.co/x/r:Q5_K_M', temperature: 0.9, minP: 0.05, repeatPenalty: 1.03 });
  assert.deepEqual(bo.winnerPatch('other:7b', catalog), { ollamaModel: 'other:7b' });
});

test('2 to 4 models, and a custom card works too', async () => {
  const dir = tmp();
  await assert.rejects(bo.run(dir, { cardId: 'lamp-quiet', models: ['a'] }, { generate: fakeGen, ensure: async () => {}, resources: RES }), /2.*4/);
  await assert.rejects(bo.run(dir, { cardId: 'lamp-quiet', models: ['a', 'b', 'c', 'd', 'e'] }, { generate: fakeGen, ensure: async () => {}, resources: RES }), /2.*4/);
  const r = await bo.run(dir, { card: 'Ilse finds the lamp unlit.', models: ['a', 'b'], samples: 1 }, { generate: fakeGen, ensure: async () => {}, resources: RES });
  assert.equal(r.card.card, 'Ilse finds the lamp unlit.');
  assert.equal(r.pairs.length, 1);
});
