// A mouse that only lies there must not pick another line of the search box while the author types.
import { test, expect } from '@playwright/test';
import { launch, tempNovel } from './app.mjs';

test('search box: a resting mouse leaves the first line chosen, a moving one picks', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1400, height: 900 });
  try {
    const rows = page.locator('.palette-item'), open = async () => { await page.keyboard.press('Control+K'); await page.keyboard.insertText('Typewriter'); await expect(rows.nth(1)).toBeVisible(); };
    await open();
    const b = await rows.nth(1).boundingBox();
    await page.keyboard.press('Escape');
    await page.mouse.move(b.x + 80, b.y + b.height / 2);
    await open();
    await page.waitForTimeout(600);   // the browser tells the new line about the mouse a moment later
    await expect(rows.first()).toHaveAttribute('aria-selected', 'true');
    await page.mouse.move(b.x + 90, b.y + b.height / 2);
    await expect(rows.nth(1)).toHaveAttribute('aria-selected', 'true');
  } finally { await app.close(); }
});
