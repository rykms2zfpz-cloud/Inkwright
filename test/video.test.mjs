// M10 clips (HANDOFF Part 5.4 video, ADR 022): Wan 2.2 image→video from a picture Inkwright made. Finding the
// files, the clip size, the movement prompt (no names, image safety words), only own art as a source, saving into
// Art/Clips with a sidecar, and the clip queue. Everything runs against the fake ComfyUI.
import { test, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { fakeComfy, PNG, MP4 } from './fakes/comfy.mjs';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const video = require('../electron/comfy/video.cjs');
const art = require('../electron/comfy/art.cjs');
const { createQueue } = require('../electron/comfy/gpuQueue.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

let fake;
afterEach(async () => { await fake?.close(); fake = null; });

const WAN_FILES = {
  diffusion_models: ['wan2.2_i2v_high_noise_14B_fp8_scaled.safetensors', 'wan2.2_i2v_low_noise_14B_fp8_scaled.safetensors', 'z_image_turbo-Q8_0.gguf'],
  loras: ['Razira_Painterly.safetensors', 'wan2.2_i2v_lightx2v_4steps_lora_v1_high_noise.safetensors', 'wan2.2_i2v_lightx2v_4steps_lora_v1_low_noise.safetensors'],
  text_encoders: ['qwen3_4b_fp8_scaled.safetensors', 'umt5_xxl_fp8_e4m3fn_scaled.safetensors'],
  vae: ['flux_ae.safetensors', 'wan_2.1_vae.safetensors'],
};
const NODES = ['UNETLoader', 'LoraLoaderModelOnly', 'ModelSamplingSD3', 'CLIPLoader', 'VAELoader', 'LoadImage', 'CLIPTextEncode', 'WanImageToVideo', 'KSamplerAdvanced', 'VAEDecode', 'CreateVideo', 'SaveVideo'];

function novelFixture() {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-clip-')));
  novel.store('setup.json', { title: 'T', lists: { characters: [{ name: 'Mara Venn', fields: { age: '30', look: 'tall, dark hair' } }] } });
  return novel;
}
function painted(novel, rel = 'Art/Characters/Mara Venn/2026-12-06 seed 7.png', side = {}) {
  novel.writeRaw(rel, PNG);
  novel.writeRaw(rel.replace(/\.png$/, '.json'), JSON.stringify({ version: 1, kind: 'portrait', character: 'Mara Venn', pixels: { width: 832, height: 1216 }, ...side }));
  return rel;
}

test('Wan 2.2 is found by its file names; whatever is missing is named in plain words', () => {
  const ok = video.findWan({ ...WAN_FILES, nodes: NODES });
  assert.equal(ok.ok, true);
  assert.equal(ok.files.high, 'wan2.2_i2v_high_noise_14B_fp8_scaled.safetensors');
  assert.equal(ok.files.lowLora, 'wan2.2_i2v_lightx2v_4steps_lora_v1_low_noise.safetensors');
  assert.equal(ok.files.textEncoder, 'umt5_xxl_fp8_e4m3fn_scaled.safetensors');
  const none = video.findWan({ ...WAN_FILES, loras: [], nodes: NODES.filter(n => n !== 'SaveVideo') });
  assert.equal(none.ok, false);
  assert.ok(none.missing.some(m => /4-step LoRA \(high noise\)/.test(m)));
  assert.ok(none.missing.some(m => /SaveVideo.*update ComfyUI/.test(m)));
});

test('the clip keeps the picture\'s shape: long side 704, both sides multiples of 16', () => {
  assert.deepEqual(video.clipSize({ width: 832, height: 1216 }), { width: 480, height: 704 });
  assert.deepEqual(video.clipSize({ width: 1216, height: 832 }), { width: 704, height: 480 });
  assert.deepEqual(video.clipSize({ width: 1024, height: 1024 }), { width: 704, height: 704 });
  const tall = video.clipSize({ width: 3072, height: 4864 });
  assert.ok(tall.width % 16 === 0 && tall.height === 704);
});

test('the movement prompt: names become "the person"; sexual, minor or real-person wording is refused', () => {
  const novel = novelFixture();
  const p = video.motionPrompt(novel, 'mara venn turns her head and Mara smiles, the lantern swings');
  assert.equal(p.ok, true);
  assert.doesNotMatch(p.positive, /mara/i);
  assert.match(p.positive, /^The person turns her head and the person smiles/);
  assert.match(p.negative, /nude/);
  assert.equal(video.motionPrompt(novel, 'she undresses, nude').ok, false);
  for (const t of ['she undresses', 'he is undressing slowly', 'she takes off her dress', 'he pulls off his shirt', 'she disrobes', 'sie zieht sich aus']) assert.equal(video.motionPrompt(novel, t).ok, false, t);
  for (const t of ['she takes off her hat', 'he takes off his gloves', 'the ship takes off']) assert.equal(video.motionPrompt(novel, t).ok, true, t);
  assert.match(video.motionPrompt(novel, 'the schoolgirl waves').message, /adults/);
  assert.match(video.motionPrompt(novel, 'she looks like Emma Watson').message, /real person/);
  assert.equal(video.motionPrompt(novel, '  ').ok, false);
});

test('only Inkwright\'s own pictures can become clips, never one from a chapter marked explicit', () => {
  const novel = novelFixture();
  const own = painted(novel);
  assert.equal(video.source(novel, own).kind, 'portrait');
  novel.writeRaw('Art/stranger.png', PNG);   // no sidecar: not ours
  assert.throws(() => video.source(novel, 'Art/stranger.png'), /Inkwright painted/);
  assert.throws(() => video.source(novel, '../secret.png'), /gallery/);
  const scene = painted(novel, 'Art/Chapters/Chapter 3/x.png', { kind: 'moment', chapter: 'Chapters/Chapter 3.md' });
  require('../electron/ai/guard.cjs').setLevel(novel, 'Chapters/Chapter 3.md', 'sexual');
  assert.throws(() => video.source(novel, scene), /explicit/);
});

test('rendering a clip: the picture is uploaded, the Wan workflow is filled, the MP4 and its sidecar land in Art/Clips', async () => {
  fake = await fakeComfy({ models: WAN_FILES, video: true });
  const novel = novelFixture();
  const file = painted(novel);
  const queue = createQueue({ unloadOllama: async () => [], comfyBase: () => fake.base });
  const r = await video.renderClip(novel, { file, motion: 'Mara turns toward the sea', seconds: 5 }, { base: fake.base, queue, seed: () => 99, now: () => new Date('2026-12-06T22:00:00Z') });
  assert.equal(r.file, 'Art/Clips/2026-12-06 seed 7 clip seed 99.mp4');
  assert.deepEqual(fs.readFileSync(novel.abs(r.file)), MP4);
  assert.equal(fake.calls.uploads.length, 1);
  const wf = fake.calls.prompts[0].prompt;
  const wan = Object.values(wf).find(n => n.class_type === 'WanImageToVideo').inputs;
  assert.deepEqual([wan.width, wan.height, wan.length], [480, 704, 81]);
  assert.equal(Object.values(wf).find(n => n.class_type === 'LoadImage').inputs.image, 'inkwright/ref.png');
  assert.equal(Object.values(wf).find(n => n.class_type === 'CreateVideo').inputs.fps, 16);
  assert.ok(!JSON.stringify(wf).includes('{{'));
  assert.doesNotMatch(JSON.stringify(wf), /Mara/);
  const side = JSON.parse(fs.readFileSync(novel.abs(r.file.replace(/\.mp4$/, '.json')), 'utf8'));
  assert.equal(side.kind, 'clip'); assert.equal(side.from, file); assert.equal(side.seconds, 5); assert.equal(side.frames, 81);
  assert.equal(side.license, 'Apache-2.0'); assert.equal(side.provenance, 'ai-generated');
  assert.equal(video.clips(novel)[0].file, r.file);
  // the same seed again does not overwrite
  const again = await video.renderClip(novel, { file, motion: 'she waves' }, { base: fake.base, queue, seed: () => 99 });
  assert.equal(again.file, 'Art/Clips/2026-12-06 seed 7 clip seed 99 (2).mp4');
});

test('without the Wan files the clip is refused with the list of what is missing', async () => {
  fake = await fakeComfy({ models: { ...WAN_FILES, text_encoders: [] }, video: true });
  const novel = novelFixture();
  const queue = createQueue({ unloadOllama: async () => [], comfyBase: () => fake.base });
  await assert.rejects(video.renderClip(novel, { file: painted(novel), motion: 'waves' }, { base: fake.base, queue }), /UMT5-XXL text encoder/);
  assert.equal(fake.calls.prompts.length, 0);
});

test('the clip queue renders waiting clips one after another; a failed clip is marked and the next goes on', async () => {
  fake = await fakeComfy({ models: WAN_FILES, video: true });
  const novel = novelFixture();
  const a = painted(novel);
  const b = painted(novel, 'Art/Characters/Mara Venn/second.png');
  video.enqueue(novel, { file: a, motion: 'she turns' });
  video.enqueue(novel, { file: b, motion: 'she waves', seconds: 3 });
  assert.throws(() => video.enqueue(novel, { file: a, motion: 'nude' }), /safe-for-work/);
  fs.rmSync(novel.abs(b));   // the second picture disappears before the night: that clip fails, the run goes on
  fs.rmSync(novel.abs(b.replace(/\.png$/, '.json')));
  video.enqueue(novel, { file: a, motion: 'the camera pushes in', seconds: 3 });
  const queue = createQueue({ unloadOllama: async () => [], comfyBase: () => fake.base });
  let checks = 0;
  const done = await video.runQueue(novel, { base: fake.base, queue, beforeEach: async () => { checks++; } });
  assert.equal(done.length, 2);
  assert.equal(checks, 3);   // the temperature guard runs before every clip
  const q = video.queue(novel).items;
  assert.deepEqual(q.map(x => x.status), ['done', 'failed', 'done']);
  assert.match(q[1].error, /Inkwright painted/);
  const wan = Object.values(fake.calls.prompts[1].prompt).find(n => n.class_type === 'WanImageToVideo').inputs;
  assert.equal(wan.length, 49);   // 3 seconds at 16 fps + 1
});

test('the clip template is filled completely and uses only the nodes it declares', () => {
  const t = art.templates().find(x => x.id === 'clip-wan22-i2v');
  const wf = art.fill(t.workflow, { high: 'h', low: 'l', highLora: 'hl', lowLora: 'll', textEncoder: 't', vae: 'v', image: 'i.png', positive: 'p', negative: 'n', seed: 5, frames: 81, fps: 16, width: 480, height: 704 });
  assert.ok(!JSON.stringify(wf).includes('{{'));
  assert.equal(Object.values(wf).find(n => n.class_type === 'KSamplerAdvanced').inputs.noise_seed, 5);
  for (const n of Object.values(t.workflow)) assert.ok(t.nodes.includes(n.class_type));
});
