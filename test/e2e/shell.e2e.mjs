import { test, expect } from '@playwright/test';
import { launch, tempNovel, fakeJob } from './app.mjs';

test('test windows stay out of sight while the author works', async () => {
  test.skip(!!process.env.INKWRIGHT_E2E_SHOW, 'the windows were asked for');
  const { app } = await launch();
  try {
    expect(await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; return { opacity: w.getOpacity(), focused: w.isFocused() }; }))
      .toEqual({ opacity: 0, focused: false });
  } finally { await app.close(); }
});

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
    await page.getByRole('button', { name: 'Roadmap', exact: true }).click();
    await page.getByRole('button', { name: 'Write', exact: true }).first().click();
    expect((await page.locator('.write > .side').first().boundingBox()).width).toBeCloseTo(after - 16, 0);
  } finally { await app.close(); }
});

test('job dock: a bottom sheet with stage and progress, taskbar progress, folds to one line', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1600, height: 1000 });
  try {
    const bars = [];
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0];
      const orig = w.setProgressBar.bind(w);
      /** @type {any} */ (globalThis).bars = [];
      w.setProgressBar = (p, o) => { /** @type {any} */ (globalThis).bars.push([p, o?.mode]); orig(p, o); };
    });
    const job = await fakeJob(app);
    const dock = page.locator('.job-dock');
    await expect(dock).toContainText('Writing scene 1');
    await expect(dock.locator('.pct')).toHaveText('25%');
    // The dock sits above the status bar, across the work area, not floating over the page.
    const d = await dock.boundingBox(), s = await page.locator('.statusbar').boundingBox();
    expect(Math.round(d.y + d.height)).toBe(Math.round(s.y));
    await dock.getByRole('button', { name: /fold/i }).click();
    await expect(dock.locator('.body')).toHaveCount(0);
    await page.locator('.statusbar button.job').click();
    await expect(dock.locator('.body')).toBeVisible();
    await job.finish();
    await expect(dock).toContainText('Low Tide');
    bars.push(...await app.evaluate(() => /** @type {any} */ (globalThis).bars));
    expect(bars).toContainEqual([0.25, 'normal']);
    expect(bars.at(-1)).toEqual([-1, 'none']);
  } finally { await app.close(); }
});

test('focus mode: Ctrl+. and F11 hide everything except the page; Esc brings it all back', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1600, height: 1000 });
  try {
    await page.getByRole('button', { name: 'Roadmap', exact: true }).click();
    await page.keyboard.press('Control+.');
    await expect(page.locator('.app')).toHaveClass(/focus-mode/);
    await expect(page.locator('.editor-pane')).toBeVisible();   // jumps to the page
    for (const sel of ['.titlebar', '.nav', '.statusbar', '.write > .files', '.write > .side', '.editor-pane > .toolbar'])
      await expect(page.locator(sel).first()).toBeHidden();
    const pane = await page.locator('.editor-pane').boundingBox();
    expect(pane.width).toBeGreaterThan(1500);
    await page.keyboard.press('Escape');
    await expect(page.locator('.nav')).toBeVisible();
    // the menu follows the work: three groups, each with its own views
    const group = (/** @type {string} */ name) => page.locator('.nav').getByRole('group', { name, exact: true }).locator('button:not(.pin)');
    await expect(group('Planning')).toHaveCount(7);   // 7 since the Universe page (ADR 078)
    await expect(group('Writing')).toHaveCount(4);   // 4 since the page Revise (ADR 117)
    await expect(group('Publishing')).toHaveCount(3);
    await expect(page.locator('.nav').getByRole('button', { name: 'Settings', exact: true })).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('F11');
    await expect(page.locator('.app')).toHaveClass(/focus-mode/);
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen())).toBe(true);
    await page.keyboard.press('F11');
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen())).toBe(false);
    await expect(page.locator('.statusbar')).toBeVisible();
  } finally { await app.close(); }
});

test('after a reload the open novel and view come back (no trip to the Library)', async () => {
  const { app, page } = await launch({ novel: tempNovel() });
  try {
    await page.keyboard.press('Control+K');
    await page.keyboard.type('Roadmap');
    await page.keyboard.press('Enter');
    await page.reload();
    await page.waitForSelector('.app');
    await expect(page.locator('.titlebar .tb-novel')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Timeline' })).toBeVisible();
  } finally { await app.close(); }
});
