// M10 clips (ADR 022): from a portrait Inkwright painted, make a clip now and queue another; the fake ComfyUI
// answers the Wan 2.2 workflow with an MP4, which lands in Art/Clips with a sidecar and shows as a video.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';
import { fakeComfy, PNG } from '../fakes/comfy.mjs';

const WAN = {
  checkpoints: ['juggernautXL_ragnarok.safetensors'],
  diffusion_models: ['wan2.2_i2v_high_noise_14B_fp8_scaled.safetensors', 'wan2.2_i2v_low_noise_14B_fp8_scaled.safetensors'],
  loras: ['wan2.2_i2v_lightx2v_4steps_lora_v1_high_noise.safetensors', 'wan2.2_i2v_lightx2v_4steps_lora_v1_low_noise.safetensors'],
  text_encoders: ['umt5_xxl_fp8_e4m3fn_scaled.safetensors'], vae: ['wan_2.1_vae.safetensors', 'sdxl_vae_fp16_fix.safetensors'],
};

test('clips: a portrait becomes a clip now, another waits in the queue and is made later; names never reach ComfyUI', async () => {
  const comfy = await fakeComfy({ models: WAN, video: true });
  const novel = tempNovel();
  fs.mkdirSync(path.join(novel, '.margin'), { recursive: true });
  fs.writeFileSync(path.join(novel, '.margin', 'setup.json'), JSON.stringify({ title: 'T', lists: { characters: [{ name: 'Mara Venn', fields: { age: '30', look: 'tall, dark hair' } }] } }));
  const dir = path.join(novel, 'Art', 'Characters', 'Mara Venn');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '2026-12-06 seed 7.png'), PNG);
  fs.writeFileSync(path.join(dir, '2026-12-06 seed 7.json'), JSON.stringify({ version: 1, kind: 'portrait', character: 'Mara Venn', model: 'm', license: 'x', created: '2026-12-06T10:00:00Z', pixels: { width: 832, height: 1216 } }));
  const { app, page } = await launch({ novel, width: 1500, height: 1000, settings: { comfyHost: comfy.base, ollamaHost: 'http://127.0.0.1:9' } });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Images', exact: true }).click();
    const clips = page.locator('[data-tour="images-clips"]');
    await expect(clips.getByLabel('Picture for the clip')).toContainText('Mara Venn');
    await expect(clips).not.toContainText('can’t make clips yet');

    // refused wording never reaches ComfyUI
    await clips.getByLabel('What moves in the clip').fill('she undresses');
    await clips.getByRole('button', { name: 'Make the clip now' }).click();
    await expect(page.locator('.job-dock, .toast').first()).toContainText(/safe-for-work/, { timeout: 15000 });
    expect(comfy.calls.prompts).toHaveLength(0);

    await clips.getByLabel('What moves in the clip').fill('Mara turns toward the sea, the camera pushes in');
    await clips.getByRole('button', { name: 'Make the clip now' }).click();
    await expect(clips.locator('video')).toHaveCount(1, { timeout: 30000 });
    expect(comfy.calls.prompts).toHaveLength(1);
    expect(JSON.stringify(comfy.calls.prompts[0].prompt)).not.toMatch(/Mara/);

    // a second one waits in the queue until "Make 1 queued clip"
    await clips.getByLabel('What moves in the clip').fill('the lantern swings');
    await clips.getByLabel('Clip length').selectOption('3');
    await clips.getByRole('button', { name: 'Add to the queue' }).click();
    await expect(clips.locator('.clip-queue')).toContainText('waiting');
    await clips.getByRole('button', { name: 'Make 1 queued clip' }).click();
    await expect(clips.locator('video')).toHaveCount(2, { timeout: 30000 });
    await expect(clips.locator('.clip-queue')).toContainText('done');
    const files = fs.readdirSync(path.join(novel, 'Art', 'Clips'));
    expect(files.filter(f => f.endsWith('.mp4'))).toHaveLength(2);
    expect(files.filter(f => f.endsWith('.json'))).toHaveLength(2);
  } finally { await app.close(); await comfy.close(); }
});
