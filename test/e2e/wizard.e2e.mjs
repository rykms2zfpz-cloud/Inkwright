import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch } from './app.mjs';

test('fresh profile: the setup wizard appears; skipping every step lands in a working Library', async () => {
  const { app, page, userData } = await launch({ settings: { onboarded: false } });
  try {
    const wiz = page.getByRole('dialog', { name: 'Set up Inkwright' });
    await expect(wiz).toBeVisible();
    await expect(wiz).toContainText('Step 1 of 4');
    for (const n of [2, 3, 4]) {
      await wiz.getByRole('button', { name: 'Skip this step' }).click();
      await expect(wiz).toContainText(`Step ${n} of 4`);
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

test('the PC step shows what was found and a model suggestion', async () => {
  const { app, page } = await launch({ settings: { onboarded: false } });
  try {
    const wiz = page.getByRole('dialog', { name: 'Set up Inkwright' });
    await wiz.getByRole('button', { name: 'Next' }).click();
    await expect(wiz).toContainText('Your PC');
    await expect(wiz).toContainText(/GB of memory/);
    await wiz.getByRole('button', { name: 'Next' }).click();
    await expect(wiz).toContainText(/Suggested writer model/);
    await expect(wiz).toContainText(/mistral-nemo|llama3\.1/);
  } finally { await app.close(); }
});
