// ADR 155: a novel opens with Today; every line leads to its place, Back returns, and Settings can choose Write.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { launch, tempNovel } from './app.mjs';

const part = (/** @type {string} */ id) => ({ id, goal: 'g', text: 'Mara waited.', words: 2, model: 'm', provenance: 'ai-generated', decision: 'pending' });
const draft = (/** @type {number} */ n, /** @type {string} */ title) => ({ version: 1, id: `2026-12-24-abcd000${n}`, status: 'open', created: `2026-12-24T0${n}:00:00Z`, title, model: 'm', swaps: [], scenes: [{ summary: 's', mature: 'none', cast: [], beats: [part('s1b1')] }] });

test('today: opens first, the draft opens for review, lines lead to their pages, and the first page can be Write', async () => {
  const dir = tempNovel(), own = path.join(dir, '.margin', 'inkwright');
  fs.mkdirSync(path.join(own, 'staging'), { recursive: true });
  for (const d of [draft(1, 'Undertow'), draft(2, 'Salt')]) fs.writeFileSync(path.join(own, 'staging', `${d.id}.json`), JSON.stringify(d));
  fs.writeFileSync(path.join(own, 'overnight.json'), JSON.stringify({ version: 1, status: 'done', chapters: 3, done: [{ draftId: 'a' }, { draftId: 'b' }], events: [], updated: new Date().toISOString() }));
  const { app, page } = await launch({ novel: dir, width: 1400, height: 900, settings: { startPage: undefined } });
  try {
    const today = page.locator('.today'), next = today.locator('.today-next'), line = (/** @type {string} */ t) => today.locator('.today-lines button', { hasText: t });
    await expect(next).toContainText('Review “Undertow”');
    await expect(line('The overnight run wrote 2 chapters')).toContainText('2 of 3 written');
    await expect(line('Draft: Salt')).toBeVisible();
    await expect(line('Undertow')).toHaveCount(0);   // said once
    await page.screenshot({ path: 'test-results/today.png' });
    await next.click();
    await expect(page.getByRole('dialog', { name: 'Review draft Undertow' })).toBeVisible();
    await page.getByTitle('Close (the draft stays open)').click();
    await page.keyboard.press('Alt+ArrowLeft');
    await line('Carry on with chapter 3').click();
    await expect(page.locator('.file-row .file.on .n')).toHaveText('3');
    await page.locator('.nav').getByRole('button', { name: 'Today', exact: true }).click();
    await today.getByRole('button', { name: 'Choose the first page' }).click();
    await page.getByLabel('A novel opens with').selectOption('write');
    await page.locator('.nav').getByRole('button', { name: 'Library', exact: true }).click();
    await page.locator('.tile').first().click();
    await expect(page.locator('.write .file-row').first()).toBeVisible();
    await expect(today).toHaveCount(0);
  } finally { await app.close(); }
});
