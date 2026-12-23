// 3D models from words or a picture (ADR 124): the parts TRELLIS.2 needs, what may become a model, the picture it is made
// from, the saved file with its note, and the reader for the viewer. Everything runs against the fake ComfyUI.
import { test, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { fakeComfy, PNG, GLB } from './fakes/comfy.mjs';
import { readGlb } from '../src/glb.js';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const m3 = require('../electron/comfy/model3d.cjs');
const art = require('../electron/comfy/art.cjs');
const { createQueue } = require('../electron/comfy/gpuQueue.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

let fake;
afterEach(async () => { await fake?.close(); fake = null; });

const FILES = { diffusion_models: ['trellis_2_int8_convrot.safetensors'], vae: ['trellis_2_shape_vae_bf16.safetensors', 'trellis_2_texture_vae_bf16.safetensors'], clip_vision: ['dino_v3_vit_l.safetensors'], background_removal: ['birefnet.safetensors'] };
const NODES = art.templates().find(t => t.id === 'model-trellis2').nodes;
const READY = { checkpoints: [], text_encoders: [], loras: [], ...FILES, nodes: NODES };
function novelFixture() {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-3d-')));
  novel.store('setup.json', { title: 'T', lists: { characters: [{ name: 'Mara Venn', fields: { age: '30', look: 'tall, dark hair' } }] } });
  return novel;
}
function picture(novel, side, rel = 'Art/3D/2026-12-24 seed 7.png') {
  novel.writeRaw(rel, PNG);
  if (side) novel.writeRaw(rel.replace(/\.png$/, '.json'), JSON.stringify({ version: 1, ...side }));
  return rel;
}
const deps = (over = {}) => ({ base: fake.base, queue: createQueue({ unloadOllama: async () => [], free: async () => {}, comfyBase: () => fake.base }), models: READY, seed: () => 7, now: () => new Date('2026-12-24T10:00:00Z'), ...over });

test('TRELLIS.2 is ready when every file and node is there; otherwise it says what is missing', () => {
  assert.deepEqual(m3.find(READY).files, { model: FILES.diffusion_models[0], shapeVae: FILES.vae[0], textureVae: FILES.vae[1], vision: FILES.clip_vision[0], background: FILES.background_removal[0] });
  const no = m3.find({ ...READY, clip_vision: [] });
  assert.deepEqual([no.ok, no.missing, no.old], [false, ['DINOv3'], false]);
  assert.equal(m3.find({ ...READY, nodes: ['KSampler'] }).old, true);
  assert.equal(art.runnable(READY, { style: 'painterly', monetizing: false }).some(x => x.id === 'trellis2'), false, 'it never paints pictures');
  assert.equal(art.modelsFor(READY, { style: 'painterly', monetizing: false }).some(x => x.id === 'trellis2'), false, 'and is not offered for them');
});

test('the picture for a model shows one whole thing; names go, and someone is always an adult with clothes on', () => {
  const novel = novelFixture(), horn = m3.objectPrompt(novel, 'a curved ram horn, dark brown');
  assert.equal(horn.ok, true);
  assert.match(horn.positive, /curved ram horn/i);
  assert.match(horn.positive, /plain light grey background/i);
  assert.doesNotMatch(horn.positive, /fully dressed/i);
  for (const who of ['a stone knight', 'a sleeping giant woman made of moss', 'statue of an elf', 'Mara Venn with a sword']) {
    const p = m3.objectPrompt(novel, who);
    assert.match(p.positive, /adult, fully dressed/i, who);
    assert.doesNotMatch(p.positive, /Mara|Venn/);
  }
  for (const thing of ['angel wings', 'a demon’s horns', 'an old knight’s helmet with a plume', 'two curved horns']) assert.match(m3.objectPrompt(novel, thing).positive, /no person/, thing);
  for (const who of ['a knight with a sword', 'an angel with white wings', 'a demon woman with horns']) assert.match(m3.objectPrompt(novel, who).positive, /adult, fully dressed/i, who);
  assert.equal(m3.objectPrompt(novel, '  ').ok, false);
  for (const bad of ['a nude statue', 'a school girl figurine', 'a small child with a lamp']) assert.equal(m3.objectPrompt(novel, bad).ok, false, bad);
});

test('only a portrait or a thing Inkwright painted becomes a model', () => {
  const novel = novelFixture(), no = f => assert.throws(() => m3.source(novel, f), e => e.code === 'MODEL_SOURCE');
  assert.equal(m3.source(novel, picture(novel, { kind: 'object', title: 'Horn' })).title, 'Horn');
  assert.equal(m3.source(novel, picture(novel, { kind: 'portrait', character: 'Mara Venn' }, 'Art/Characters/Mara Venn/a.png')).character, 'Mara Venn');
  no(picture(novel, null, 'Art/found.png'));   // no note: not ours
  no(picture(novel, { kind: 'moment' }, 'Art/Moments/a.png'));
  no(picture(novel, { kind: 'studio', character: 'Mara Venn' }, 'Art/Characters/Mara Venn/s.png'));
  for (const f of ['../a.png', 'Art/../secret.png', 'setup.json', '']) no(f);
  // a character who is made younger afterwards is no longer allowed
  novel.store('setup.json', { title: 'T', lists: { characters: [{ name: 'Mara Venn', fields: { age: '15', look: 'tall' } }] } });
  no('Art/Characters/Mara Venn/a.png');
});

test('a model is built from the picture and saved with its note, never over another one', async () => {
  fake = await fakeComfy({});
  const novel = novelFixture(), from = picture(novel, { kind: 'object', title: 'Ram horn: dark?' });
  const r = await m3.make(novel, from, deps());
  assert.equal(r.file, 'Art/3D/Ram horn- dark-.glb');
  assert.ok(fs.readFileSync(novel.abs(r.file)).equals(GLB));
  assert.deepEqual([r.sidecar.from, r.sidecar.seed, r.sidecar.triangles, r.sidecar.license, r.sidecar.provenance], [from, 7, 1, 'MIT', 'ai-generated']);
  assert.equal((await m3.make(novel, from, deps())).file, 'Art/3D/Ram horn- dark- (2).glb');
  const sent = JSON.stringify(fake.calls.prompts[0].prompt);
  assert.ok(sent.includes('trellis_2_int8_convrot') && !sent.includes('{{') && !/Ram horn/.test(sent), 'the workflow is filled and carries no title');
  assert.equal(fake.calls.uploads.length, 2);
  assert.deepEqual(m3.list(novel).map(x => [x.title, x.triangles]), [['Ram horn: dark?', 1], ['Ram horn: dark?', 1]]);
  assert.equal(art.gallery(novel).length, 1, 'the note of a model is not a picture');
  assert.equal(m3.place(novel, r.file), novel.abs(r.file));
  for (const f of ['Art/3D/../../setup.json', 'Art/3D/none.glb', 'setup.json', 'Art/3D/a/b.glb']) assert.throws(() => m3.place(novel, f), e => e.code === 'BAD_PATH');
  await assert.rejects(m3.make(novel, from, deps({ models: { ...READY, vae: [] } })), e => e.code === 'MODEL_NO_MODEL' && /shape VAE/.test(e.message));
});

test('when the graphics card is full it is built again with less detail; the author can ask for that at once', async () => {
  const fine = wf => Object.values(wf).some(n => n.class_type === 'VaeDecodeShapeTrellis' && n.inputs.samples[0] === '21');
  fake = await fakeComfy({ fail: fine });
  const novel = novelFixture(), from = picture(novel, { kind: 'object', title: 'Fox tail' }), said = [];
  const r = await m3.make(novel, from, deps({ onStage: m => said.push(m) }));
  assert.equal(r.sidecar.lessDetail, true);
  assert.deepEqual(fake.calls.prompts.map(p => fine(p.prompt)), [true, false]);
  assert.ok(said.some(m => /again with less/.test(m)));
  await m3.make(novel, from, deps({ light: true }));
  assert.equal(fake.calls.prompts.length, 3);
  await fake.close();
  fake = await fakeComfy({ fail: true });
  await assert.rejects(m3.make(novel, from, deps()), /out of memory/);
  assert.equal(fake.calls.prompts.length, 2, 'only one more try');
});

test('the viewer reads a model of one piece and refuses anything else', () => {
  const m = readGlb(new Uint8Array(GLB));
  assert.deepEqual([...m.at], [0, 0, 0, 2, 0, 0, 0, 2, 0]);
  assert.deepEqual([...m.order], [0, 1, 2]);
  assert.deepEqual(m.middle, [1, 1, 0]);
  assert.ok(Math.abs(m.reach - Math.SQRT2) < 1e-6);
  assert.ok(m.normals[2] > 0 && m.normals[0] === 0, 'it works out which way the triangle faces');
  assert.throws(() => readGlb(new Uint8Array(PNG)), /can’t be shown/);
});
