// The main menu (ADR 150): fold a group, keep a page at the top, and find both again after a restart.
import { test, expect } from '@playwright/test';
import { launch, tempNovel } from './app.mjs';

test('groups fold, favourites stay at the top, and both are remembered', async () => {
  const novel = tempNovel(), { app, page } = await launch({ novel, width: 1600, height: 1000 });
  try {
    const nav = page.locator('.nav'), go = name => nav.getByRole('button', { name, exact: true });
    await go('Cast').click();
    await nav.getByText('Planning', { exact: true }).click();
    await expect(go('Plan')).toBeHidden();
    await expect(go('Cast')).toBeVisible();
    await expect(go('Cast')).toHaveAttribute('aria-current', 'page');

    await go('Revise').hover();
    await go('Keep Revise at the top').click();
    const favourites = nav.getByRole('group', { name: 'Favourites' });
    await expect(favourites.getByRole('button', { name: 'Revise', exact: true })).toBeVisible();
    await expect(go('Revise')).toHaveCount(1);

    const s = await page.evaluate(() => window.inkwright.invoke('settings.get', []));
    expect(s.value.menuFolded).toEqual(['planning']);
    expect(s.value.menuPinned).toEqual(['revise']);

    // the narrow menu has no names to unfold a group, so it shows every page
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1100, 900));
    await expect(go('Plan')).toBeVisible();
    await expect(nav.locator('.nav-group-title').first()).toBeHidden();
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1600, 1000));

    await go('Take Revise out of the favourites').click();
    await expect(favourites).toHaveCount(0);
    await nav.getByText('Planning', { exact: true }).click();
    await expect(go('Plan')).toBeVisible();
  } finally { await app.close(); }
});
