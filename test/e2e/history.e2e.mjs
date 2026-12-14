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
