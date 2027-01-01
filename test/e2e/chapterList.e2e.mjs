// The chapter list of a long novel (ADR 175): every chapter is there, and the buttons of a row are there wherever the author scrolls.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { launch } from './app.mjs';
import { bigNovel } from '../../scripts/bigNovel.mjs';

test('five hundred chapters: all are listed, few elements are drawn, and a far row has its buttons', async () => {
  const novel = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-e2e-long-'));
  bigNovel(novel, { chapters: 500 });
  const { app, page } = await launch({ novel, width: 1500, height: 900 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    const rows = page.locator('.file-list .file-row');
    await expect(rows).toHaveCount(500);
    expect(await page.evaluate(() => document.querySelectorAll('.file-list *').length)).toBeLessThan(5000);
    for (const at of [499, 250, 0]) {
      const row = rows.nth(at);
      await row.scrollIntoViewIfNeeded();
      await row.hover();
      await expect(row.getByTitle('Rename')).toBeVisible();
      await expect(row.getByTitle('Remove')).toBeVisible();
    }
    // the keyboard reaches the buttons of the row it is on
    await rows.nth(499).locator('.file').focus();
    await expect(rows.nth(499).getByTitle('Rename')).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(rows.nth(499).getByTitle('Rename')).toBeFocused();
  } finally { await app.close(); fs.rmSync(novel, { recursive: true, force: true }); }
});
