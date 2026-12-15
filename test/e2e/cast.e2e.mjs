// The Cast view (Builders M13 item 4): characters as sheets with tabs; the stats follow the ancestry and the ledger.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

test('cast: create a character, change the ancestry, see the stats update with their breakdown; the ledger sets them per chapter', async () => {
  const dir = tempNovel();   // three chapters written
  fs.mkdirSync(path.join(dir, '.margin'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.margin', 'ledger.json'), JSON.stringify({ current: { Mara: { Strength: 15 } }, items: [], perChapter: [{ chapter: 'Ch 3', changes: 'Mara Strength +5', note: '' }] }));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Cast', exact: true }).click();
    const view = page.locator('.cast');
    await expect(view).toContainText('No characters yet');
    await view.getByRole('button', { name: 'New character' }).click();
    await view.getByLabel('Name of the new character').fill('Mara Vell');
    await view.getByLabel('Name of the new character').press('Enter');
    await expect(view.getByRole('tab', { name: 'Identity' })).toHaveAttribute('aria-selected', 'true');
    await view.getByLabel('Aliases').fill('Mara');
    await view.getByLabel('Age').fill('34');

    await view.getByRole('tab', { name: 'Stats' }).click();
    const str = view.locator('[data-stat="STR"]');
    await expect(view.locator('[data-stat="AGI"]')).toContainText('10');
    await expect(str).toContainText('15', { timeout: 5000 });   // now: the ledger (by the alias Mara)
    await view.getByRole('tab', { name: 'Ancestry' }).click();
    await view.getByLabel('Race 1', { exact: true }).selectOption('dragonkin');
    await view.getByRole('tab', { name: 'Stats' }).click();
    await expect(view.locator('[data-stat="VIT"]')).toContainText('13');
    await expect(view.locator('[data-stat="VIT"]')).toHaveAttribute('title', /Dragonkin \+3/);
    // the story's numbers: chapter 2 is before the +5, chapter 3 after it
    await view.getByLabel('Stats at chapter').fill('2');
    await expect(str).toContainText('10');
    await view.getByLabel('Stats at chapter').fill('3');
    await expect(str).toContainText('15');
    await expect(str).toHaveAttribute('title', /Set by the story \(ledger\)/);

    await view.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(view.locator('.cast-list')).toContainText('Mara Vell');
    await expect.poll(() => fs.existsSync(path.join(dir, '.margin', 'inkwright', 'cast', 'mara-vell.json'))).toBe(true);
    const sheet = JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'inkwright', 'cast', 'mara-vell.json'), 'utf8'));
    expect(sheet.ancestry[0].race).toBe('dragonkin');
    expect(sheet.age).toBe(34);
    const codex = JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'inkwright', 'codex.json'), 'utf8'));
    expect(codex.find(e => e.name === 'Mara Vell')?.age).toBe(34);

    // under 18: the picture rule is shown
    await view.getByRole('tab', { name: 'Identity' }).click();
    await view.getByLabel('Age').fill('16');
    await expect(view).toContainText('Under 18');
  } finally { await app.close(); }
});
