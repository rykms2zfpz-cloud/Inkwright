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

test('side panel: drag to resize, remembered per view, keyboard works', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1600, height: 1000 });
  try {
    const side = page.locator('.write > .side').first();
    const before = (await side.boundingBox()).width;
    const handle = side.locator('.resizer');
    const h = await handle.boundingBox();
    await page.mouse.move(h.x + 4, h.y + 200);
    await page.mouse.down();
    await page.mouse.move(h.x - 116, h.y + 200, { steps: 5 });
    await page.mouse.up();
    const after = (await side.boundingBox()).width;
    expect(after).toBeGreaterThan(before + 100);
    await handle.focus();
    await page.keyboard.press('ArrowRight');
    expect((await side.boundingBox()).width).toBeCloseTo(after - 16, 0);
    // Another view keeps its own width; coming back restores this one.
    await page.getByRole('button', { name: 'Roadmap' }).click();
    await page.getByRole('button', { name: 'Write' }).first().click();
    expect((await page.locator('.write > .side').first().boundingBox()).width).toBeCloseTo(after - 16, 0);
  } finally { await app.close(); }
});
