// The explicit mark follows a chapter that is renamed in the Explorer or brought back from "Deleted" (ADR 167).
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { launch, tempNovel } from './app.mjs';

test('the lock comes back with the chapter, and goes only when the author takes it off', async () => {
  const novel = tempNovel(), { app, page } = await launch({ novel, width: 1500, height: 950 });
  const dir = path.join(novel, 'Chapters'), row = (name = 'High Water') => page.locator('.files .file-row', { hasText: name });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    await row('Low Tide').hover();
    await row('Low Tide').getByTitle('Mark as explicit (never sent to Claude)').click();
    await expect(row('Low Tide').locator('.lock')).toBeVisible();
    await expect(page.locator('.files .lock')).toHaveCount(1);   // the other chapters of this novel are nearly the same text
    // another file name and title, given outside Inkwright while the novel is open
    const file = fs.readdirSync(dir).find(f => f.includes('Low Tide'));
    const text = fs.readFileSync(path.join(dir, file), 'utf8');
    fs.renameSync(path.join(dir, file), path.join(dir, '09 High Water.md'));
    fs.writeFileSync(path.join(dir, '09 High Water.md'), text.replace('# Low Tide', '# High Water'));
    await expect(row().locator('.lock')).toBeVisible({ timeout: 15000 });
    // the author takes it off: it stays off
    await row().hover();
    await row().getByTitle('Unmark explicit (Claude may read it again)').click();
    await expect(row().locator('.lock')).toHaveCount(0);
    await page.reload();
    await expect(row()).toBeVisible({ timeout: 15000 });
    await expect(row().locator('.lock')).toHaveCount(0);
  } finally { await app.close(); }
});
