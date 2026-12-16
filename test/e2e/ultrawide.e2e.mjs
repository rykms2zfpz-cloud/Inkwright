import { test, expect } from '@playwright/test';
import { launch as launchApp, tempNovel } from './app.mjs';

/**
 * Starts the app with a window of `width`×`height` CSS pixels. On a smaller screen (CI runners) the page is zoomed out
 * so the app still sees that many CSS pixels: layout, font sizes and line lengths are measured in CSS pixels.
 * @param {{ novel: string, width: number, height: number }} o
 */
async function launch(o) {
  const r = await launchApp(o);
  const fits = await r.page.evaluate(({ width }) => window.innerWidth >= width - 2, o);
  if (!fits) {
    await r.app.evaluate(({ BrowserWindow, screen }, s) => {
      const w = BrowserWindow.getAllWindows()[0];
      const work = screen.getDisplayMatching(w.getBounds()).workArea;   // the monitor the test window is on
      const z = Math.min(1, (work.width - 40) / s.width, (work.height - 80) / s.height);
      w.setContentSize(Math.floor(s.width * z), Math.floor(s.height * z));
      w.setPosition(work.x, work.y);
      w.webContents.setZoomFactor(z);
    }, o);
    await r.page.waitForFunction(({ width }) => window.innerWidth >= width - 4, o);
  }
  return r;
}

// HANDOFF acceptance scenario 18 (Part 13) and Part 17: Ultrawide mode at 3440×1440.

/** Visible text smaller than 14 px, as "font-size: text" strings (empty = good). */
const tinyText = () => {
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || !n.textContent.trim()) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
    const px = parseFloat(getComputedStyle(el).fontSize);
    if (px < 13.99) out.push(`${px}px: ${n.textContent.trim().slice(0, 30)}`);
  }
  return out;
};

/** Characters per line in the manuscript: content width divided by the average character width of its own text. */
const charsPerLine = () => {
  const p = document.querySelector('.editor-content .prose p');
  const prose = document.querySelector('.editor-content .prose');
  const cs = getComputedStyle(prose);
  const width = prose.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const probe = document.createElement('span');
  probe.style.cssText = 'white-space: nowrap; position: absolute; visibility: hidden;';   // inherits the paragraph's font
  probe.textContent = p.textContent.slice(0, 400);
  p.appendChild(probe);
  const avg = probe.getBoundingClientRect().width / probe.textContent.length;
  probe.remove();
  return { chars: width / avg, fontPx: parseFloat(getComputedStyle(p).fontSize) };
};

test('Writer’s desk at 3440 px: four columns, short lines, 22 px text, nothing smaller than 14 px, no empty area', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 3440, height: 1392 });
  try {
    await expect(page.locator('.write.desk')).toBeVisible();
    const cols = await page.evaluate(() => ['binder', 'page', 'context', 'tools'].map(a => {
      const el = a === 'context' ? document.querySelector('.side.context') : a === 'tools' ? document.querySelector('.side.tools') : document.querySelector(`[data-region="${a}"]`);
      return el ? el.getBoundingClientRect().width : 0;
    }));
    expect(cols.every(w => w > 250)).toBe(true);
    const main = await page.evaluate(() => document.querySelector('.write').getBoundingClientRect().width);
    expect(cols.reduce((a, b) => a + b, 0) / main).toBeGreaterThan(0.92);        // no more than ~8% empty
    await expect(page.locator('.editor-content .prose p').first()).toBeVisible();
    const { chars, fontPx } = await page.evaluate(charsPerLine);
    expect(chars).toBeLessThanOrEqual(78);
    expect(fontPx).toBeGreaterThanOrEqual(22);
    expect(await page.evaluate(tinyText)).toEqual([]);
  } finally { await app.close(); }
});

test('narrowing below ~2200 px falls back to the normal layout without losing text', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 3440, height: 1392 });
  try {
    await expect(page.locator('.write.desk')).toBeVisible();
    const prose = page.locator('.editor-content .prose');
    await prose.click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' A new line typed on the ultrawide.');
    await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; const z = w.webContents.getZoomFactor(); w.setContentSize(Math.floor(1900 * z), Math.floor(1000 * z)); });
    await expect(page.locator('.write.desk')).toHaveCount(0);
    await expect(page.locator('.write')).toBeVisible();
    await expect(prose).toContainText('A new line typed on the ultrawide.');
    await expect(page.locator('.statusbar .layout select')).toHaveValue('auto');
  } finally { await app.close(); }
});

test('the normal layout at 1600 px has no text smaller than 14 px either', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1600, height: 1000 });
  try {
    await expect(page.locator('.editor-content .prose p').first()).toBeVisible();
    expect(await page.evaluate(tinyText)).toEqual([]);
  } finally { await app.close(); }
});
