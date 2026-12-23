// Stat history: from the progression ledger to the table, the status window on the clipboard and the CSV file.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

test('stat history: a character’s numbers chapter by chapter, a status window to copy, a table to save', async () => {
  const novel = tempNovel();
  fs.mkdirSync(path.join(novel, '.margin'), { recursive: true });
  fs.writeFileSync(path.join(novel, '.margin', 'ledger.json'), JSON.stringify({ current: { Mara: { Level: 5, Gold: 40 }, Tom: { Level: 1 } }, items: [],
    perChapter: [{ chapter: 'Ch 1', changes: 'Mara Level +1' }, { chapter: 'Ch 2', changes: 'none' }, { chapter: 'Ch 3', changes: 'Mara Level +2; Mara Gold → 40' }] }));
  const { app, page } = await launch({ novel, width: 1600, height: 1000, settings: { ollamaHost: 'http://127.0.0.1:9' } });
  try {
    await app.evaluate(({ shell }) => { shell.showItemInFolder = () => {}; });
    await page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    await page.locator('[data-tour=ledger] summary').click();
    await page.getByRole('button', { name: 'Stat history…' }).click();
    const box = page.getByRole('dialog', { name: 'Stat history' });
    await expect(box.locator('tbody tr')).toHaveText([/^Start2–/, /^13–/, /^3540/]);   // chapter 2 changed nothing
    await expect(box.locator('tbody tr').last().locator('.stat-new')).toHaveCount(2);
    await box.getByLabel('Also chapters without a change').check();
    await expect(box.locator('tbody tr')).toHaveCount(4);
    await box.getByRole('button', { name: 'Copy window' }).nth(1).click();
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toContain('Name: Mara\nLevel: 3');
    await box.getByRole('button', { name: 'Save as a table (CSV)' }).click();
    const file = path.join(novel, 'Upload', 'Stats', 'Mara - stat history.csv');
    await expect.poll(() => fs.existsSync(file) && fs.readFileSync(file, 'utf8')).toContain('3,5,40');
    await box.getByLabel('Character').selectOption('Tom');
    await expect(box.locator('thead')).not.toContainText('Gold');
    await page.keyboard.press('Escape');
    await expect(box).toBeHidden();
  } finally { await app.close(); }
});
