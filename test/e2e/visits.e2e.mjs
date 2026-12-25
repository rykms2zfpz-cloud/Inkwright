// ADR 152: Back and Forward bring the page back as it was left: what was open on it, how far it was scrolled, and changes not saved yet.
import { test, expect } from '@playwright/test';
import { launch, tempNovel } from './app.mjs';

test('back and forward: chapter, sheet, scroll and unsaved changes', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1500, height: 700 });
  try {
    const go = (/** @type {string} */ n) => page.locator('.nav').getByRole('button', { name: n, exact: true }).click();
    const back = page.locator('.titlebar').getByRole('button', { name: 'Back' }), on = page.locator('.titlebar').getByRole('button', { name: 'Forward' });
    for (const [id, name] of [['ann', 'Ann'], ['bo', 'Bo']]) await page.evaluate(s => window.inkwright.invoke('cast.save', [s]), { schemaVersion: 1, id, name, aliases: [], sex: 'other', role: '', ancestry: [{ race: 'human', share: 1 }], look: {}, traits: [], handicaps: [], relations: [], notes: '' });
    await go('Write');
    const first = page.locator('.file-row .file').first(), title = page.locator('.ProseMirror h1').first();
    const last = await title.textContent();
    await first.click();
    await expect(title).not.toHaveText(String(last));
    const mine = String(await title.textContent());

    await go('Cast');
    await page.locator('.cast-list').getByRole('button', { name: 'Bo' }).click();
    await expect(page.locator('.cast-head h3')).toHaveText('Bo');
    await page.getByRole('tab', { name: 'Notes' }).click();
    await page.locator('.cast-panel textarea').first().fill('Owes the ferryman.');

    await go('Settings');
    const box = page.locator('.main .page, .main .settings-page').first();
    await page.evaluate(() => { const el = /** @type {HTMLElement} */ ([...document.querySelectorAll('.main, .main *')].find(e => e.scrollHeight > e.clientHeight + 300 && /auto|scroll/.test(getComputedStyle(e).overflowY))); el.id = 'scroller'; el.scrollTop = 260; });
    await expect(box).toBeVisible();
    await page.keyboard.press('Alt+ArrowLeft');
    // the sheet, its part, and what was typed and not saved
    await expect(page.locator('.cast-head h3')).toHaveText('Bo');
    await expect(page.getByRole('tab', { name: 'Notes' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.cast-panel textarea').first()).toHaveValue('Owes the ferryman.');
    await expect(page.locator('.cast-head')).toContainText('not saved');
    await back.click();
    await expect(title).toHaveText(mine);
    await page.keyboard.press('Alt+ArrowRight'); await expect(page.locator('.cast-head h3')).toHaveText('Bo');
    await on.click();
    await expect.poll(() => page.evaluate(() => Math.max(...[...document.querySelectorAll('.main, .main *')].map(e => e.scrollTop)))).toBeGreaterThan(255);
    await expect(on).toBeDisabled();
    // the menu opens the chapter you were writing on, too
    await go('Write');
    await expect(title).toHaveText(mine);
  } finally { await app.close(); }
});
