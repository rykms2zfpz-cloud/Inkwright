// M8 "done when" (HANDOFF Part 7.2): the fake-ComfyUI end-to-end test passes. The Images view finds the (fake)
// ComfyUI, refuses a minor, paints an adult's portrait through the GPU queue, saves it with a sidecar, and makes it
// the character's reference.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';
import { fakeComfy } from '../fakes/comfy.mjs';

test('images: find ComfyUI, refuse a minor, paint a portrait, keep it as the reference', async () => {
  const comfy = await fakeComfy({ models: { checkpoints: ['juggernautXL_ragnarok.safetensors'] } });
  const novel = tempNovel();
  fs.mkdirSync(path.join(novel, '.margin'), { recursive: true });
  fs.writeFileSync(path.join(novel, '.margin', 'setup.json'), JSON.stringify({ title: 'T', lists: { characters: [
    { name: 'Mara Venn', fields: { age: '30', look: 'tall, dark hair tied back, oilskin coat' } },
    { name: 'Pip', fields: { age: '12', look: 'freckles' } },
  ] } }));
  // Ollama is not running here (port 9): unloading it fails fast and must not stop the picture.
  const { app, page } = await launch({ novel, width: 1500, height: 1000, settings: { comfyHost: comfy.base, ollamaHost: 'http://127.0.0.1:9' } });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Images', exact: true }).click();
    await expect(page.locator('[data-tour="images-status"]')).toContainText('Running: ComfyUI 0.44.0', { timeout: 20000 });
    await expect(page.locator('[data-tour="images-status"]')).toContainText('Juggernaut XL');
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
  } finally { await app.close(); await comfy.close(); }
});
