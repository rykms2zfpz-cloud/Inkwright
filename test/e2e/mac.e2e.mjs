// The Claude edition (ADR 172) in the real app: planning, writing, book and publishing are there, local AI is not, and the
// novel opens in the full Inkwright with everything in it.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

const MAC = { INKWRIGHT_EDITION: 'claude', INKWRIGHT_E2E_PLATFORM: 'darwin' };
const menu = (page, name) => page.locator('.nav').getByRole('button', { name, exact: true });

test('a novel planned and written in the Mac app opens in the full Inkwright with nothing missing', async () => {
  test.setTimeout(120000);
  const novel = tempNovel();
  const { app, page } = await launch({ novel, width: 1500, height: 950, env: MAC });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await expect(menu(page, 'Images')).toHaveCount(0);
    await expect(menu(page, 'Reference books')).toHaveCount(0);
    for (const p of ['Today', 'Plan', 'Story outline', 'Cast', 'Power system', 'Universe', 'Roadmap', 'Story graph', 'Write', 'Style & voice', 'Notes desk', 'Revise', 'Book', 'Publish']) {
      await menu(page, p).click();
      await expect(menu(page, p)).toHaveAttribute('aria-current', 'page');
      await page.waitForTimeout(400);
      await expect(page.locator('.main'), p).not.toContainText(/ComfyUI|KoboldCpp|Ollama|Blender|Voice Lab/);
    }
    await menu(page, 'Settings').click();
    await expect(page.locator('.settings')).not.toContainText(/ComfyUI|KoboldCpp|Ollama/);
    const refused = await page.evaluate(() => window.inkwright.invoke('ollama.pull', ['x']));
    expect(refused).toMatchObject({ ok: false, code: 'NOT_IN_EDITION' });

    // plan something and write something
    expect(await page.evaluate(() => window.inkwright.invoke('cast.newId', []).then(r => r.ok))).toBe(true);
    const card = await page.evaluate(async () => {
      const call = (/** @type {string} */ n, /** @type {any[]} */ ...a) => window.inkwright.invoke(n, a);
      const state = (await call('roadmap.state')).value;
      const map = { ...state.map, cards: [{ id: 'CARD-MAC', title: 'The Harbour Vote', synopsis: 'Mara wins by one vote.', order: 0 }] };
      return call('roadmap.save', map);
    });
    expect(card.error).toBeUndefined();
    await menu(page, 'Write').click();
    await page.locator('.files .file', { hasText: 'Arrival' }).first().click();
    await page.locator('.ProseMirror').click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type(' Written on the Mac.');
    await expect(page.locator('.titlebar .tb-save')).toHaveText('Saved');
    await page.keyboard.press('Meta+k');
    await expect(page.locator('.palette input')).toBeFocused();
    await page.keyboard.press('Escape');
    expect(errors).toEqual([]);
  } finally { await app.close(); }

  const full = await launch({ novel, width: 1500, height: 950, env: { INKWRIGHT_EDITION: 'full' } });
  try {
    await expect(menu(full.page, 'Images')).toHaveCount(1);
    const state = await full.page.evaluate(() => window.inkwright.invoke('roadmap.state', []));
    expect(state.value.map.cards.map(c => c.title)).toContain('The Harbour Vote');
    await full.page.locator('.files .file', { hasText: 'Arrival' }).first().click();
    await expect(full.page.locator('.ProseMirror')).toContainText('Written on the Mac.');
  } finally { await full.app.close(); }
  expect(fs.readFileSync(path.join(novel, 'Chapters', '01 Arrival.md'), 'utf8')).toContain('Written on the Mac.');
});

test('the first start asks for Claude only and offers no downloads', async () => {
  const { app, page } = await launch({ settings: { onboarded: false }, env: MAC });
  try {
    const w = page.getByRole('dialog', { name: 'Set up Inkwright' });
    await expect(w).toContainText('Sign in to Claude');
    await expect(w).toContainText('Step 1 of 2');
    await expect(w).not.toContainText(/Ollama|ComfyUI/);
    await w.getByRole('button', { name: 'Next' }).click();
    await expect(w.getByRole('button', { name: 'Create a novel' })).toBeVisible();
  } finally { await app.close(); }
});
