// M9 "done when" (HANDOFF Part 7.2, scenario 13): the cover studio paints text-free art through (fake) ComfyUI,
// shows KDP's sizes, previews the cover, exports a 1600 × 2560 eBook JPEG and a paperback PDF whose page is exactly
// the calculated wrap, and refuses art from a model whose license doesn't allow selling.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { launch, tempNovel } from './app.mjs';
import { fakeComfy, PNG } from '../fakes/comfy.mjs';
const require = createRequire(import.meta.url);
const ce = require('../../electron/core/coverExport.cjs');
const cover = require('../../electron/core/cover.cjs');

test('cover studio: paint art, see the KDP sizes, export the eBook JPEG and the paperback wrap, block a non-commercial model', async () => {
  const comfy = await fakeComfy({ models: { checkpoints: ['juggernautXL_ragnarok.safetensors'] } });
  const novel = tempNovel();
  fs.mkdirSync(path.join(novel, '.margin'), { recursive: true });
  fs.writeFileSync(path.join(novel, '.margin', 'book.json'), JSON.stringify({ title: 'The Keeper’s Light', author: 'T. L. Writer', trim: '6x9' }));
  // art someone made with FLUX.1 [dev] (non-commercial)
  fs.mkdirSync(path.join(novel, 'Art', 'Covers', 'Old'), { recursive: true });
  fs.writeFileSync(path.join(novel, 'Art', 'Covers', 'Old', 'flux.png'), PNG);
  fs.writeFileSync(path.join(novel, 'Art', 'Covers', 'Old', 'flux.json'), JSON.stringify({ kind: 'cover', modelId: 'flux1-dev', model: 'flux1-dev-fp8.safetensors', license: 'FLUX.1 [dev] Non-Commercial License', created: '2026-01-01' }));
  const { app, page } = await launch({ novel, width: 1500, height: 1000, settings: { comfyHost: comfy.base, ollamaHost: 'http://127.0.0.1:9' } });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Book', exact: true }).click();
    const studio = page.locator('.cover-studio');
    await expect(studio).toContainText('Cover studio');

    // the size for KDP: 6 × 9, 500 cream pages → 1.25 in spine, 13.5 × 9.25 in
    await studio.getByLabel('Page count').fill('500');
    await expect(studio.locator('.cover-dims')).toContainText('1.25 in');
    await expect(studio.locator('.cover-dims')).toContainText('13.5 in × 9.25 in');
    await expect(studio.locator('.cover-dims')).toContainText('4050 × 2775 px');

    // the license block
    await studio.getByLabel('Cover picture').selectOption('Art/Covers/Old/flux.png');
    await expect(studio.getByRole('alert')).toContainText('does not allow commercial use');
    await expect(studio.getByRole('button', { name: 'Export for KDP' })).toBeDisabled();

    // paint new art: no text in the prompt, tall, saved under Art/Covers/<book>/ and picked
    await studio.getByLabel('Cover art idea').fill('a lighthouse on a black cliff in a storm');
    await studio.getByRole('button', { name: 'Paint cover art' }).click();
    await expect(studio.getByLabel('Cover picture')).toHaveValue(/^Art\/Covers\/The Keeper’s Light\//, { timeout: 30000 });
    const wf = Object.values(comfy.calls.prompts[0].prompt);
    expect(wf.find(n => n.class_type === 'CLIPTextEncode').inputs.text).toMatch(/no text/i);
    const latent = wf.find(n => n.class_type === 'EmptyLatentImage').inputs;
    expect(latent.height / latent.width).toBeGreaterThan(1.5);
    await expect(studio.getByRole('alert')).toHaveCount(0);

    await studio.getByLabel('Tagline').fill('Every lamp has a keeper.');
    await studio.getByRole('button', { name: 'Show preview' }).click();
    await expect(studio.getByAltText('eBook cover preview')).toBeVisible({ timeout: 20000 });
    await expect(studio.getByAltText('The cover at Amazon thumbnail size')).toBeVisible();
    await expect(studio).toContainText('smaller than the 1600 × 2560 eBook cover');   // the fake art is 1 × 1 px

    await studio.getByRole('button', { name: 'Export for KDP' }).click();
    await expect(page.locator('.toast')).toContainText('Upload/Covers', { timeout: 30000 });
    const dir = path.join(novel, 'Upload', 'Covers');
    const files = fs.readdirSync(dir);
    const jpg = fs.readFileSync(path.join(dir, files.find(f => f.endsWith('.jpg'))));
    expect(ce.jpegSize(jpg)).toEqual({ width: 1600, height: 2560 });
    // the whole page was rendered, not just a screen's height stretched to 2560: the author's name (light text,
    // 120 px above the bottom) is really there
    const band = await app.evaluate(({ nativeImage }, file) => {
      const img = nativeImage.createFromPath(file);
      const { width } = img.getSize(), bmp = img.toBitmap();
      let bright = 0;
      for (let y = 2340; y < 2440; y += 2) for (let x = 300; x < 1300; x += 2) { const i = (y * width + x) * 4; if (bmp[i] + bmp[i + 1] + bmp[i + 2] > 600) bright++; }
      return bright;
    }, path.join(dir, files.find(f => f.endsWith('.jpg'))));
    expect(band).toBeGreaterThan(200);
    const pdf = fs.readFileSync(path.join(dir, files.find(f => f.endsWith('.pdf'))));
    const dims = cover.paperback({ trim: '6x9', pages: 500, paper: 'cream' });
    expect(ce.checkWrap(pdf, dims)).toEqual([]);
    expect(ce.pdfPageSize(pdf)).toEqual({ width: 13.5, height: 9.25, pages: 1 });
  } finally { await app.close(); await comfy.close(); }
});
