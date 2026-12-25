// ADR 156: scenes against people and places, filled from the text; a click corrects, Undo takes it back, a column filters.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { launch, tempNovel } from './app.mjs';

test('who is where: filled from the text, corrected by a click, filtered by a column', async () => {
  const dir = tempNovel();
  fs.writeFileSync(path.join(dir, 'Chapters', '03 Low Tide.md'), '# Low Tide\n\nMara met Teo at Gull Rock.\n\n* * *\n\nTeo thought of Mara.\n');
  const { app, page } = await launch({ novel: dir, width: 1500, height: 900 });
  try {
    const ask = (/** @type {string} */ name, /** @type {any[]} */ ...args) => page.evaluate(([n, a]) => window.inkwright.invoke(n, a), [name, args]).then(r => r.value);
    for (const name of ['Mara', 'Teo']) await ask('cast.save', { schemaVersion: 1, id: name.toLowerCase(), name, aliases: [], sex: 'other', role: 'Keeper', ancestry: [{ race: 'human', share: 1 }], look: {}, traits: [], handicaps: [], relations: [], notes: '' });
    await ask('world.start', { cosmology: 'single-world', preset: 'classic-high-fantasy', world: 'Gull Rock' });
    await page.locator('.nav').getByRole('button', { name: 'Roadmap', exact: true }).click();
    await page.getByRole('button', { name: 'Who is where', exact: true }).click();
    const table = page.locator('.who-table'), rows = table.locator('tbody tr'), cell = (/** @type {string} */ l) => table.getByRole('button', { name: l });
    await expect(rows).toHaveCount(4);
    await expect(cell('Teo, chapter 3 scene 2: named once')).toHaveAttribute('aria-pressed', 'true');
    await expect(cell('Gull Rock, chapter 3 scene 1: named once')).toBeVisible();
    await cell('Mara, chapter 3 scene 2: named once').click();
    await expect(cell('Mara, chapter 3 scene 2: only talked about')).toHaveAttribute('aria-pressed', 'false');
    await page.screenshot({ path: 'test-results/who-is-where.png' });
    await page.locator('.roadmap h1').click();
    await page.keyboard.press('Control+z');
    await expect(cell('Mara, chapter 3 scene 2: named once')).toBeVisible();
    await table.locator('thead').getByRole('button', { name: 'Teo' }).click();
    await expect(rows).toHaveCount(2);
    await expect(page.locator('.who-page')).toContainText('2 scenes with Teo');
    await rows.first().getByRole('button', { name: '3.1' }).click();
    await expect(page.locator('.file-row .file.on .n')).toHaveText('3');
  } finally { await app.close(); }
});
