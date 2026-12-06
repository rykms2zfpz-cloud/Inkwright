// M8 part 2 (HANDOFF Part 5.2–5.4, 5.6, 5.7): workflow templates, picking an image model for the style, portrait
// prompts from the Story Bible with the image safety rules, and saving portraits with a sidecar into Art/.
import { test, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { fakeComfy, PNG } from './fakes/comfy.mjs';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const art = require('../electron/comfy/art.cjs');
const { createQueue } = require('../electron/comfy/gpuQueue.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

let fake;
afterEach(async () => { await fake?.close(); fake = null; });

function novelFixture() {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-art-')));
  novel.store('setup.json', { title: 'T', lists: { characters: [
    { name: 'Mara Venn', fields: { age: '30', look: 'tall, weathered face, dark hair tied back, oilskin coat' } },
    { name: 'Pip', fields: { age: '12', look: 'small, freckles' } },
    { name: 'The Keeper', fields: { age: 'ageless', look: 'grey robes' } },
  ] } });
  return novel;
}
const INSTALLED = { checkpoints: ['juggernautXL_ragnarok.safetensors', 'novaAnimeXL_ilV190.safetensors'], diffusion_models: ['z_image_turbo-Q8_0.gguf', 'flux1-dev-fp8.safetensors'],
  vae: ['flux_ae.safetensors', 'sdxl_vae_fp16_fix.safetensors'], text_encoders: ['qwen3_4b_fp8_scaled.safetensors'], loras: [], nodes: ['UnetLoaderGGUF', 'KSampler'] };

test('every bundled workflow uses only the nodes it declares, and filling keeps numbers as numbers', () => {
  const all = art.templates();
  assert.ok(all.length >= 2);
  for (const t of all) {
    for (const n of Object.values(t.workflow)) assert.ok(t.nodes.includes(n.class_type), `${t.id}: ${n.class_type} not declared`);
    const wf = art.fill(t.workflow, { model: 'm', positive: 'p', negative: 'n', width: 832, height: 1216, seed: 7, steps: 9, cfg: 1, textEncoder: 'te', vae: 'v' });
    assert.ok(!JSON.stringify(wf).includes('{{'), `${t.id}: unfilled placeholder`);
    const sampler = Object.values(wf).find(n => n.class_type === 'KSampler');
    assert.equal(sampler.inputs.seed, 7);
    assert.equal(typeof sampler.inputs.cfg, 'number');
  }
  assert.throws(() => art.fill({ 1: { inputs: { a: '{{missing}}' } } }, {}), /missing/);
});

test('the model for a style: what is installed, with its helpers; non-commercial hidden when monetizing', () => {
  assert.equal(art.pickModel(INSTALLED, { style: 'painterly', monetizing: true }).id, 'z-image-turbo-gguf');
  const noGguf = { ...INSTALLED, nodes: ['KSampler'] };
  assert.equal(art.pickModel(noGguf, { style: 'painterly', monetizing: true }).id, 'juggernaut-xl');
  assert.equal(art.pickModel(INSTALLED, { style: 'anime', monetizing: true }).id, 'nova-anime-xl');
  const pick = art.pickModel(INSTALLED, { style: 'painterly', monetizing: true });
  assert.equal(pick.file, 'z_image_turbo-Q8_0.gguf');
  assert.equal(pick.textEncoder, 'qwen3_4b_fp8_scaled.safetensors');
  assert.equal(pick.vae, 'flux_ae.safetensors');
  assert.equal(art.pickModel({ checkpoints: [], diffusion_models: ['flux1-dev-fp8.safetensors'], vae: [], text_encoders: [], loras: [], nodes: [] }, { style: 'painterly', monetizing: true }), null);
});

test('a portrait prompt describes the adult from the Story Bible, never by name, in the style preset', () => {
  const p = art.portraitPrompt(novelFixture(), 'Mara Venn', { style: 'painterly', promptStyle: 'natural' });
  assert.equal(p.ok, true);
  assert.match(p.positive, /30-year-old adult/);
  assert.match(p.positive, /oilskin coat/);
  assert.match(p.positive, /painterly/i);
  assert.ok(!p.positive.includes('Mara'));
  assert.match(p.negative, /nude/);
  assert.match(p.negative, /child/);
});

test('image safety fails closed: minors, unclear ages, sexual or school terms, and real people are refused', () => {
  const novel = novelFixture();
  assert.match(art.portraitPrompt(novel, 'Pip', {}).message, /18/);
  assert.match(art.portraitPrompt(novel, 'The Keeper', {}).message, /age/i);
  assert.match(art.portraitPrompt(novel, 'Nobody', {}).message, /Story Bible/);
  for (const extra of ['nude on the beach', 'in her school uniform', 'looks like Taylor Swift', 'photo of Keanu Reeves as a pirate', 'a teenage version of her']) {
    const r = art.portraitPrompt(novel, 'Mara Venn', { extra });
    assert.equal(r.ok, false, extra);
  }
  assert.equal(art.portraitPrompt(novel, 'Mara Venn', { extra: 'holding a storm lantern, sea spray' }).ok, true);
});

test('rendering a portrait goes through the GPU queue and saves the image with a sidecar; nothing is overwritten', async () => {
  fake = await fakeComfy({ models: { checkpoints: ['juggernautXL_ragnarok.safetensors'] } });
  const novel = novelFixture();
  const order = [];
  const queue = createQueue({ unloadOllama: async () => { order.push('unload'); return []; }, comfyBase: () => fake.base });
  const deps = { base: fake.base, queue, seed: () => 1234, now: () => new Date('2026-12-06T10:00:00Z') };
  const r = await art.renderPortrait(novel, 'Mara Venn', { style: 'painterly', monetizing: true }, deps);
  assert.equal(r.file, 'Art/Characters/Mara Venn/2026-12-06 seed 1234.png');
  assert.ok(fs.readFileSync(novel.abs(r.file)).equals(PNG));
  const side = JSON.parse(fs.readFileSync(novel.abs(r.file.replace(/\.png$/, '.json')), 'utf8'));
  assert.equal(side.kind, 'portrait');
  assert.equal(side.character, 'Mara Venn');
  assert.equal(side.seed, 1234);
  assert.equal(side.model, 'juggernautXL_ragnarok.safetensors');
  assert.equal(side.template, 'portrait-sdxl');
  assert.match(side.sha256, /^[0-9a-f]{64}$/);
  assert.equal(side.provenance, 'ai-generated');
  assert.deepEqual(order, ['unload']);
  assert.equal(fake.calls.frees.length, 1);
  assert.equal(fake.calls.prompts[0].prompt[3].inputs.seed, 1234);
  const again = await art.renderPortrait(novel, 'Mara Venn', { style: 'painterly' }, deps);
  assert.equal(again.file, 'Art/Characters/Mara Venn/2026-12-06 seed 1234 (2).png');
});

test('a refused prompt never reaches ComfyUI', async () => {
  fake = await fakeComfy();
  const queue = createQueue({ unloadOllama: async () => [], comfyBase: () => fake.base });
  await assert.rejects(art.renderPortrait(novelFixture(), 'Pip', {}, { base: fake.base, queue }), /18/);
  assert.equal(fake.calls.prompts.length, 0);
});

test('the gallery lists images with their sidecars, and one can become the character reference', async () => {
  fake = await fakeComfy({ models: { checkpoints: ['juggernautXL_ragnarok.safetensors'] } });
  const novel = novelFixture();
  novel.store('inkwright/codex.json', [{ id: 'mara', name: 'Mara Venn', kind: 'character', aliases: [], activation: 'mention', priority: 5, tokenBudget: 300, text: '' }]);
  const queue = createQueue({ unloadOllama: async () => [], comfyBase: () => fake.base });
  const r = await art.renderPortrait(novel, 'Mara Venn', {}, { base: fake.base, queue, seed: () => 5 });
  const g = art.gallery(novel);
  assert.deepEqual(g.map(x => [x.file, x.character, x.reference]), [[r.file, 'Mara Venn', false]]);
  const ref = art.setReference(novel, r.file);
  assert.equal(ref, 'Art/Characters/Mara Venn/ref.png');
  assert.ok(fs.readFileSync(novel.abs(ref)).equals(PNG));
  assert.equal(art.gallery(novel).find(x => x.file === r.file).reference, true);
  assert.equal(novel.load('inkwright/codex.json', [])[0].image, ref);
  assert.throws(() => art.setReference(novel, '../outside.png'), /outside|Art/);
});
