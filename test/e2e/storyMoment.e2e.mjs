// Marking a story moment while writing (ADR 166): it stands on the Roadmap, Images offers it, and Undo takes it back.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

test('Write: a sentence under Notes becomes a story moment with the passage as the way back, and Undo takes it away', async () => {
  const novel = tempNovel(), file = path.join(novel, '.margin', 'roadmap.json');
  const { app, page } = await launch({ novel, width: 1600, height: 1000, settings: { comfyHost: 'http://127.0.0.1:9', ollamaHost: 'http://127.0.0.1:9' } });
  const nav = (/** @type {string} */ name) => page.locator('.nav').getByRole('button', { name, exact: true }).click();
  const events = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')).nodes.filter((/** @type {any} */ n) => n.kind === 'event'); } catch { return []; } };
  try {
    await nav('Write');
    await page.locator('.files .file', { hasText: 'The Ledger' }).click();
    await expect(page.locator('.editor-content')).toContainText('The Ledger');
    await page.locator('.side').getByRole('button', { name: 'Notes', exact: true }).click();
    const words = await page.locator('.editor-content p').first().innerText();
    await page.locator('.editor-content p').first().click({ clickCount: 3 });
    const panel = page.locator('.side .panel', { hasText: 'Select a passage' }).or(page.locator('.side .panel', { has: page.getByRole('button', { name: 'Add note' }) })).first();
    await expect(panel.getByRole('button', { name: 'Story moment' })).toBeDisabled();
    await panel.getByRole('textbox').fill('A lamp goes out in the counting house.');
    await panel.getByRole('button', { name: 'Story moment' }).click();
    await expect(panel.getByRole('status')).toContainText('“A lamp goes out in the counting house” is on the Roadmap now, and Images can paint it.');
    await expect(panel.getByRole('textbox')).toHaveValue('');
    const [e] = events();
    expect(e).toMatchObject({ title: 'A lamp goes out in the counting house', chapter: expect.stringContaining('The Ledger') });
    expect(words).toContain(e.anchor.quote);

    await nav('Images');
    const moments = page.locator('[data-tour="images-moments"]');
    await expect(moments).toContainText('A lamp goes out in the counting house');
    await page.locator('.toast', { hasText: 'Marked a story moment' }).getByRole('button', { name: 'Undo' }).click();
    await expect(moments).not.toContainText('A lamp goes out');
    expect(events()).toEqual([]);
  } finally { await app.close(); }
});
