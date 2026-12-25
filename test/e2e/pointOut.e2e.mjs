// ADR 163: with "Only point out, never rewrite" the checks stay and the AI rewrites are gone, also behind the buttons.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { launch, tempNovel } from './app.mjs';

test('the switch removes the rewrites, refuses them in the main process, and keeps the hints', async () => {
  const novel = tempNovel();
  fs.writeFileSync(path.join(novel, 'Chapters', '01 Arrival.md'), '# Arrival\n\nShe lifted her basket, and the basket broke. It was dead as a doornail.\n');
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  try {
    const nav = page.locator('.nav'), rewrite = page.getByRole('button', { name: /^Rewrite selection/ });
    await page.locator('.files .file', { hasText: 'Arrival' }).first().click();
    await expect(rewrite).toBeVisible();
    await expect(page.getByRole('button', { name: 'Revise open chapter' })).toBeVisible();
    await nav.getByRole('button', { name: 'Settings', exact: true }).click();
    const on = page.getByRole('checkbox', { name: /Only point out, never rewrite/ });
    await on.click(); await expect(on).toBeChecked();   // the tick shows once the setting is saved
    await nav.getByRole('button', { name: 'Write', exact: true }).click();
    await expect(page.locator('.editor-content .prose')).toContainText('basket');
    await expect(rewrite).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Revise open chapter' })).toHaveCount(0);
    for (const [name, args] of [['write.revise', ['Chapters/01 Arrival.md', '']], ['write.rewrite', ['x', 'She lifted her basket.', 'shorter', '', 'Chapters/01 Arrival.md']]])
      expect(await page.evaluate(([n, a]) => window.inkwright.invoke(n, a), [name, args])).toMatchObject({ ok: false, code: 'ONLY_POINT_OUT' });
    await page.getByRole('button', { name: /^Style/ }).last().click();
    const groups = page.locator('.side details:has(.flag-item)');
    await expect(groups.first().locator('summary')).toContainText('Repeated words');
    await expect(groups.first().locator('.flag-item', { hasText: 'basket' })).toBeVisible();
    await page.screenshot({ path: 'test-results/point-out.png' });
  } finally { await app.close(); }
});
