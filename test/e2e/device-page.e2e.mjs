// The chapter as phone, e-reader and printed page (ADR 140). The printed one must have as many pages as the real PDF.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'node:module';
import { launch, tempNovel } from './app.mjs';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

test('a chapter as phone, e-reader and printed page, with the pages of the real PDF', async () => {
  const dir = tempNovel(), file = path.join(dir, 'Chapters', '01 Arrival.md');
  const lines = Array.from({ length: 90 }, (_, i) => `Mara counted boat number ${i + 1} and wrote it down, because the harbour master trusted nothing that was only said. ${i % 3 ? 'The lamp swung over the quiet water, and nobody spoke.' : ''}`);
  lines.splice(40, 0, '* * *', '```stat-status\n[Mara]\nLevel: 5\nGold: 40\n```');
  fs.writeFileSync(file, `# Arrival\n\n${lines.join('\n\n')}\n\nThe very last line.\n`);
  const before = fs.readFileSync(file, 'utf8'), { app, page } = await launch({ novel: dir, width: 1500, height: 950 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    await page.locator('.files .file', { hasText: 'Arrival' }).first().click();
    await page.getByRole('button', { name: 'E-book' }).click();
    const pick = page.getByLabel('Show as'), status = page.locator('.device').getByRole('status'), next = page.getByRole('button', { name: 'Next ›' });
    await pick.selectOption('phone');
    const phone = page.locator('.ebook.phone');
    expect(await phone.evaluate(e => e.scrollHeight > e.clientHeight && e.clientHeight < 900 && e.clientWidth === 390)).toBe(true);
    await page.screenshot({ path: 'test-results/device-phone.png' });

    for (const as of ['print', 'reader']) {
      await pick.selectOption(as);
      await expect(status).toHaveText(/^Page 1 of \d+$/);
      const of = Number((await status.textContent()).match(/of (\d+)/)[1]);
      const p = await page.evaluate(k => /** @type {any} */ (window).inkwright.invoke('book.page', ['Chapters/01 Arrival.md', k]), as), html = p.html ?? p.value?.html ?? p.result?.html;
      if (as === 'print') {
        const pdf = await app.evaluate(async ({ BrowserWindow }, h) => {
          const w = new BrowserWindow({ show: false, webPreferences: { offscreen: true, javascript: false } });
          try { await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(h)); return (await w.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true })).toString('latin1'); } finally { w.destroy(); }
        }, html);
        expect(of, 'pages in the PDF').toBe((pdf.match(/\/Type\s*\/Page\b(?!s)/g) || []).length);
        expect(of).toBeGreaterThan(4);
      }
      const body = page.frameLocator('.device iframe').locator('body'), seen = sel => body.locator(sel).evaluate(e => { const r = e.getBoundingClientRect(), v = e.ownerDocument.defaultView; return r.left >= 0 && r.right <= v.innerWidth && r.top >= 0 && r.bottom <= v.innerHeight; });
      expect(await seen('h1')).toBe(true);
      await page.screenshot({ path: `test-results/device-${as}.png` });
      await next.click(); await expect(status).toHaveText(`Page 2 of ${of}`);
      expect(await seen('h1')).toBe(false);
      await page.screenshot({ path: `test-results/device-${as}-2.png` });
      await page.locator('.device').focus(); await page.keyboard.press('End');
      await expect(status).toHaveText(`Page ${of} of ${of}`); await expect(next).toBeDisabled();
      expect(await body.locator('p').last().textContent()).toBe('The very last line.');
      await expect.poll(() => body.locator('p').last().evaluate(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= e.ownerDocument.defaultView.innerWidth; })).toBe(true);
    }
    // switching: the number of the other view is never shown under this one
    const now = await pick.evaluate(async e => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(e, 'print'); e.dispatchEvent(new Event('change', { bubbles: true })); await Promise.resolve(); return document.querySelector('.device [role=status]')?.textContent || ''; });
    expect(now).not.toMatch(/of \d/);
    await expect(status).toHaveText(/^Page 1 of \d+$/);
    await page.evaluate(AXE);
    const r = await page.evaluate(() => /** @type {any} */ (window).axe.run('.editor-pane', { runOnly: ['wcag2a', 'wcag2aa'], iframes: false }));
    expect(r.violations.map(v => `${v.id}: ${v.nodes.map(x => x.target).join(', ')}`)).toEqual([]);
    // another chapter starts at its first page
    await page.locator('.files .file', { hasText: 'The Ledger' }).first().click();
    await expect(status).toHaveText(/^Page 1 of/);
    await expect(page.frameLocator('.device iframe').locator('h1')).toHaveText('The Ledger');
    expect(fs.readFileSync(file, 'utf8')).toBe(before);
  } finally { await app.close(); }
});
