// ADR 152: a name on any page shows its card and opens its page; Back returns to where it stood.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { launch, tempNovel } from './app.mjs';

test('doors: a character, a place, a faction and a chapter open from the outline, and Back returns', async () => {
  const dir = tempNovel(), own = path.join(dir, '.margin', 'inkwright');
  fs.mkdirSync(own, { recursive: true });
  fs.writeFileSync(path.join(own, 'outline.json'), JSON.stringify({ version: 2, follow: false, total: 6, story: { text: 'Ann owes the Salt Guild a boat, and Dry Isle knows it.' }, arcs: [], chapters: [1, 5].map(n => ({ number: n, title: `Tide ${n}`, summary: `Ann waits ${n}.`, happens: [], written: n === 1, scenes: n === 5 ? [{ title: 'Low water', summary: '', cast: ['Ann', 'Nobody'], place: 'Dry Isle, at dawn' }] : [] })) }));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 900 });
  try {
    const ask = (/** @type {string} */ name, /** @type {any[]} */ ...args) => page.evaluate(([n, a]) => window.inkwright.invoke(n, a), [name, args]).then(r => r.value);
    const go = (/** @type {string} */ n) => page.locator('.nav').getByRole('button', { name: n, exact: true }).click(), door = (/** @type {any} */ at, /** @type {string} */ n) => at.locator('button.door', { hasText: n }).first();
    await ask('cast.save', { schemaVersion: 1, id: 'ann', name: 'Ann', aliases: [], sex: 'other', role: 'Ferrywoman', ancestry: [{ race: 'human', share: 1 }], look: {}, traits: [], handicaps: [], relations: [], notes: '' });
    await ask('factions.add', 'Salt Guild');
    await ask('world.start', { cosmology: 'single-world', preset: 'classic-high-fantasy', world: 'Dry Isle' });
    await go('Story outline');
    const text = page.locator('.outline-text'), here = page.locator('.story-outline');
    await door(text, 'Ann').hover();
    await expect(page.locator('.name-card')).toContainText('character');
    await door(text, 'Ann').click();
    await expect(page.locator('.cast-head h3')).toHaveText('Ann');
    await page.keyboard.press('Alt+ArrowLeft');
    await door(text, 'Salt Guild').click();
    await expect(page.locator('.graph-details h3')).toHaveText('Salt Guild');
    await page.keyboard.press('Alt+ArrowLeft');
    const five = here.locator('[data-chapter="5"]');
    await five.locator('summary').click();
    await expect(five.locator('dd', { hasText: 'Nobody' }).locator('button.door')).toHaveCount(1);   // only Ann is known
    await door(five, 'Dry Isle').click();
    await expect(page.locator('.cast-sheet[aria-label="Dry Isle"]')).toBeVisible();
    await page.keyboard.press('Alt+ArrowLeft');
    await here.locator('[data-chapter="1"]').locator('button.door', { hasText: 'Tide 1' }).click();
    await expect(page.locator('.file-row .file.on .n')).toHaveText('1');
    await page.keyboard.press('Alt+ArrowLeft');
    await expect(here).toBeVisible();
    // with the keyboard: the card shows on focus, Enter opens
    await door(text, 'Ann').focus(); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
    await expect(page.locator('.name-card')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.locator('.cast-head h3')).toHaveText('Ann');
  } finally { await app.close(); }
});
