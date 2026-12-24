// S4 (ADR 134): a name from the codex is not flagged as a repeated word, and "Never here" can be taken back on the Style page.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

test('style checks: the codex name is left alone, a text set to “never” is listed and can be flagged again', async () => {
  const novel = tempNovel(), data = path.join(novel, '.margin', 'inkwright');
  fs.writeFileSync(path.join(novel, 'Chapters', '01 Arrival.md'), '# Arrival\n\nThe Copper Guild opened the gate. Nobody at the Copper Guild looked up. She lifted her basket, and the basket broke.\n');
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'codex.json'), JSON.stringify([{ id: 'guild', name: 'Copper Guild', kind: 'lore', aliases: [], activation: 'mention', priority: 5, tokenBudget: 300, text: 'A guild.', progressions: [] }]));
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  try {
    const nav = page.locator('.nav'), flags = page.locator('.flag-item', { hasText: 'basket' });
    const openStyle = async () => {
      await nav.getByRole('button', { name: 'Write', exact: true }).click();
      await page.locator('.files .file', { hasText: 'Arrival' }).first().click();
      await page.getByRole('button', { name: /^Style/ }).last().click();
    };
    await openStyle();
    await expect(flags).toHaveCount(1);
    await expect(page.locator('.flag-item', { hasText: /copper|guild/i })).toHaveCount(0);
    await flags.getByRole('button', { name: 'Never here' }).click();
    await expect(flags).toHaveCount(0);

    await nav.getByRole('button', { name: 'Style & voice', exact: true }).click();
    const list = page.locator('.muted-list');
    await list.getByText('Never flag again').click();
    await expect(list.locator('.check-row')).toHaveCount(1);
    await list.scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'test-results/style-never.png' });
    await list.getByRole('button', { name: 'Flag “basket” again' }).click();
    await expect(list).toHaveCount(0);

    await openStyle();
    await expect(flags).toHaveCount(1);
  } finally { await app.close(); }
});
