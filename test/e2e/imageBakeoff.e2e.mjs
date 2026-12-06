// Image bake-off (ADR 027) through the fake ComfyUI: two painterly models paint the same picture twice, the author
// judges blind pairs, the standings appear with the names, and the winner goes first for the style.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';
import { fakeComfy } from '../fakes/comfy.mjs';

test('image bake-off: paint, judge blind pairs, see the standings, use the winner first', async () => {
  const comfy = await fakeComfy({ models: { checkpoints: ['juggernautXL_ragnarok.safetensors'], gguf: ['z_image_turbo-Q8_0.gguf'],
    text_encoders: ['qwen3_4b_fp8_scaled.safetensors'], vae: ['flux_ae.safetensors', 'sdxl_vae_fp16_fix.safetensors'] } });
  const novel = tempNovel();
  const { app, page, userData } = await launch({ novel, width: 1500, height: 1000, settings: { comfyHost: comfy.base, ollamaHost: 'http://127.0.0.1:9' } });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Images', exact: true }).click();
    const box = page.locator('[data-tour="images-bakeoff"]');
    await expect(box.getByLabel('Z-Image Turbo (GGUF)')).toBeChecked({ timeout: 20000 });
    await expect(box.getByLabel('Juggernaut XL')).toBeChecked();
    await box.getByLabel('Bake-off picture').selectOption('lighthouse');
    await box.getByRole('button', { name: 'Start the image bake-off' }).click();

    for (let i = 1; i <= 2; i++) {
      await expect(box).toContainText(`Pair ${i} of 2`, { timeout: 30000 });
      await expect(box.getByAltText('Picture A')).toBeVisible();
      await expect(box.getByAltText('Picture B')).toBeVisible();
      await expect(box).not.toContainText('Juggernaut');   // blind
      // the test peeks at the run file (the author can't) to always vote for Juggernaut XL
      const dir = path.join(userData, 'image-bakeoff');
      const run = JSON.parse(fs.readFileSync(path.join(dir, fs.readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'elo.json')[0]), 'utf8'));
      const pair = run.pairs[i - 1];
      const side = run.entries.find(e => e.id === pair.a).model === 'juggernaut-xl' ? 'A' : 'B';
      await box.getByRole('button', { name: `${side} is better` }).click();
    }
    await expect(box.locator('.bakeoff-result')).toContainText('Seconds per picture');
    await expect(box.locator('.bakeoff-result')).toContainText('Juggernaut XL');
    expect(comfy.calls.prompts).toHaveLength(4);
    const seeds = comfy.calls.prompts.map(p => Object.values(p.prompt).find(n => n.class_type === 'KSampler').inputs.seed);
    expect(seeds[0]).toBe(seeds[2]);   // the same seeds for both models
    expect(fs.readdirSync(path.join(novel))).not.toContain('Art');   // test pictures stay in the profile

    await box.getByRole('button', { name: 'Use Juggernaut XL first for this style' }).click();
    await expect(box.locator('.tag', { hasText: 'goes first' })).toBeVisible();
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).imageModels?.painterly).toBe('juggernaut-xl');
    // the Images view now uses the winner for painterly pictures
    await expect(page.locator('[data-tour="images-status"]')).toContainText('Uses Juggernaut XL');
  } finally { await app.close(); await comfy.close(); }
});
