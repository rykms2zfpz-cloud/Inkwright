// M10 publishing v2: Patreon tiers and buffer health, the stats import, the Stub Planner and the compliance helper,
// driven through the Publish view on a throwaway novel. Nothing is posted anywhere.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

test('publishing v2: a Patreon tier breaks the buffer, the Stub Planner plans the takedown, stats compare release days, rules show explicit chapters', async () => {
  const novel = tempNovel();
  const { app, page } = await launch({ novel, width: 1500, height: 1000 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Publish', exact: true }).click();

    // a hint above two chapters a day
    const perDay = page.getByLabel('Chapters per release day'), hint = page.getByText('at most two a day');
    await perDay.fill('2'); await expect(perDay).toHaveValue('2'); await expect(hint).toHaveCount(0);
    await perDay.fill('3'); await expect(hint).toBeVisible();
    await perDay.fill('1'); await expect(hint).toHaveCount(0);

    // a suggested time beside each date, until one of the hours is empty (T11)
    const times = page.locator('.chapters-table td:nth-child(3)'), buffer = page.locator('.statusbar .buffer');
    await expect(times.first()).toHaveText(/\d\d:\d\d( [AP]M)?$/);
    await page.screenshot({ path: 'test-results/release-times.png' });
    await page.getByLabel('Latest time').fill(''); await expect(times.first()).not.toHaveText(/:/);
    await page.getByLabel('Latest time').fill('21:00'); await expect(times.first()).toHaveText(/\d\d:\d\d( [AP]M)?$/);
    await expect(buffer).toHaveCount(0);

    // 3 chapters written, none posted: a tier 5 ahead can't be kept
    await page.getByRole('button', { name: 'Patreon & buffer' }).click();
    const health = page.locator('[data-tour="release-health"]');
    await expect(health).toContainText('Running low');
    await page.getByRole('button', { name: 'Add a tier' }).click();
    await expect(health).toContainText('Promise broken');
    await expect(health).toContainText('Tier 1 is promised 5 chapters ahead, but only 3 are written');
    await expect(buffer).toHaveText(/^⚠ Buffer 3 · next /);
    await page.getByLabel('Tier 1 chapters ahead').fill('2');
    await expect(health).toContainText('Running low');
    await expect(page.locator('[data-tour="release-tiers"]')).toContainText('Should be on Patreon now: 01 Arrival, 02 The Ledger');

    // the texts to paste (ADR 141)
    const texts = page.getByRole('group', { name: 'Texts to paste' });
    await expect(texts.locator('blockquote')).toHaveCount(2);
    await expect(texts).toContainText('Patrons are 2 chapters ahead of the public release.');
    await expect(texts).toContainText('“Low Tide” is up for Tier 1.');
    await texts.getByRole('button', { name: /^Copy: For Tier 1/ }).click();
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toMatch(/^“Low Tide” is up for Tier 1\. You are 2 chapters ahead/);

    await page.screenshot({ path: 'test-results/release-texts.png' });
    // the stats import (the file dialog is answered by the test)
    const csv = path.join(os.tmpdir(), `inkwright-stats-${Date.now()}.csv`);
    fs.writeFileSync(csv, 'Date,Views\n2027-01-01,400\n2027-01-02,100\n');
    await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, csv);
    await page.getByRole('button', { name: 'Import stats (CSV)…' }).click();
    await expect(page.locator('.stats-result')).toContainText('No release days in this file (2 days read)');
    await expect(page.locator('.stats-result .bars span')).toHaveCount(2);

    // Stub Planner: chapters 1–3, 40% sample keeps the first chapter, the rest come down; terms from the enrollment date
    await page.getByRole('button', { name: 'Kindle exclusivity' }).click();
    const stub = page.locator('[data-tour="stub-planner"]');
    await expect(stub).toContainText('names no share you may keep free');
    await stub.getByLabel('Sample share').fill('40');
    await expect(stub).toContainText('1chapters stay up');
    await expect(stub).toContainText('Take down: 02 The Ledger to 03 Low Tide');
    await stub.getByLabel('KDP Select enrollment date').fill('2027-03-01');
    await expect(stub.locator('table tbody tr')).toHaveCount(4);
    await expect(stub.locator('blockquote.notice')).toContainText('exclusive to Kindle');

    // mark a chapter explicit, then the rules card counts it
    await page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    const row = page.locator('.files .file-row', { hasText: 'Low Tide' }).first();
    await row.hover();
    await row.getByTitle('Mark as explicit (never sent to Claude)').click();
    await page.locator('.nav').getByRole('button', { name: 'Publish', exact: true }).click();
    await page.getByRole('button', { name: 'AI disclosure & rules' }).click();
    const rules = page.locator('[data-tour="compliance"]');
    await expect(rules).toContainText('1explicit chapters');
    await expect(rules).toContainText('Sexual content may not be the core of the story');
    await rules.locator('summary').click();
    await expect(rules).toContainText('Amazon KDP');
    // nothing was written into the chapters
    expect(fs.readdirSync(path.join(novel, 'Chapters'))).toHaveLength(3);
  } finally { await app.close(); }
});
