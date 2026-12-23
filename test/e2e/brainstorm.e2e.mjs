// M5 (HANDOFF 2.2, acceptance scenario 9): 8 cards, number keys pick, Enter merges, the merge goes into the plan and
// the decision file keeps all cards and the selection. Runs on the tour's sample novel: every AI answer is recorded.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch } from './app.mjs';

async function openSamplePlan(page) {
  await page.keyboard.press('Control+K');
  await page.keyboard.type('Tour: Find');
  await page.keyboard.press('Enter');
  await expect(page.locator('.titlebar .tb-novel')).toHaveText('The Keeper’s Light');
  await page.locator('.tour-card').press('Escape');
  await page.locator('.nav button', { hasText: 'Plan' }).first().click();
  await expect(page.getByRole('heading', { name: /green lamp cost/ })).toBeVisible();
}

test('brainstorm: 8 cards, keys 5 and 6 pick, Enter merges, "Use this" puts the entry into the plan', async () => {
  const { app, page, userData } = await launch({ width: 1600, height: 1000 });
  const dir = path.join(userData, 'sample-novel', 'The Keeper’s Light');
  try {
    await openSamplePlan(page);
    await page.getByRole('button', { name: 'Brainstorm 8 ideas' }).click();
    const cards = page.locator('.bs-card:not(.skeleton)');
    await expect(cards).toHaveCount(8);
    await expect(cards.first().locator('.badge.claude')).toBeVisible();     // the source badge
    await page.locator('h2', { hasText: 'green lamp cost' }).click();       // focus away from any text box
    await page.keyboard.press('5');
    await page.keyboard.press('6');
    await expect(page.locator('.bs-card[aria-checked="true"]')).toHaveCount(2);
    await expect(page.locator('.bs-card').nth(4)).toContainText('Tidewarden');
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'test-results/brainstorm-cards.png' });
    await page.keyboard.press('Enter');

    const merged = page.getByRole('textbox', { name: 'Merged entry' });
    await expect(merged).toHaveValue(/Tidewarden's ledger/);
    await page.screenshot({ path: 'test-results/brainstorm-merged.png' });
    const file = JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'inkwright', 'brainstorm', 'world.json'), 'utf8'));
    expect(file.decisions[0].cards).toHaveLength(8);
    expect(file.decisions[0].picked).toHaveLength(2);

    await page.getByRole('button', { name: 'Use this' }).click();
    await expect(page.getByRole('heading', { name: /What can the green light do/ })).toBeVisible();
    const setup = JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'setup.json'), 'utf8'));
    expect(setup.values['world.power']).toMatch(/^Each time the green lamp is lit, a line is added to the Tidewarden's ledger/);
    // the old cards stay readable
    await page.getByText('Earlier brainstorms on this topic (1)').click();
    await page.locator('.bs-earlier details summary').click();
    await expect(page.locator('.bs-earlier li')).toHaveCount(8);
    await expect(page.locator('.bs-earlier')).toContainText('You kept: Each time the green lamp is lit');
  } finally { await app.close(); }
});

test('blind mode hides the source until after the merge; "You decide" picks for you', async () => {
  const { app, page } = await launch({ width: 1600, height: 1000 });
  try {
    await openSamplePlan(page);
    await page.getByLabel('Blind').check();
    await page.getByRole('button', { name: 'Brainstorm 8 ideas' }).click();
    await expect(page.locator('.bs-card:not(.skeleton)')).toHaveCount(8);
    await expect(page.locator('.bs-card .badge.claude')).toHaveCount(0);
    await page.getByRole('button', { name: 'You decide' }).click();
    await expect(page.getByRole('textbox', { name: 'Merged entry' })).toBeVisible();
    await expect(page.getByText(/You picked blind: card 5 by Claude, card 6 by Claude/)).toBeVisible();
  } finally { await app.close(); }
});

test('fast keys: 5, 6 and Enter right after each other keep both picks', async () => {
  const { app, page, userData } = await launch({ width: 1600, height: 1000 });
  const dir = path.join(userData, 'sample-novel', 'The Keeper’s Light');
  try {
    await openSamplePlan(page);
    await page.getByRole('button', { name: 'Brainstorm 8 ideas' }).click();
    await expect(page.locator('.bs-card:not(.skeleton)')).toHaveCount(8);
    await page.locator('h2', { hasText: 'green lamp cost' }).click();
    await page.keyboard.press('5');
    await page.keyboard.press('6');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('textbox', { name: 'Merged entry' })).toBeVisible();
    const file = JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'inkwright', 'brainstorm', 'world.json'), 'utf8'));
    expect(file.decisions[0].picked).toHaveLength(2);
  } finally { await app.close(); }
});

test('check against my rules: a conflict shows two fixes; picking one changes only that rule', async () => {
  const { app, page, userData } = await launch({ width: 1600, height: 1000 });
  const dir = path.join(userData, 'sample-novel', 'The Keeper’s Light');
  try {
    await openSamplePlan(page);
    await page.getByRole('button', { name: 'Brainstorm 8 ideas' }).click();
    await expect(page.locator('.bs-card:not(.skeleton)')).toHaveCount(8);
    await page.locator('h2', { hasText: 'green lamp cost' }).click();
    await page.keyboard.press('5');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Use this' }).click();
    await expect(page.getByRole('heading', { name: /What can the green light do/ })).toBeVisible();

    const box = page.locator('[data-tour="reconcile"]');
    const check = box.getByRole('button', { name: /Check against my rules \(1 new\)/ });
    await expect(check).toBeEnabled();
    const before = fs.readFileSync(path.join(dir, '.margin', 'setup.json'), 'utf8');
    await check.click();
    await expect(box.locator('.conflict')).toHaveCount(1);
    await expect(box).toContainText('Change the new idea');
    await expect(box).toContainText('Change the rule');
    expect(fs.readFileSync(path.join(dir, '.margin', 'setup.json'), 'utf8')).toBe(before);   // nothing changed yet
    await page.waitForTimeout(200);
    await page.screenshot({ path: 'test-results/reconcile.png' });

    await box.locator('.fix', { hasText: 'Change the rule' }).getByRole('button', { name: 'Use this fix' }).click();
    await expect(box).toContainText('The rule was changed.');
    const s = JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'setup.json'), 'utf8'));
    expect(s.lists.rules[0].fields.rule).toMatch(/lit the green lamp too, in secret/);
    expect(s.values['world.power']).toMatch(/^Each time the green lamp is lit/);      // the new idea is unchanged
    await expect(box.getByRole('button', { name: 'Check against my rules' })).toBeDisabled();   // nothing new left
  } finally { await app.close(); }
});
