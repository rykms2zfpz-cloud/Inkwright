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
    if (t.kind === 'clip' || t.kind === 'model') continue;   // filled in video.test.mjs and model3d.test.mjs
    const wf = art.fill(t.workflow, { model: 'm', positive: 'p', negative: 'n', width: 832, height: 1216, seed: 7, steps: 9, cfg: 1, textEncoder: 'te', vae: 'v' });
    assert.ok(!JSON.stringify(wf).includes('{{'), `${t.id}: unfilled placeholder`);
    const sampler = Object.values(wf).find(n => n.class_type === 'KSampler');
    const noise = Object.values(wf).find(n => n.class_type === 'RandomNoise');
    const guider = Object.values(wf).find(n => n.class_type === 'CFGGuider');
    assert.equal(sampler ? sampler.inputs.seed : noise.inputs.noise_seed, 7);
    assert.equal(typeof (sampler || guider).inputs.cfg, 'number');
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

test('the image catalog: every download has a SHA-256, a size and a known folder on huggingface.co; templates exist', () => {
  const ids = new Set(art.templates().map(t => t.id));
  for (const m of art.catalog()) {
    if (m.template) assert.ok(ids.has(m.template), `${m.id}: template ${m.template}`);
    assert.ok(typeof m.nonCommercial === 'boolean' || m.license === 'check', `${m.id}: license state`);
    for (const f of m.files || []) {
      assert.match(f.sha256, /^[0-9a-f]{64}$/, `${m.id}/${f.filename}`);
      assert.ok(f.size > 0);
      assert.ok(f.url.startsWith('https://huggingface.co/'));
      require('../electron/comfy/download.cjs').targetFor({ root: 'C:/x' }, f);
    }
  }
});

test('the model list for a style shows what is installed, what can be downloaded, and hides non-commercial ones', () => {
  const list = art.modelsFor(INSTALLED, { style: 'painterly', monetizing: true });
  const byId = Object.fromEntries(list.map(m => [m.id, m]));
  assert.equal(byId['z-image-turbo-gguf'].installed, true);
  assert.ok(list.every(m => m.addOn === null), 'ComfyUI has every node');
  assert.equal(byId['z-image-turbo'].installed, false);
  assert.equal(byId['z-image-turbo'].download, true);
  assert.ok(byId['z-image-turbo'].sizeGB > 12 && byId['z-image-turbo'].sizeGB < 12.3);
  assert.equal(byId['flux1-dev'], undefined);
  assert.equal(byId['flux1-schnell'].download, false);   // gated: by hand
  assert.ok(art.modelsFor(INSTALLED, { style: 'painterly', monetizing: false }).some(m => m.id === 'flux1-dev'));
});

// ---------- moments (HANDOFF Part 5.4 step 1): roadmap events become picture suggestions ----------
function storyFixture() {
  const novel = novelFixture();
  novel.write('Chapters/01 Storm.md', '# Storm\n\nText.');
  novel.write('Chapters/02 Night.md', '# Night\n\nText.');
  novel.store('roadmap.json', { nodes: [
    { id: 'c-mara', kind: 'character', title: 'Mara Venn', aliases: ['Mara'] },
    { id: 'c-pip', kind: 'character', title: 'Pip' },
    { id: 'p-light', kind: 'place', title: 'the lighthouse gallery', summary: 'An iron balcony around the lamp, high above the sea.' },
    { id: 'e1', kind: 'event', title: 'The wreck', summary: 'Mara sees a ship break on the reef and runs down the cliff stairs.', chapter: 'Chapters/01 Storm.md' },
    { id: 'e2', kind: 'event', title: 'Pip hides', summary: 'Pip hides in the boathouse.', chapter: 'Chapters/01 Storm.md' },
    { id: 'e3', kind: 'event', title: 'The night', summary: 'They talk.', chapter: 'Chapters/02 Night.md' },
    { id: 'e4', kind: 'event', title: 'Maybe', summary: 'x', chapter: 'Chapters/01 Storm.md', proposed: true },
  ], links: [{ from: 'c-mara', to: 'e1', kind: 'involves' }, { from: 'p-light', to: 'e1', kind: 'at' }, { from: 'c-pip', to: 'e2', kind: 'involves' }, { from: 'c-mara', to: 'e3', kind: 'involves' }] });
  require('../electron/ai/guard.cjs').setLevel(novel, 'Chapters/02 Night.md', 'sexual');
  return novel;
}

test('moments come from accepted roadmap events, never from explicit chapters, and say who is in them', () => {
  const m = art.moments(storyFixture());
  assert.deepEqual(m.map(x => x.id), ['e1', 'e2']);
  const wreck = m.find(x => x.id === 'e1');
  assert.deepEqual(wreck.cast, ['Mara Venn']);
  assert.equal(wreck.place, 'the lighthouse gallery');
  assert.equal(wreck.ok, true);
  const pip = m.find(x => x.id === 'e2');
  assert.equal(pip.ok, false);
  assert.match(pip.message, /18/);
});

test('a moment prompt describes the people instead of naming them, with the place, landscape', () => {
  const p = art.momentPrompt(storyFixture(), 'e1', { style: 'painterly' });
  assert.equal(p.ok, true);
  assert.ok(!/Mara/.test(p.positive), p.positive);
  assert.match(p.positive, /30-year-old/);
  assert.match(p.positive, /iron balcony/);
  assert.match(p.positive, /ship break on the reef/);
  assert.match(p.positive, /The 30-year-old sees/);
  assert.ok(p.width > p.height);
});

test('a moment is rendered into Art/Chapters/<chapter>/ with its sidecar', async () => {
  fake = await fakeComfy({ models: { checkpoints: ['juggernautXL_ragnarok.safetensors'] } });
  const novel = storyFixture();
  const queue = createQueue({ unloadOllama: async () => [], comfyBase: () => fake.base });
  const r = await art.renderMoment(novel, 'e1', { style: 'painterly' }, { base: fake.base, queue, seed: () => 9, now: () => new Date('2026-12-06T10:00:00Z') });
  assert.equal(r.file, 'Art/Chapters/01 Storm/2026-12-06 seed 9.png');
  assert.equal(r.sidecar.kind, 'moment');
  assert.equal(r.sidecar.eventId, 'e1');
  assert.deepEqual(r.sidecar.cast, ['Mara Venn']);
  const latent = Object.values(fake.calls.prompts[0].prompt).find(n => n.class_type === 'EmptyLatentImage');
  assert.ok(latent.inputs.width > latent.inputs.height);
  await assert.rejects(art.renderMoment(novel, 'e2', {}, { base: fake.base, queue }), /18/);
  await assert.rejects(art.renderMoment(novel, 'e3', {}, { base: fake.base, queue }), /explicit/i);
  assert.equal(fake.calls.prompts.length, 1);
  assert.deepEqual(art.gallery(novel).map(g => g.kind), ['moment']);
});

// ---------- reference pictures (ADR 029): a moment keeps the cast's faces when a model can read them ----------
const KLEIN = { diffusion_models: ['flux-2-klein-4b.safetensors'], text_encoders: ['qwen3_4b_fp8_scaled.safetensors'], vae: ['flux2-vae.safetensors'] };
const KLEIN_NODES = ['EmptyFlux2LatentImage', 'RandomNoise', 'KSamplerSelect', 'Flux2Scheduler', 'CFGGuider', 'SamplerCustomAdvanced', 'PreviewImage', 'ImageScaleToTotalPixels', 'VAEEncode', 'ReferenceLatent', 'UNETLoader', 'CLIPLoader', 'VAELoader', 'CLIPTextEncode', 'VAEDecode', 'LoadImage'];

test('a reference model is never picked for ordinary pictures, and only runs where ComfyUI has every node it needs', () => {
  const installed = { checkpoints: [], diffusion_models: KLEIN.diffusion_models, vae: KLEIN.vae, text_encoders: KLEIN.text_encoders, nodes: KLEIN_NODES };
  assert.equal(art.pickModel(installed, { style: 'painterly' }), null);
  assert.equal(art.runnable(installed, { style: 'anime', reference: true })[0].id, 'flux2-klein-4b');
  assert.deepEqual(art.runnable({ ...installed, nodes: KLEIN_NODES.filter(n => n !== 'ReferenceLatent') }, { reference: true }), []);   // an older ComfyUI
});

test('reference pictures are chained onto both sides of the guidance, one after another', () => {
  const t = art.templates().find(x => x.id === 'scene-ref-flux2klein');
  const wf = art.withReferences(art.fill(t.workflow, { model: 'm', positive: 'p', negative: 'n', width: 1216, height: 832, seed: 1, steps: 4, cfg: 1, textEncoder: 'te', vae: 'v' }), ['inkwright/a.png', 'inkwright/b.png']);
  const guider = Object.values(wf).find(n => n.class_type === 'CFGGuider');
  const last = wf[guider.inputs.positive[0]];
  assert.equal(last.class_type, 'ReferenceLatent');
  assert.equal(wf[last.inputs.conditioning[0]].class_type, 'ReferenceLatent');   // the first picture, then the second
  assert.deepEqual(Object.values(wf).filter(n => n.class_type === 'LoadImage').map(n => n.inputs.image), ['inkwright/a.png', 'inkwright/b.png']);
  assert.equal(wf[guider.inputs.negative[0]].class_type, 'ReferenceLatent');
  for (const n of Object.values(wf)) assert.ok(t.nodes.includes(n.class_type), n.class_type);
});

test('a moment with a reference picture uploads it and notes it; without a reference model the people are only described', async () => {
  fake = await fakeComfy({ models: { ...KLEIN, checkpoints: ['juggernautXL_ragnarok.safetensors'] }, nodes: KLEIN_NODES });
  const novel = storyFixture();
  const queue = createQueue({ unloadOllama: async () => [], comfyBase: () => fake.base });
  assert.deepEqual(art.moments(novel).find(m => m.id === 'e1').references, []);
  const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
  novel.writeRaw('Art/Characters/Mara Venn/ref.png', png);
  assert.deepEqual(art.moments(novel).find(m => m.id === 'e1').references, ['Mara Venn']);
  const r = await art.renderMoment(novel, 'e1', { style: 'painterly' }, { base: fake.base, queue, seed: () => 3 });
  assert.equal(r.sidecar.modelId, 'flux2-klein-4b');
  assert.equal(r.sidecar.references[0].character, 'Mara Venn');
  assert.match(r.sidecar.references[0].sha256, /^[0-9a-f]{64}$/);
  assert.equal(fake.calls.uploads.length, 1);
  const wf = fake.calls.prompts[0].prompt;
  assert.ok(Object.values(wf).some(n => n.class_type === 'ReferenceLatent'));
  assert.ok(!/Mara/.test(JSON.stringify(wf)), 'the name never reaches the prompt or the upload name');
  assert.match(Object.values(wf).find(n => n.class_type === 'CLIPTextEncode').inputs.text, /reference picture/);
  const latent = Object.values(wf).find(n => n.class_type === 'EmptyFlux2LatentImage');
  assert.ok(latent.inputs.width > latent.inputs.height);
  await fake.close();

  fake = await fakeComfy({ models: { checkpoints: ['juggernautXL_ragnarok.safetensors'] } });
  const plain = await art.renderMoment(novel, 'e1', { style: 'painterly' }, { base: fake.base, queue: createQueue({ unloadOllama: async () => [], comfyBase: () => fake.base }) });
  assert.equal(plain.sidecar.modelId, 'juggernaut-xl');
  assert.match(plain.sidecar.referencesSkipped, /described only/);
  assert.deepEqual(fake.calls.uploads, []);
});

test('a picture from Studio is painted again with clothes on, only by a model that reads pictures (ADR 119)', async () => {
  fake = await fakeComfy({ models: { ...KLEIN, checkpoints: ['juggernautXL_ragnarok.safetensors'] }, nodes: KLEIN_NODES });
  const novel = storyFixture(), queue = createQueue({ unloadOllama: async () => [], comfyBase: () => fake.base }), dir = 'Art/Characters/Mara Venn';
  const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
  const put = (file, side) => { novel.writeRaw(file, png); novel.writeRaw(file.replace('.png', '.json'), JSON.stringify(side)); return file; };
  const file = put(`${dir}/Studio side.png`, { version: 1, kind: 'studio', character: 'Mara Venn', shot: 'side' });
  const r = await art.repaint(novel, file, { style: 'painterly', extra: 'A dark leather coat.' }, { base: fake.base, queue, seed: () => 3 });
  assert.equal(r.sidecar.modelId, 'flux2-klein-4b');   // a model is named: this one counts as an AI picture
  assert.deepEqual([r.sidecar.kind, r.sidecar.character, r.sidecar.from, r.sidecar.references[0].file], ['portrait', 'Mara Venn', file, file]);
  assert.match(r.sidecar.prompt, /from the side.*Fully dressed in A dark leather coat, .*reference picture\.$/);
  assert.ok(!/Mara/.test(JSON.stringify(fake.calls.prompts[0].prompt)));
  assert.ok(r.file.startsWith(`${dir}/`));

  const deps = { base: fake.base, queue }, sent = fake.calls.prompts.length;
  await assert.rejects(art.repaint(novel, file, { extra: 'nothing, naked' }, deps), /safe-for-work/);
  await assert.rejects(art.repaint(novel, r.file, {}, deps), /Only a picture from Studio/);
  await assert.rejects(art.repaint(novel, 'Art/Characters/../x/a.png', {}, deps), /Only a picture in/);
  const line = put('Art/Characters/x/line.png', { version: 1, kind: 'studio', character: '', shot: 'front' });
  await assert.rejects(art.repaint(novel, line, {}, deps), /one character/);
  assert.equal(fake.calls.prompts.length, sent);
  await fake.close();

  fake = await fakeComfy({ models: { checkpoints: ['juggernautXL_ragnarok.safetensors'] } });
  await assert.rejects(art.repaint(novel, file, {}, { base: fake.base, queue }), /FLUX\.2 \[klein\]/);
  assert.deepEqual(fake.calls.prompts, []);
});

// ---------- M9 (HANDOFF 6.1): cover art is a picture without any text; Inkwright sets the type ----------
test('a cover prompt asks for no text and leaves room for the title; named people are described, minors refused', () => {
  const novel = novelFixture();
  const p = art.coverPrompt(novel, { idea: 'Mara Venn on a storm-lashed lighthouse gallery at night', titlePosition: 'top' });
  assert.equal(p.ok, true);
  assert.match(p.positive, /no text/i);
  assert.match(p.positive, /top/i);
  assert.ok(!p.positive.includes('Mara Venn'));
  assert.match(p.positive, /30-year-old/);
  assert.match(p.negative, /letters/);
  assert.ok(p.height / p.width > 1.5);
  assert.match(art.coverPrompt(novel, { idea: 'Pip by the sea' }).message, /18/);
  assert.match(art.coverPrompt(novel, { idea: 'a nude figure on the rocks' }).message, /.+/);
  assert.equal(art.coverPrompt(novel, { idea: '  ' }).ok, false);
});

test('cover art is rendered tall into Art/Covers/<book>/ with its sidecar and listed in the gallery', async () => {
  fake = await fakeComfy({ models: { checkpoints: ['juggernautXL_ragnarok.safetensors'] } });
  const novel = novelFixture();
  const queue = createQueue({ unloadOllama: async () => [], comfyBase: () => fake.base });
  const r = await art.renderCover(novel, { book: 'The Keeper’s Light', idea: 'a lighthouse in a storm' }, { base: fake.base, queue, seed: () => 5, now: () => new Date('2026-12-06T10:00:00Z') });
  assert.equal(r.file, 'Art/Covers/The Keeper’s Light/2026-12-06 seed 5.png');
  assert.equal(r.sidecar.kind, 'cover');
  assert.equal(r.sidecar.license, art.catalog().find(m => m.id === 'juggernaut-xl').license);
  const latent = Object.values(fake.calls.prompts[0].prompt).find(n => n.class_type === 'EmptyLatentImage');
  assert.ok(latent.inputs.height / latent.inputs.width > 1.5);
  assert.equal(latent.inputs.width % 64, 0);
  assert.deepEqual(art.gallery(novel).map(g => g.kind), ['cover']);
});

test('with an upscale model installed, cover art is upscaled in a second ComfyUI job, after the card was emptied', async () => {
  fake = await fakeComfy({ models: { checkpoints: ['juggernautXL_ragnarok.safetensors'], upscale_models: ['4x-AnimeSharp.pth', '4x-UltraSharp.pth'] } });
  const novel = novelFixture();
  const queue = createQueue({ unloadOllama: async () => [], comfyBase: () => fake.base });
  const r = await art.renderCover(novel, { book: 'B', idea: 'a lighthouse in a storm', style: 'painterly' }, { base: fake.base, queue, seed: () => 5 });
  assert.equal(fake.calls.prompts.length, 2);
  assert.ok(!Object.values(fake.calls.prompts[0].prompt).some(n => n.class_type === 'UpscaleModelLoader'));   // painting alone
  const wf = fake.calls.prompts[1].prompt;
  assert.equal(Object.values(wf).find(n => n.class_type === 'UpscaleModelLoader').inputs.model_name, '4x-UltraSharp.pth');
  assert.ok(Object.values(wf).some(n => n.class_type === 'LoadImage'));
  assert.equal(fake.calls.uploads.length, 1);
  const preview = Object.values(wf).find(n => n.class_type === 'PreviewImage');
  assert.equal(wf[preview.inputs.images[0]].class_type, 'ImageUpscaleWithModel');
  assert.equal(fake.calls.frees.length, 2);   // the image model is unloaded before the upscaler loads
  assert.equal(r.sidecar.upscaler, '4x-UltraSharp.pth');
  assert.deepEqual(Object.keys(r.sidecar.pixels), ['width', 'height']);
  // portraits are not upscaled
  await art.renderPortrait(novel, 'Mara Venn', { style: 'painterly' }, { base: fake.base, queue });
  assert.equal(fake.calls.prompts.length, 3);
});

test('an upscale that freezes is stopped after its time limit; the painted picture is kept, with a note', async () => {
  fake = await fakeComfy({ models: { checkpoints: ['juggernautXL_ragnarok.safetensors'], upscale_models: ['4x-UltraSharp.pth'] },
    hang: p => Object.values(p).some(n => n.class_type === 'ImageUpscaleWithModel') });
  const novel = novelFixture();
  const queue = createQueue({ unloadOllama: async () => [], comfyBase: () => fake.base });
  const r = await art.renderCover(novel, { book: 'B', idea: 'a lighthouse in a storm' }, { base: fake.base, queue, seed: () => 5, upscaleMs: 500 });
  assert.ok(fs.readFileSync(novel.abs(r.file)).equals(PNG));
  assert.equal(r.sidecar.upscaler, undefined);
  assert.match(r.sidecar.upscaleError, /too long|stopped/i);
  assert.equal(fake.calls.interrupts, 1);
});

test('add-ons (ADR 071): a missing one is named with its page, and every workflow asks only for add-ons on the list', () => {
  const bare = { ...INSTALLED, nodes: ['KSampler'] };
  const list = art.modelsFor(bare, { style: 'painterly', monetizing: true });
  assert.deepEqual(list.filter(m => m.addOn).map(m => [m.id, m.addOn.name]), [['z-image-turbo-gguf', 'ComfyUI-GGUF']]);
  for (const t of art.templates()) for (const c of t.customNodes || []) assert.ok(art.ADD_ONS[c.repo], `${t.id}: ${c.repo} is not on the allow-list`);
});
