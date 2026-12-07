// A chapter changed outside Inkwright is reloaded into the editor. If the author switches to another chapter while
// that reload is still on its way, the old chapter's text must not land in the new chapter (and then be autosaved
// there). The main process slows down the reload so the switch happens in between, every time.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

test('switching chapters during a reload keeps each chapter its own text', async () => {
  const dir = tempNovel();
  const first = path.join(dir, 'Chapters', '01 Arrival.md');
  const before = fs.readFileSync(first, 'utf8');
  const { app, page } = await launch({ novel: dir, width: 1600, height: 1000 });
  try {
    const editor = page.locator('.editor-content');
    await page.locator('.files .file', { hasText: 'Low Tide' }).first().click();
    await expect(editor).toContainText('Low Tide');

    // Loads of chapter 3 now take 2 s; `started` tells us when the slow one is under way.
    await app.evaluate(() => {
      const t = /** @type {any} */ (globalThis).inkwrightTest;
      const load = t.api['novel.load'];
      t.slowStarted = false;
      t.api['novel.load'] = async (/** @type {string} */ rel) => {
        if (!rel.includes('Low Tide')) return load(rel);
        t.slowStarted = true;
        const r = load(rel);
        await new Promise(res => setTimeout(res, 2000));
        return r;
      };
    });
    // changed outside Inkwright (Margin, sync): the editor reloads chapter 3
    fs.writeFileSync(path.join(dir, 'Chapters', '03 Low Tide.md'), '# Low Tide\n\nChanged in another app while the tide came in.\n');
    await expect.poll(() => app.evaluate(() => /** @type {any} */ (globalThis).inkwrightTest.slowStarted), { timeout: 10000 }).toBe(true);

    // the author opens chapter 1 before that reload answers
    await page.locator('.files .file', { hasText: 'Arrival' }).first().click();
    await expect(editor).toContainText('Arrival');
    await page.waitForTimeout(3000);   // the slow reload has answered by now

    await expect(editor).toContainText('Arrival');
    await expect(editor).not.toContainText('Changed in another app');
    expect(fs.readFileSync(first, 'utf8')).toBe(before);
  } finally {
    await app.close();
  }
});
