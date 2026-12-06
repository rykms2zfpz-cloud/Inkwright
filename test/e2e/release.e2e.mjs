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

    // 3 chapters written, none posted: a tier 5 ahead can't be kept
    await page.getByRole('button', { name: 'Patreon & buffer' }).click();
    const health = page.locator('[data-tour="release-health"]');
    await expect(health).toContainText('Running low');
    await page.getByRole('button', { name: 'Add a tier' }).click();
    await expect(health).toContainText('Promise broken');
    await expect(health).toContainText('Tier 1 is promised 5 chapters ahead, but only 3 are written');
    await page.getByLabel('Tier 1 chapters ahead').fill('2');
    await expect(health).toContainText('Running low');
    await expect(page.locator('[data-tour="release-tiers"]')).toContainText('Should be on Patreon now: 01 Arrival, 02 The Ledger');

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
