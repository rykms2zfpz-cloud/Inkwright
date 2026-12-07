import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, FRESH_PC } from './app.mjs';

test('the last setup step recommends the tour first; skipped, the Library offers it until "Not now"', async () => {
  const { app, page, userData } = await launch({ settings: { onboarded: false, tourHint: true } });
  try {
    const wiz = page.getByRole('dialog', { name: 'Set up Inkwright' });
    for (let i = 0; i < 2; i++) await wiz.getByRole('button', { name: 'Skip this step' }).click();
    await expect(wiz).toContainText('Take the tour first (recommended)');
    await expect(wiz.getByRole('button', { name: 'Take the tour' })).toHaveClass(/primary/);
    await wiz.getByRole('button', { name: 'Skip this step' }).click();
    const offer = page.getByRole('region', { name: 'Tour' });
    await expect(offer).toContainText('New here? Take the tour.');
    await offer.getByRole('button', { name: 'Not now' }).click();
    await expect(offer).toBeHidden();
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).tourHint).toBe(false);
  } finally { await app.close(); }
});

test('fresh profile: the setup wizard appears; skipping every step lands in a working Library', async () => {
  const { app, page, userData } = await launch({ settings: { onboarded: false } });
  try {
    const wiz = page.getByRole('dialog', { name: 'Set up Inkwright' });
    await expect(wiz).toBeVisible();
    await expect(wiz).toContainText('Step 1 of 3');
    for (const n of [2, 3]) {
      await wiz.getByRole('button', { name: 'Skip this step' }).click();
      await expect(wiz).toContainText(`Step ${n} of 3`);
    }
    await wiz.getByRole('button', { name: 'Skip this step' }).click();
    await expect(wiz).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible();
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).onboarded).toBe(true);
  } finally { await app.close(); }
});

test('"Skip setup" on the first step ends the wizard at once', async () => {
  const { app, page } = await launch({ settings: { onboarded: false } });
  try {
    await page.getByRole('button', { name: 'Skip setup' }).click();
    await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible();
  } finally { await app.close(); }
});

test('first step: what is installed, what is missing, and installs one after another after one confirmation (ADR 030)', async () => {
  const { app, page } = await launch({ settings: { onboarded: false } });
  try {
    const wiz = page.getByRole('dialog', { name: 'Set up Inkwright' });
    await expect(wiz).toContainText('Your PC');
    await expect(wiz).toContainText('NVIDIA graphics card with 12 GB');
    await expect(wiz).toContainText('5 recommended parts are missing');
    await expect(wiz.getByText('Install Ollama first')).toBeVisible();          // the writer model waits for Ollama
    await expect(wiz.getByText('Install ComfyUI first')).toBeVisible();
    // installs go through a stand-in for winget; nothing is installed on the test PC
    await app.evaluate(() => { globalThis.inkwrightTest.setupRuns = []; globalThis.inkwrightTest.setupRunner = async (exe, args) => { globalThis.inkwrightTest.setupRuns.push(args[2]); await new Promise(r => setTimeout(r, 300)); return { code: 0, out: 'Successfully installed' }; }; });
    page.once('dialog', d => d.accept());
    await wiz.getByRole('button', { name: 'Install all recommended (3)' }).click();
    await expect.poll(() => app.evaluate(() => globalThis.inkwrightTest.setupRuns), { timeout: 20000 }).toEqual(['Ollama.Ollama', 'Anthropic.ClaudeCode', 'Comfy.ComfyUI-Desktop']);
    page.once('dialog', d => d.dismiss());                                         // "Cancel" installs nothing
    await wiz.getByRole('button', { name: 'Install Ollama' }).click();
    await page.waitForTimeout(500);
    expect(await app.evaluate(() => globalThis.inkwrightTest.setupRuns.length)).toBe(3);
  } finally { await app.close(); }
});

test('a ready PC says everything is ready', async () => {
  const ready = { ...FRESH_PC, ollama: { running: true, installed: true, models: ['qwen3:14b'] }, claude: { installed: true, loggedIn: true }, comfy: { installed: true, root: 'E:/ComfyUI', imageModels: ['Z-Image Turbo'] } };
  const { app, page } = await launch({ settings: { onboarded: false }, setupFacts: ready });
  try {
    const wiz = page.getByRole('dialog', { name: 'Set up Inkwright' });
    await expect(wiz).toContainText('Everything Inkwright works best with is ready.');
    await expect(wiz.getByRole('button', { name: /^Install/ })).toHaveCount(0);
  } finally { await app.close(); }
});
