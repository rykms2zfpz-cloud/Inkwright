import { test, expect } from '@playwright/test';
import { launch, tempNovel } from './app.mjs';

test('title bar: novel name, save state, search; the window buttons are native', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1600, height: 1000 });
  try {
    await expect(page.locator('.titlebar .tb-novel')).toHaveText(/inkwright-e2e-novel|Arrival|novel/i);
    await page.locator('.files .file', { hasText: 'Arrival' }).first().click();
    await expect(page.locator('.titlebar .tb-save')).toHaveText('Saved');
    expect(await page.title()).toMatch(/ — Inkwright$/);
    const overlay = await page.evaluate(() => navigator.windowControlsOverlay?.visible ?? null);
    expect(overlay).toBe(true);
    await page.locator('.titlebar .tb-search').click();
    await expect(page.locator('.palette input')).toBeFocused();
    await page.keyboard.press('Escape');
    await page.screenshot({ path: 'test-results/titlebar.png' });
  } finally { await app.close(); }
});

for (const scale of [1, 1.25, 1.5]) {
  test(`title bar fits next to the window buttons at ${scale * 100}% Windows scaling`, async () => {
    const { app, page } = await launch({ novel: tempNovel(), width: 1280, height: 800, scale });
    try {
      const r = await page.evaluate(() => {
        const bar = document.querySelector('.titlebar').getBoundingClientRect();
        const search = document.querySelector('.titlebar .tb-search').getBoundingClientRect();
        const wco = navigator.windowControlsOverlay?.getTitlebarAreaRect?.();
        return { h: bar.height, searchRight: search.right, areaRight: wco ? wco.x + wco.width : innerWidth, dpr: devicePixelRatio };
      });
      expect(r.dpr).toBeCloseTo(scale, 2);
      expect(r.h).toBe(36);
      expect(r.searchRight).toBeLessThanOrEqual(r.areaRight);   // never under the native buttons
    } finally { await app.close(); }
  });
}
