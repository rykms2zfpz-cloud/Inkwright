// ADR 157: after an EPUB export the Book page says what is wrong in the file. A click opens the chapter, Back returns to the list.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { launch, tempNovel } from './app.mjs';

test('book: the e-book is checked after the export, and a finding opens its chapter', async () => {
  const novel = tempNovel(), epub = path.join(novel, 'b.epub'), tide = path.join(novel, 'Chapters', '03 Low Tide.md');
  fs.writeFileSync(tide, '# Low Tide\n');
  const { app, page } = await launch({ novel, width: 1500, height: 950 });
  try {
    await app.evaluate(({ dialog, shell }, file) => { dialog.showSaveDialog = /** @type {any} */ (async () => ({ canceled: false, filePath: file })); shell.showItemInFolder = () => {}; }, epub);
    const go = (/** @type {string} */ n) => page.locator('.nav').getByRole('button', { name: n, exact: true }).click(), check = page.getByRole('status', { name: 'Check of the e-book' });
    await go('Book');
    await expect(check).toHaveCount(0);
    await page.getByRole('button', { name: 'E-book (EPUB)' }).click();
    await expect(check).toContainText('1 mistake in b.epub');
    await expect(check.locator('li')).toHaveText('mistake Low Tide: This chapter has a title but no text.');
    expect(fs.existsSync(epub)).toBe(true);
    await check.screenshot({ path: test.info().outputPath('check.png') });
    await check.getByRole('button', { name: 'Low Tide' }).click();
    await expect(page.locator('.file-row .file.on .n')).toHaveText('3');
    await page.keyboard.press('Alt+ArrowLeft');
    await expect(check).toContainText('This chapter has a title but no text.');
    // written, exported again: all well
    fs.writeFileSync(tide, '# Low Tide\n\nThe boats lay on the sand.\n');
    await page.getByRole('button', { name: 'E-book (EPUB)' }).click();
    await expect(check).toHaveText('No mistakes found in b.epub');
  } finally { await app.close(); }
});
