// Long forms: the search and the jump list of the Settings page, and sections that stay folded.
import { test, expect } from '@playwright/test';
import { launch, tempNovel } from './app.mjs';

const go = (page, name) => page.locator('.nav').getByRole('button', { name, exact: true }).click();
const part = (page, name) => page.locator('.settings').getByRole('region', { name, exact: true });

test('Settings: the search leaves only what fits; the list at the side jumps and marks the section; Ctrl+K finds a setting', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1440, height: 900 });
  try {
    await go(page, 'Settings');
    const view = page.locator('.settings'), find = view.getByRole('searchbox', { name: 'Search the settings' });
    const list = view.getByRole('navigation', { name: 'Sections of the settings' });
    await expect(part(page, 'Programs').getByRole('button', { name: 'Check again' })).toBeVisible();   // its height is known by now
    await expect(list.getByRole('button', { name: 'Programs' })).toHaveAttribute('aria-current', 'true');

    await find.fill('dark');
    await expect(view.getByRole('status').first()).toHaveText('One section fits “dark”.');
    await expect(view.getByLabel('Theme')).toBeVisible();
    await expect(view.getByLabel('UI size')).toBeHidden();
    await expect(part(page, 'Programs')).toHaveCount(0);
    await find.fill('zebra');
    await expect(view.getByRole('status').first()).toContainText('Nothing found for “zebra”.');
    await expect(view.locator('[data-section]:visible')).toHaveCount(0);
    await view.getByRole('button', { name: 'Clear' }).click();
    await expect(find).toBeFocused();
    await expect(part(page, 'Programs')).toBeVisible();
    await find.fill('zebra');
    await find.press('Escape');
    await expect(find).toHaveValue('');

    // jump: the section is on the screen, has the focus and is marked, also a short one near the end of the page
    for (const name of ['Editor', 'Updates', 'AI']) {
      await list.getByRole('button', { name, exact: true }).click();
      await expect(part(page, name)).toBeFocused();
      await expect(part(page, name).getByRole('heading', { name, exact: true })).toBeInViewport();
      await expect(list.locator('[aria-current]')).toHaveText(name);
    }
    // scrolling marks the section being read
    await page.mouse.move(900, 500);
    await page.mouse.wheel(0, 20000);
    await expect(list.locator('[aria-current]')).toHaveText('Crash reports');

    // Ctrl+K opens a setting, also while a search hides it
    await find.fill('zebra');
    await page.keyboard.press('Control+K');
    await page.locator('.palette input').fill('settings line width');
    await page.keyboard.press('Enter');
    await expect(find).toHaveValue('');
    await expect(view.getByLabel('Line width')).toBeFocused();
    await expect(view.getByLabel('Line width')).toBeInViewport();

    await go(page, 'Write');   // and from another page, where Settings still has to load
    await page.keyboard.press('Control+K');
    await page.locator('.palette input').fill('settings line width');
    await page.keyboard.press('Enter');
    await expect(view.getByLabel('Line width')).toBeFocused();
    await expect(part(page, 'Programs').getByRole('button', { name: 'Check again' })).toBeAttached();
    await expect(view.getByLabel('Line width')).toBeInViewport();

    // the guided tour points into a section the search has hidden
    await find.fill('zebra');
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('tour:reveal', { detail: 'kobold' })));
    await expect(view.locator('[data-tour="kobold"]')).toBeVisible();

    // a narrow window: the list is a row on top, and nothing sticks out at the side
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(900, 900));
    await expect.poll(async () => { const b = await list.boundingBox(); return !!b && b.width > 500 && b.height < 120; }).toBe(true);
    await list.getByRole('button', { name: 'Look' }).click();
    await expect(part(page, 'Look').getByRole('heading', { name: 'Look' })).toBeInViewport({ ratio: 1 });
    expect(await page.locator('.main').evaluate(m => m.scrollWidth - m.clientWidth)).toBe(0);
  } finally { await app.close(); }
});

test('a folded section stays folded after a restart, keeps what was typed, and a jump opens it for now', async () => {
  const novel = tempNovel();
  const first = await launch({ novel, width: 1440, height: 900 });
  const psych = page => page.locator('.cast-psych');
  const head = (page, name) => psych(page).locator('.fold-head').getByRole('button', { name, exact: true });
  let { app, page } = first;
  try {
    await go(page, 'Settings');
    await page.locator('.settings .fold-head').getByRole('button', { name: 'Programs' }).click();
    await go(page, 'Cast');
    await page.getByRole('button', { name: 'New character' }).click();
    await page.getByLabel('Name of the new character').fill('Kael');
    await page.getByLabel('Name of the new character').press('Enter');
    await page.locator('.cast').getByRole('tab', { name: 'Psychology' }).click();
    await expect(psych(page).locator('.fold-head [aria-expanded="false"]')).toHaveCount(0);   // everything is open to begin with
    await psych(page).getByLabel('Snapshot').fill('He has lived this life before.');
    await head(page, 'Profile').focus();
    await page.keyboard.press('Enter');   // with the keyboard, as a real button
    await expect(head(page, 'Profile')).toHaveAttribute('aria-expanded', 'false');
    await expect(psych(page).getByLabel('Snapshot')).toBeHidden();
    await page.locator('.cast').getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Kael saved.')).toBeVisible();
    await app.close();

    ({ app, page } = await launch({ novel, width: 1440, height: 900, userData: first.userData }));
    await go(page, 'Settings');
    await expect(page.locator('.settings .fold-head').getByRole('button', { name: 'Programs' })).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.settings .fold-head [aria-expanded="false"]')).toHaveCount(1);
    // a search shows what it finds, folded or not
    await page.getByRole('searchbox', { name: 'Search the settings' }).fill('programs');
    await expect(page.locator('.setup-check')).toBeVisible();

    await go(page, 'Cast');
    await page.locator('.cast-list li button', { hasText: 'Kael' }).click();
    await page.locator('.cast').getByRole('tab', { name: 'Psychology' }).click();
    await expect(head(page, 'Profile')).toHaveAttribute('aria-expanded', 'false');
    await psych(page).getByRole('navigation', { name: 'Parts of the psychology' }).getByRole('button', { name: 'Profile' }).click();
    await expect(psych(page).getByLabel('Snapshot')).toHaveValue('He has lived this life before.');
    await page.locator('.cast').getByRole('tab', { name: 'Notes' }).click();
    await page.locator('.cast').getByRole('tab', { name: 'Psychology' }).click();
    await expect(head(page, 'Profile')).toHaveAttribute('aria-expanded', 'false');   // the jump did not change what is remembered

    await psych(page).getByRole('button', { name: 'Fold all' }).click();
    await expect(psych(page).locator('.fold-head [aria-expanded="true"]')).toHaveCount(0);
    await psych(page).getByRole('button', { name: 'Open all' }).click();
    await expect(psych(page).locator('.fold-head [aria-expanded="false"]')).toHaveCount(0);
  } finally { await app.close(); }
});
