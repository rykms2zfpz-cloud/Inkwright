// The short messages at the bottom of the window: errors stay until they are closed, others leave by themselves.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import { createRequire } from 'node:module';
import { launch, tempNovel } from './app.mjs';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

test('an error stays next to later messages, the same one counts up, and the mouse holds a message', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1400, height: 900, settings: { theme: 'dark' } });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Story graph', exact: true }).click();
    const save = page.getByRole('button', { name: 'Save as Obsidian notes' });
    /** What the next presses of the button say. @param {string} error '' = it works */
    const next = error => app.evaluate((_e, m) => { /** @type {any} */ (globalThis).inkwrightTest.api['graph.export'] = async () => { if (m) throw new Error(m); return { notes: 7, folder: 'Story Notes', removed: 0 }; }; }, error);
    const toasts = page.locator('.toast');

    await next('The disk is full.');
    await save.click(); await save.click();
    await expect(page.getByRole('alert').filter({ hasText: 'The disk is full. (2)' })).toBeVisible();
    await next('');
    await save.click();
    await expect(toasts).toHaveCount(2);
    await expect(toasts.last()).toContainText('Saved 7 notes');
    await expect(toasts.last()).toHaveAttribute('role', 'status');
    for (const theme of ['dark', 'light', 'sepia']) {
      await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme);
      if (!await page.evaluate(() => !!(/** @type {any} */ (window).axe))) await page.evaluate(AXE);
      await toasts.last().hover();
      const found = await page.evaluate(() => /** @type {any} */ (window).axe.run('.toasts', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag22aa'] } }).then((/** @type {any} */ r) => r.violations.map((/** @type {any} */ v) => v.id)));
      expect(found, theme).toEqual([]);
    }
    await page.waitForTimeout(4200);
    await expect(toasts).toHaveCount(2);   // the mouse is on it
    await page.mouse.move(5, 300);
    await expect(toasts).toHaveCount(1, { timeout: 6000 });
    await page.waitForTimeout(4200);
    await expect(toasts).toContainText('The disk is full.');

    await next('The folder is gone.'); await save.click();
    await expect(toasts).toHaveCount(2);
    await toasts.first().click();   // a click anywhere closes one, as before
    await expect(toasts).toHaveCount(1);
    await page.getByRole('button', { name: 'Close this message' }).focus();
    await page.keyboard.press('Enter');
    await expect(toasts).toHaveCount(0);
  } finally { await app.close(); }
});
