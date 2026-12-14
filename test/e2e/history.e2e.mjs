// Story memory part 2 (ADR 040): History compares two versions of a chapter side by side.
// The versions are made before start with the same storage code the app uses (no AI runs here).
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { launch, tempNovel } from './app.mjs';
const require = createRequire(import.meta.url);
const { Novel } = require('../../electron/core/novel.cjs');

test('History: compare a version with the one before and with the text now, side by side', async () => {
  const dir = tempNovel();
  const n = new Novel(dir);
  const rel = 'Chapters/01 Arrival.md';
  n.write(rel, '# Arrival\n\nTobin walked to the harbour.\n\nThe gulls were loud.\n', 'edit', 'Edited in Inkwright');
  n.write(rel, '# Arrival\n\nTomas walked to the harbour.\n\nThe gulls were loud.\n', 'claude', 'Revised by Claude', { provenance: { model: 'claude', kind: 'ai-edited' } });
  n.write(rel, '# Arrival\n\nTomas walked to the harbour.\n\nThe gulls were loud.\n\nA bell rang.\n', 'edit', 'Edited in Inkwright', { baseHash: undefined });
  const { app, page } = await launch({ novel: dir, width: 1600, height: 1000 });
  try {
    await page.locator('.files .file', { hasText: 'Arrival' }).first().click();
    await page.getByRole('tab', { name: 'History' }).or(page.getByRole('button', { name: 'History' })).first().click();
    await page.locator('.hist-item', { hasText: 'Revised by Claude' }).click();
    const dlg = page.locator('[data-tour="history-compare"]');
    await dlg.getByRole('button', { name: 'Compare with the version before' }).click();
    const grid = dlg.getByRole('table', { name: 'Two versions side by side' });
    await expect(grid.locator('del')).toHaveText('Tobin');
    await expect(grid.locator('ins')).toHaveText('Tomas');
    await expect(dlg).toContainText('+1 / −1 words');

    await dlg.getByRole('button', { name: 'Compare with the text now' }).click();
    await expect(grid.locator('.vc-added')).toContainText('A bell rang.');
    await expect(grid.locator('.vc-head')).toContainText('Now');

    await dlg.getByRole('button', { name: 'Just this version' }).click();
    await expect(dlg.locator('pre')).toContainText('Tomas walked');
  } finally { await app.close(); }
});

test('History › Merge: a paragraph changed on both sides is settled in the Merge window (ADR 041)', async () => {
  const dir = tempNovel();
  const n = new Novel(dir);
  const rel = 'Chapters/01 Arrival.md';
  const base = '# Arrival\n\nOne.\n\nTwo.\n\nThree.\n';
  n.write(rel, base, 'edit', 'Edited in Inkwright');
  const { sha } = require('../../electron/core/novel.cjs');
  const fs = require('fs');
  fs.writeFileSync(n.abs(rel), base.replace('Two.', 'Two, changed in Margin.').replace('Three.', 'Three!'));
  try { n.write(rel, base.replace('Two.', 'Two, my edit.').replace('One.', 'One!'), 'edit', 'x', { baseHash: sha(base) }); } catch { /* FS_CONFLICT expected */ }
  const { app, page } = await launch({ novel: dir, width: 1600, height: 1000 });
  try {
    await page.locator('.files .file', { hasText: 'Arrival' }).first().click();
    await page.getByRole('tab', { name: 'History' }).or(page.getByRole('button', { name: 'History' })).first().click();
    await expect(page.locator('[data-tour="merge-open"]')).toContainText('one paragraph was changed on both sides');
    await page.locator('[data-tour="merge-open"]').getByRole('button', { name: 'Merge…' }).click();
    const dlg = page.getByRole('dialog', { name: 'Merge this chapter' });
    await expect(dlg.locator('.merge-conflict')).toHaveCount(1);
    await expect(dlg.locator('.merge-base')).toContainText('Two.');
    await dlg.getByLabel('Keep both (yours first)').check();
    await dlg.getByRole('button', { name: 'Save the merged chapter' }).click();
    await expect(dlg).toHaveCount(0);
    await expect(page.locator('[data-tour="merge-open"]')).toHaveCount(0);
    await expect.poll(() => fs.readFileSync(n.abs(rel), 'utf8')).toBe('# Arrival\n\nOne!\n\nTwo, my edit.\n\nTwo, changed in Margin.\n\nThree!\n');
    await expect(page.locator('.hist-item', { hasText: 'Merged by the author' })).toHaveCount(1);
  } finally { await app.close(); }
});
