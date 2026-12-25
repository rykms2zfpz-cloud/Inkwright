// ADR 158: the choices on the Book page reach the preview and the real PDF.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { launch, tempNovel } from './app.mjs';

test('book: scene-break sign, large first letter and page ends', async () => {
  const novel = tempNovel(), file = path.join(novel, 'Chapters', '01 Arrival.md');
  const text = (/** @type {number} */ last) => `# Arrival\n\n"Mara," he said, and the boats came in one after the other until the harbour was full and the light was gone from the wall and from the water.\n\n* * *\n\n${Array.from({ length: 30 }, (_, i) => 'She counted another boat and wrote it down. '.repeat(2 + (i * 7) % 5)).join('\n\n')}\n\n${Array.from({ length: last }, () => 'One more.').join('\n\n')}\n`;
  fs.writeFileSync(file, text(1));
  const { app, page } = await launch({ novel, width: 1500, height: 950 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Book', exact: true }).click();
    const card = page.locator('.card', { hasText: 'Trim size' }), saved = () => { try { return JSON.parse(fs.readFileSync(path.join(novel, '.margin', 'book.json'), 'utf8')); } catch { return {}; } };
    await expect(card.getByLabel('Scene break')).toHaveValue('* * *');
    await expect(card.getByLabel('Large first letter')).not.toBeChecked();
    await expect(card.getByLabel('Your own sign')).toHaveCount(0);
    await card.getByLabel('Scene break').selectOption('◊ ◊ ◊');
    await card.getByLabel('Large first letter').check();
    await expect.poll(saved).toMatchObject({ sceneBreak: '◊ ◊ ◊', dropCaps: true });
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    const shown = page.frameLocator('iframe[title="preview"]');
    await expect(shown.locator('.scene-break').first()).toHaveText('◊ ◊ ◊');
    await expect(shown.locator('.cap').first()).toHaveText('“M');
    // three lines high: the letter and the lines beside it
    const [cap, line] = await shown.locator('.first-cap').first().evaluate(p => [p.querySelector('.cap')?.getBoundingClientRect().height ?? 0, parseFloat(getComputedStyle(p).lineHeight)]);
    expect(cap / line).toBeGreaterThan(2.5); expect(cap / line).toBeLessThanOrEqual(3);
    await page.locator('.modal header button').click();
    await card.getByLabel('Scene break').selectOption('own');
    await card.getByLabel('Your own sign').fill('~ o ~');
    await expect.poll(saved).toMatchObject({ sceneBreak: '~ o ~' });
    await page.locator('.nav').getByRole('button', { name: 'Publish', exact: true }).click();
    await page.locator('.nav').getByRole('button', { name: 'Book', exact: true }).click();
    await expect(card.getByLabel('Your own sign')).toHaveValue('~ o ~');

    // Keeping lines together moves a line to the next page. With the right number of last lines that needs one page more, in the real PDF.
    const pages = () => page.evaluate(() => /** @type {any} */ (window).inkwright.invoke('book.page', ['Chapters/01 Arrival.md', 'print'])).then(p => app.evaluate(async ({ BrowserWindow }, h) => {
      const w = new BrowserWindow({ show: false, webPreferences: { offscreen: true, javascript: false } });
      try { await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(h)); return ((await w.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true })).toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length; } finally { w.destroy(); }
    }, p.value.html));
    const more = [];
    for (let last = 1; last <= 40 && !more.includes(1); last++) {
      fs.writeFileSync(file, text(last));
      const of = [];
      for (const as of ['lines', 'even']) { await page.evaluate(v => /** @type {any} */ (window).inkwright.invoke('book.settings', [{ pageEnds: v }]), as); of.push(await pages()); }
      more.push(of[0] - of[1]);
    }
    expect(Math.min(...more), 'even page ends never need more pages').toBeGreaterThanOrEqual(0);
    expect(more).toContain(1);
  } finally { await app.close(); }
});
