// A model download runs next to the main work (ADR 032): planning is not blocked by it.
import { test, expect } from '@playwright/test';
import { launch } from './app.mjs';

test('while a model download runs, the planner still answers; both show in the status bar', async () => {
  const { app, page } = await launch({ width: 1600, height: 950 });
  try {
    // an 8 GB download started in the setup, still running
    await app.evaluate(() => {
      const t = /** @type {any} */ (globalThis).inkwrightTest;
      t.jobs.start('download', (/** @type {any} */ job) => new Promise(() => { job.setStage('Downloading mistral-nemo'); job.progress = 0.4; job.changed(true); }));
    });
    await expect(page.locator('.statusbar .job')).toContainText('Downloading mistral-nemo');

    await page.getByRole('button', { name: 'New novel', exact: true }).click();
    await page.getByRole('button', { name: 'Create and start planning' }).click();
    await page.locator('.planner textarea').first().fill('A lighthouse keeper finds a letter from herself.');
    await expect(page.getByRole('button', { name: 'Answer', exact: true })).toBeEnabled();
    await expect(page.getByText('Waiting for another task')).toHaveCount(0);

    // a second main job would still have to wait, and the planner says why
    await app.evaluate(() => {
      const t = /** @type {any} */ (globalThis).inkwrightTest;
      t.jobs.start('image', (/** @type {any} */ job) => new Promise(() => { job.setStage('Painting a portrait'); job.changed(true); }));
    });
    await expect(page.getByRole('button', { name: 'Answer', exact: true })).toBeDisabled();
    await expect(page.getByText('Waiting for another task to finish: Painting a portrait')).toBeVisible();
    await expect(page.locator('.statusbar .job')).toHaveCount(2);
  } finally { await app.close(); }
});
