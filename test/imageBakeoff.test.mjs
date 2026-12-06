// Image bake-off (HANDOFF Part 5.3; ADR 027): the same picture description and seeds on 2–4 installed image models,
// judged as blind A/B pairs, with a local Elo and the time per picture; the winner goes first for that art style.
import { test, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { fakeComfy } from './fakes/comfy.mjs';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ib = require('../electron/comfy/imageBakeoff.cjs');
const art = require('../electron/comfy/art.cjs');
const { createQueue } = require('../electron/comfy/gpuQueue.cjs');

let fake;
afterEach(async () => { await fake?.close(); fake = null; });

const INSTALLED = { checkpoints: ['juggernautXL_ragnarok.safetensors', 'novaAnimeXL_ilV190.safetensors'], diffusion_models: ['z_image_turbo-Q8_0.gguf', 'flux1-dev-fp8.safetensors'],
  vae: ['flux_ae.safetensors'], text_encoders: ['qwen3_4b_fp8_scaled.safetensors'], loras: [], upscale_models: [], nodes: ['UnetLoaderGGUF', 'KSampler'] };
const profile = () => fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-ibake-'));

async function runOne(dir, o = {}) {
  fake = await fakeComfy();
  const order = [];
  const queue = createQueue({ unloadOllama: async () => { order.push('unload'); return []; }, comfyBase: () => fake.base });
  const r = await ib.run(dir, { style: 'painterly', models: ['z-image-turbo-gguf', 'juggernaut-xl'], subjectId: 'lighthouse', samples: 2, ...o },
    { base: fake.base, queue, models: INSTALLED, seed: () => 777, monetizing: true });
  return { r, order };
}

test('the choices: installed models that can paint the style; non-commercial hidden when you sell', () => {
  assert.deepEqual(ib.choices(INSTALLED, { style: 'painterly', monetizing: true }).map(m => m.id), ['z-image-turbo-gguf', 'juggernaut-xl']);
  assert.ok(ib.choices(INSTALLED, { style: 'painterly', monetizing: false }).every(m => m.id !== 'flux1-dev'));   // no template: can't run here
  assert.deepEqual(ib.choices(INSTALLED, { style: 'anime', monetizing: true }).map(m => m.id), ['nova-anime-xl']);
  assert.ok(ib.SUBJECTS.length >= 4);
  for (const s of ib.SUBJECTS) assert.equal(art.refusal(s.text), '', s.id);
});

test('a run paints every model with the same seeds through the GPU queue, saves in the profile, and makes blind pairs', async () => {
  const dir = profile();
  const { r, order } = await runOne(dir);
  assert.equal(r.entries.length, 4);
  assert.deepEqual(r.entries.map(e => [e.model, e.seed]), [['z-image-turbo-gguf', 777], ['z-image-turbo-gguf', 778], ['juggernaut-xl', 777], ['juggernaut-xl', 778]]);
  assert.equal(fake.calls.prompts.length, 4);
  assert.ok(order.includes('unload'));
  for (const e of r.entries) {
    assert.ok(fs.existsSync(ib.imagePath(dir, r.id, e.id)));
    assert.ok(e.ms >= 0);
  }
  // each model's prompt is in its own style (natural sentences for both of these) and asks for no text
  const pos = fake.calls.prompts.map(p => Object.values(p.prompt).find(n => n.class_type === 'CLIPTextEncode' || n.class_type === 'TextEncodeZImage' || /Text/.test(n.class_type))?.inputs?.text).filter(Boolean);
  assert.ok(pos.every(t => /lighthouse/i.test(t)));
  // pairs only across models for the same sample; the blind view has no model names
  assert.equal(r.pairs.length, 2);
  for (const p of r.pairs) {
    const a = r.entries.find(e => e.id === p.a), b = r.entries.find(e => e.id === p.b);
    assert.notEqual(a.model, b.model);
    assert.equal(a.sample, b.sample);
  }
  const blind = JSON.stringify(ib.blind(r));
  assert.ok(!/z-image|juggernaut|Z-Image|Juggernaut/.test(blind));
  // nothing went into a novel: the pictures are test pictures of this PC's models
  assert.deepEqual(fs.readdirSync(dir), ['image-bakeoff']);
});

test('votes update the image Elo once per pair; standings show wins, Elo, seconds per picture and the license', async () => {
  const dir = profile();
  const { r } = await runOne(dir);
  const z = new Set(r.entries.filter(e => e.model === 'z-image-turbo-gguf').map(e => e.id));
  let cur = r;
  for (let i = 0; i < r.pairs.length; i++) cur = ib.vote(dir, r.id, i, z.has(r.pairs[i].a) ? 'a' : 'b');
  ib.vote(dir, r.id, 0, 'b');   // a second vote on a decided pair does nothing
  assert.equal(cur.done, true);
  const s = ib.standings(dir, ib.load(dir, r.id));
  assert.equal(s.winner, 'z-image-turbo-gguf');
  assert.deepEqual(s.rows.map(x => [x.model, x.wins]), [['z-image-turbo-gguf', 2], ['juggernaut-xl', 0]]);
  assert.ok(s.rows[0].elo > 1000 && s.rows[1].elo < 1000);
  assert.equal(s.rows[0].license, 'Apache-2.0');
  assert.equal(typeof s.rows[0].seconds, 'number');
  assert.equal(ib.elo(dir).games, 2);
  assert.deepEqual(ib.latest(dir).id, r.id);
  assert.throws(() => ib.vote(dir, r.id, 9, 'a'), /pair/);
  assert.throws(() => ib.load(dir, '../x'), /bake-off/);
});

test('the winner goes first for its style when Inkwright picks a model', () => {
  assert.equal(art.pickModel(INSTALLED, { style: 'painterly' }).id, 'z-image-turbo-gguf');
  assert.equal(art.pickModel(INSTALLED, { style: 'painterly', prefer: 'juggernaut-xl' }).id, 'juggernaut-xl');
  assert.equal(art.pickModel(INSTALLED, { style: 'painterly', prefer: 'not-installed' }).id, 'z-image-turbo-gguf');
  assert.equal(art.pickModel(INSTALLED, { style: 'anime', prefer: 'juggernaut-xl' }).id, 'nova-anime-xl');   // not an anime model
});

test('bad input is refused before anything is painted', async () => {
  const dir = profile();
  await assert.rejects(runOne(dir, { models: ['z-image-turbo-gguf'] }), /2 to 4/);
  await fake.close(); fake = null;
  await assert.rejects(runOne(dir, { models: ['z-image-turbo-gguf', 'flux1-dev'] }), /FLUX.1 \[dev\]|can’t paint/);
  await fake.close(); fake = null;
  await assert.rejects(runOne(dir, { subjectId: undefined, subject: 'a nude woman on a beach' }), /safe-for-work/);
  assert.equal(fake.calls.prompts.length, 0);
});
