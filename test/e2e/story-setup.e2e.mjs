// Story Setup Wizard (ADR 057, PR A7): open from the Planner of a new novel, pick genres and a size, close with Esc,
// and Resume lands on the same step with the same picks. Not the onboarding wizard (that is wizard.e2e.mjs).
import { test, expect } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { launch } from './app.mjs';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

/** A new novel: no chapters yet, so the Planner offers the setup. */
function emptyNovel() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-e2e-new-'));
  fs.mkdirSync(path.join(dir, 'Chapters'), { recursive: true });
  return dir;
}

test('story setup: LitRPG + Tower climbing, a long serial, Esc, then Resume on the same step with the same picks', async () => {
  const novel = emptyNovel();
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  const card = (/** @type {import('@playwright/test').Locator} */ where, /** @type {string} */ name) => where.locator('.setup-card', { has: page.locator('b', { hasText: new RegExp(`^${name}$`) }) });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Set up my story (recommended)' }).click();
    const sheet = page.getByRole('dialog', { name: 'Story setup' });
    await expect(sheet.getByRole('heading', { name: 'How do you want to set up this story?' })).toBeFocused();
    await sheet.getByRole('button', { name: 'Guided setup (recommended)' }).click();
    await expect(sheet.getByRole('heading', { name: /What kind of story is it/ })).toBeFocused();

    const genres = sheet.getByRole('group', { name: /Genres, up to 3/ });
    await card(genres, 'LitRPG').click();
    await card(genres, 'Tower climbing').click();
    await expect(sheet).toContainText('Main genre: LitRPG, with Tower climbing');
    // the size follows the main genre (LitRPG: about 2M words), and the author can change it
    const size = sheet.getByRole('radiogroup', { name: /Story size/ });
    await expect(card(size, 'Long serial')).toHaveAttribute('aria-checked', 'true');
    await card(size, 'Mega-serial').click();
    await card(size, 'Long serial').click();

    await sheet.getByRole('button', { name: 'Continue to Your System' }).click();
    await expect(sheet.getByRole('heading', { name: 'What kind of System does your world have?' })).toBeFocused();
    await expect(sheet.locator('.setup-card[aria-checked="true"]')).toHaveCount(1);          // the best card is pre-selected
    await expect(sheet.locator('.setup-card[aria-checked="true"] .badge.rec')).toHaveText('Recommended');
    await expect(sheet.getByRole('button', { name: 'Back to Genre and size' })).toBeVisible();

    // axe on the open sheet: no serious or critical issues
    await page.evaluate(() => document.documentElement.classList.remove('mica'));
    await page.evaluate(AXE);
    const found = await page.evaluate(() => window.axe.run('.setup-sheet', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
      .then(r => r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]?.target}`)));
    expect(found).toEqual([]);
    await page.screenshot({ path: 'test-results/story-setup-system.png' });

    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    const file = path.join(novel, '.margin', 'inkwright', 'blueprint.json');
    await expect.poll(() => fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8')).step).toBe('step.system');
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(saved.genres.map((/** @type {any} */ g) => g.fromTemplate.id)).toEqual(['genre.litrpg', 'genre.tower']);
    expect(saved.length.tier).toBe('length.serial');
    expect(fs.existsSync(path.join(novel, '.margin', 'setup.json')) && JSON.parse(fs.readFileSync(path.join(novel, '.margin', 'setup.json'), 'utf8')).genres).toBeFalsy();

    await page.getByRole('button', { name: 'Resume story setup' }).click();
    await expect(sheet.getByRole('heading', { name: 'What kind of System does your world have?' })).toBeVisible();
    await sheet.getByRole('button', { name: 'Back to Genre and size' }).click();
    await expect(card(genres, 'LitRPG')).toHaveAttribute('aria-checked', 'true');
    await expect(card(genres, 'Tower climbing')).toHaveAttribute('aria-checked', 'true');
    await expect(card(size, 'Long serial')).toHaveAttribute('aria-checked', 'true');
  } finally { await app.close(); }
});

test('story setup: keyboard only, number keys pick and Enter continues; Quick start goes straight to the review', async () => {
  const { app, page } = await launch({ novel: emptyNovel(), width: 1600, height: 1000 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Set up my story (recommended)' }).click();
    const sheet = page.getByRole('dialog', { name: 'Story setup' });
    await sheet.getByRole('button', { name: 'Quick start: genre and size only' }).click();
    await expect(sheet).toContainText('Step 2 of 3');
    await page.keyboard.press('Tab');                                   // from the heading into the genre cards
    await page.keyboard.press('1');
    await expect(sheet.locator('.setup-cards').first().locator('.setup-card[aria-checked="true"]')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(sheet.getByRole('heading', { name: 'Ready to start planning?' })).toBeFocused();
    await expect(sheet.locator('.setup-review dl')).toContainText('Genres');
    await expect(sheet.getByRole('button', { name: 'Start planning' })).toBeVisible();
  } finally { await app.close(); }
});
