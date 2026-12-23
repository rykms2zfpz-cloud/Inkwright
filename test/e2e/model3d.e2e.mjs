// 3D models (ADR 124): describe a thing, the fake ComfyUI paints it and answers the TRELLIS.2 workflow with a small model,
// which is saved in Art/3D and can be turned around in the page.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { launch, tempNovel } from './app.mjs';
import { fakeComfy } from '../fakes/comfy.mjs';
const art = createRequire(import.meta.url)('../../electron/comfy/art.cjs');

const nodes = art.templates().find(t => t.id === 'model-trellis2').nodes;
const TRELLIS = { checkpoints: ['juggernautXL_ragnarok.safetensors'], diffusion_models: ['trellis_2_int8_convrot.safetensors'], vae: ['trellis_2_shape_vae_bf16.safetensors', 'trellis_2_texture_vae_bf16.safetensors', 'sdxl_vae_fp16_fix.safetensors'],
  clip_vision: ['dino_v3_vit_l.safetensors'], background_removal: ['birefnet.safetensors'] };

test('a described thing becomes a 3D model that can be looked at; refused wording never reaches ComfyUI', async () => {
  const comfy = await fakeComfy({ models: TRELLIS, nodes }), novel = tempNovel();
  const { app, page } = await launch({ novel, width: 1500, height: 1000, settings: { comfyHost: comfy.base, ollamaHost: 'http://127.0.0.1:9' } });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Images', exact: true }).click();
    const box = page.locator('[data-tour="images-models3d"]');
    await expect(box).not.toContainText('This needs the free model');

    await box.getByLabel('What should it be?').fill('a nude statue');
    await box.getByRole('button', { name: 'Make a 3D model' }).click();
    await expect(page.locator('.job-dock, .toast').first()).toContainText(/safe-for-work/, { timeout: 15000 });
    expect(comfy.calls.prompts).toHaveLength(0);

    await box.getByLabel('What should it be?').fill('a curved ram horn');
    await box.getByRole('button', { name: 'Make a 3D model' }).click();
    const made = box.getByRole('list', { name: 'Your 3D models' }).getByRole('listitem');
    await expect(made).toContainText('a curved ram horn', { timeout: 30000 });
    expect(comfy.calls.prompts).toHaveLength(2);   // the picture, then the model
    expect(fs.readdirSync(path.join(novel, 'Art', '3D')).filter(f => f.endsWith('.glb'))).toEqual(['a curved ram horn.glb']);

    await made.getByRole('button', { name: 'Look at it' }).click();
    const view = made.getByRole('img', { name: /a curved ram horn in 3D/ });
    await expect(view).toHaveAttribute('aria-busy', 'false');
    await view.press('ArrowLeft');
    await expect(made).not.toContainText('can’t be shown');

    // the painted picture can be used again
    await box.getByRole('button', { name: 'Make it 3D' }).click();
    await expect(box.getByRole('list', { name: 'Your 3D models' }).getByRole('listitem')).toHaveCount(2, { timeout: 30000 });
    expect(comfy.calls.prompts).toHaveLength(3);
  } finally { await app.close(); await comfy.close(); }
});

test('without TRELLIS.2 the section offers the download and nothing is painted', async () => {
  const comfy = await fakeComfy({ models: { ...TRELLIS, diffusion_models: [] }, nodes }), novel = tempNovel();
  const { app, page } = await launch({ novel, width: 1500, height: 1000, settings: { comfyHost: comfy.base, ollamaHost: 'http://127.0.0.1:9' } });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Images', exact: true }).click();
    const box = page.locator('[data-tour="images-models3d"]');
    await expect(box.getByRole('button', { name: 'Download (9 GB)' })).toBeEnabled();
    await box.getByLabel('What should it be?').fill('a curved ram horn');
    await expect(box.getByRole('button', { name: 'Make a 3D model' })).toBeDisabled();
    expect(comfy.calls.prompts).toHaveLength(0);
  } finally { await app.close(); await comfy.close(); }
});
