// S15 (ADR 145): Ctrl+K with a name and a chapter opens the stats, a talk or the relationships as of that chapter, also
// when the page is open already; unsaved changes to a sheet are never thrown away by it.
import { test, expect } from '@playwright/test';
import { createRequire } from 'module';
import { launch, tempNovel } from './app.mjs';
const require = createRequire(import.meta.url);

test('Ctrl+K: “Kael at chapter 2” and “chapter 2”', async () => {
  const dir = tempNovel();
  const n = new (require('../../electron/core/novel.cjs').Novel)(dir), sheets = require('../../electron/builders/sheets.cjs'), lib = require('../../electron/builders/templates.cjs').loadAll();
  const base = { schemaVersion: 1, sex: 'other', ancestry: [{ race: 'human', share: 1 }], look: {}, traits: [], handicaps: [], notes: '' };
  sheets.save(n, { ...base, id: 'mara', name: 'Mara', aliases: [], relations: [] }, lib);
  sheets.save(n, { ...base, id: 'kael', name: 'Kael', aliases: [], role: 'guard', relations: [{ to: 'mara', type: 'enemy', strength: -3, fromChapter: 2 }] }, lib);
  const { app, page } = await launch({ novel: dir, width: 1500, height: 1000 });
  try {
    const ask = async q => { await page.keyboard.press('Control+K'); await page.locator('.palette input').fill(q); };
    const item = t => page.locator('.palette-item', { hasText: t });
    await ask('kael at chapter 2');
    await expect(page.locator('.palette-item').first()).toContainText('Kael at chapter 2: stats');
    await expect(page.locator('.palette-item').first()).toContainText('guard');
    await expect(page.locator('.palette-note')).toHaveCount(0);   // no "not in the text": nobody searched for these words
    await page.screenshot({ path: 'test-results/palette-things.png' });
    await page.keyboard.press('Enter');
    const view = page.locator('.cast');
    await expect(view.getByRole('tab', { name: 'Stats' })).toHaveAttribute('aria-selected', 'true');
    await expect(view.getByLabel('Stats at chapter')).toHaveValue('2');

    // the page is open, with a change that is not saved: the same sheet, and the change stays
    await view.getByRole('tab', { name: 'Identity' }).click();
    await view.getByLabel('Role in the story').fill('captain');
    await ask('kael ch 1');
    await item('Kael at chapter 1: talk to them').click();
    await expect(view.getByLabel('As they are at the end of chapter')).toHaveValue('1');
    await expect(view).toContainText('not saved');
    await view.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(view.locator('.tag.warn')).toHaveCount(0);

    await ask('kael at chapter 2');
    await item('Kael at chapter 2: relationships').click();
    const graph = page.locator('.graph-view');
    await expect(graph.getByRole('button', { name: 'Relationships only' })).toHaveAttribute('aria-pressed', 'true');
    await expect(graph.locator('.graph-now')).toHaveText('2');
    await expect(graph.locator('.graph-side')).toContainText('Kael');

    await ask('chapter 2');
    await expect(page.locator('.palette-item').first()).toContainText('Go to chapter 2');
    await page.keyboard.press('Enter');
    await expect(page.locator('.files .file').nth(1)).toHaveClass(/on/);
  } finally { await app.close(); }
});
