// M8 "done when" (HANDOFF Part 7.2): the fake-ComfyUI end-to-end test passes. The Images view finds the (fake)
// ComfyUI, refuses a minor, paints an adult's portrait through the GPU queue, saves it with a sidecar, and makes it
// the character's reference.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';
import { fakeComfy } from '../fakes/comfy.mjs';

test('images: find ComfyUI, refuse a minor, paint a portrait, keep it as the reference', async () => {
  const comfy = await fakeComfy({ models: { checkpoints: ['juggernautXL_ragnarok.safetensors'], gguf: [] } });
  const novel = tempNovel();
  fs.mkdirSync(path.join(novel, '.margin'), { recursive: true });
  fs.writeFileSync(path.join(novel, '.margin', 'setup.json'), JSON.stringify({ title: 'T', lists: { characters: [
    { name: 'Mara Venn', fields: { age: '30', look: 'tall, dark hair tied back, oilskin coat' } },
    { name: 'Pip', fields: { age: '12', look: 'freckles' } },
  ] } }));
  fs.writeFileSync(path.join(novel, '.margin', 'roadmap.json'), JSON.stringify({ nodes: [
    { id: 'c-mara', kind: 'character', title: 'Mara Venn', aliases: ['Mara'] },
    { id: 'e1', kind: 'event', title: 'The wreck', summary: 'Mara sees a ship break on the reef.', chapter: 'Chapters/01 Arrival.md' },
  ], links: [{ from: 'c-mara', to: 'e1', kind: 'involves' }] }));
  // Ollama is not running here (port 9): unloading it fails fast and must not stop the picture.
  const { app, page } = await launch({ novel, width: 1500, height: 1000, settings: { comfyHost: comfy.base, ollamaHost: 'http://127.0.0.1:9' } });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Images', exact: true }).click();
    await expect(page.locator('[data-tour="images-status"]')).toContainText('Running: ComfyUI 0.44.0', { timeout: 20000 });
    await expect(page.locator('[data-tour="images-status"]')).toContainText('Juggernaut XL');
    // the model list for the style: what can be downloaded (never clicked here: no real downloads in tests)
    const models = page.locator('[data-tour="images-models"]');
    await models.locator('summary').click();
    await expect(models).toContainText('Juggernaut XL');
    await expect(models.getByRole('button', { name: /Download \(12\.2 GB\)/ })).toBeVisible();
    await expect(models.locator('.cast-row', { hasText: 'Z-Image Turbo (GGUF)' })).not.toContainText('add-on');
    await expect(models).not.toContainText('FLUX.1 [dev]');   // non-commercial, hidden when the book earns money
    const cast = page.locator('[data-tour="images-cast"]');
    await expect(cast).toContainText('Pip');
    await expect(cast).toContainText('under 18');
    await expect(cast.getByRole('button', { name: 'Paint portrait' })).toHaveCount(1);   // only Mara

    await cast.getByLabel('Extra details for Mara Venn').fill('holding a storm lantern');
    await cast.getByRole('button', { name: 'Paint portrait' }).click();
    const card = page.locator('.art-card');
    await expect(card).toHaveCount(1, { timeout: 30000 });
    await expect(card).toContainText('Mara Venn');
    await expect(card.locator('img')).toBeVisible();
    expect(comfy.calls.prompts).toHaveLength(1);
    const positive = Object.values(comfy.calls.prompts[0].prompt).find(n => n.class_type === 'CLIPTextEncode').inputs.text;
    expect(positive).toContain('30-year-old adult');
    expect(positive).toContain('storm lantern');
    expect(positive).not.toContain('Mara');
    await expect.poll(() => comfy.calls.frees.length).toBe(1);   // the card is emptied after the job

    const dir = path.join(novel, 'Art', 'Characters', 'Mara Venn');
    const png = fs.readdirSync(dir).find(f => f.endsWith('.png'));
    const side = JSON.parse(fs.readFileSync(path.join(dir, png.replace(/\.png$/, '.json')), 'utf8'));
    expect(side.model).toBe('juggernautXL_ragnarok.safetensors');
    expect(side.provenance).toBe('ai-generated');

    await card.getByRole('button', { name: 'Use as reference' }).click();
    await expect(card).toContainText('Reference');
    expect(fs.existsSync(path.join(dir, 'ref.png'))).toBe(true);

    // a story moment from the roadmap: landscape, the person described, never named
    await page.locator('[data-tour="images-moments"]').getByRole('button', { name: 'Paint this moment' }).click();
    await expect(page.locator('.art-card')).toHaveCount(2, { timeout: 30000 });
    const moment = Object.values(comfy.calls.prompts[1].prompt);
    expect(moment.find(n => n.class_type === 'CLIPTextEncode').inputs.text).not.toContain('Mara');
    const latent = moment.find(n => n.class_type === 'EmptyLatentImage').inputs;
    expect(latent.width).toBeGreaterThan(latent.height);
    expect(fs.readdirSync(path.join(novel, 'Art', 'Chapters', '01 Arrival')).some(f => f.endsWith('.png'))).toBe(true);
  } finally { await app.close(); await comfy.close(); }
});

test('images: a model whose ComfyUI add-on is missing says so and offers no download (ADR 071)', async () => {
  const comfy = await fakeComfy({ models: { checkpoints: ['juggernautXL_ragnarok.safetensors'] } });   // the fake has the GGUF add-on only when it is given gguf models
  const { app, page } = await launch({ novel: tempNovel(), width: 1500, height: 1000, settings: { comfyHost: comfy.base, ollamaHost: 'http://127.0.0.1:9' } });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Images', exact: true }).click();
    const models = page.locator('[data-tour="images-models"]');
    await models.locator('summary').click();
    const row = models.locator('.cast-row', { hasText: 'Z-Image Turbo (GGUF)' });
    await expect(row).toContainText('Inkwright does not install it for you');
    await expect(row.getByRole('link', { name: 'ComfyUI-GGUF' })).toHaveAttribute('href', 'https://github.com/city96/ComfyUI-GGUF');
    await expect(row.getByRole('button')).toHaveCount(0);
  } finally { await app.close(); await comfy.close(); }
});

test('images: a picture from Studio is painted with clothes on by a model that reads pictures (ADR 119)', async () => {
  const comfy = await fakeComfy({ models: { diffusion_models: ['flux-2-klein-4b.safetensors'], text_encoders: ['qwen3_4b_fp8_scaled.safetensors'], vae: ['flux2-vae.safetensors'] },
    nodes: ['EmptyFlux2LatentImage', 'RandomNoise', 'KSamplerSelect', 'Flux2Scheduler', 'CFGGuider', 'SamplerCustomAdvanced', 'PreviewImage', 'ImageScaleToTotalPixels', 'VAEEncode', 'ReferenceLatent', 'UNETLoader', 'CLIPLoader', 'VAELoader', 'CLIPTextEncode', 'VAEDecode', 'LoadImage'] });
  const novel = tempNovel(), dir = path.join(novel, 'Art', 'Characters', 'Mara');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(novel, '.margin'), { recursive: true });
  fs.writeFileSync(path.join(novel, '.margin', 'setup.json'), JSON.stringify({ title: 'T', lists: { characters: [{ name: 'Mara', fields: { age: '30', look: 'tall, dark hair' } }] } }));
  fs.writeFileSync(path.join(dir, 'Studio front.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
  fs.writeFileSync(path.join(dir, 'Studio front.json'), JSON.stringify({ version: 1, kind: 'studio', character: 'Mara', title: 'Front', shot: 'front', created: '2026-12-23T00:00:00Z' }));
  const { app, page } = await launch({ novel, width: 1500, height: 1000, settings: { comfyHost: comfy.base, ollamaHost: 'http://127.0.0.1:9' } });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Images', exact: true }).click();
    const card = page.locator('.art-card', { hasText: 'photographed in Studio' });
    await card.getByRole('button', { name: 'Paint it…' }).click();
    await card.getByLabel('Clothes').fill('a dark leather coat');
    await card.getByRole('button', { name: 'Paint', exact: true }).click();
    await expect(page.locator('.art-card')).toHaveCount(2, { timeout: 30000 });
    expect(comfy.calls.uploads).toHaveLength(1);
    expect(JSON.stringify(comfy.calls.prompts[0].prompt)).toContain('Fully dressed in a dark leather coat');
    await expect(page.locator('.art-card').first()).toContainText('flux-2-klein');
  } finally { await app.close(); await comfy.close(); }
});

test('images: the gallery loads a picture when it is looked at, not all at once (ADR 126)', async () => {
  const novel = tempNovel(), dir = path.join(novel, 'Art', 'Moments');
  fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < 60; i++) {
    fs.copyFileSync('resources/icon.png', path.join(dir, `Night (${i}).png`));
    fs.writeFileSync(path.join(dir, `Night (${i}).json`), JSON.stringify({ version: 1, kind: 'moment', title: `Night ${i}`, model: 'test', created: new Date(1.7e12 - i * 1e6).toISOString() }));
  }
  const { app, page } = await launch({ novel, width: 1500, height: 900, settings: { comfyHost: 'http://127.0.0.1:9', ollamaHost: 'http://127.0.0.1:9' } });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Images', exact: true }).click();
    const pictures = page.locator('.art-card img'), wide = i => pictures.nth(i).evaluate(el => /** @type {HTMLImageElement} */ (el).naturalWidth);
    await expect(pictures).toHaveCount(60);
    await pictures.first().scrollIntoViewIfNeeded();
    await expect.poll(() => wide(0)).toBeGreaterThan(0);
    expect(await wide(59)).toBe(0);
    await pictures.last().scrollIntoViewIfNeeded();
    await expect.poll(() => wide(59)).toBeGreaterThan(0);
  } finally { await app.close(); }
});
