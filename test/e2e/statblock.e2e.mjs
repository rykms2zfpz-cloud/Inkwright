// LitRPG stat blocks (ADR 042): insert one from the toolbar; it is saved as a ```stat-<kind> fence and shown as a box.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

test('insert a Skill stat block: saved as a stat-skill fence, shown as a box in the e-book preview', async () => {
  const dir = tempNovel();
  const { app, page } = await launch({ novel: dir, width: 1600, height: 1000 });
  try {
    await page.locator('.files .file', { hasText: 'Arrival' }).first().click();
    await page.locator('.ProseMirror p').last().click();
    await page.locator('[data-tour="stat-block"]').hover();
    await page.locator('[data-tour="stat-block"] .menu').getByRole('button', { name: 'Skill' }).click();
    await expect(page.locator('.ProseMirror pre code.language-stat-skill')).toContainText('Rank:');
    const file = path.join(dir, 'Chapters', '01 Arrival.md');
    await expect.poll(() => fs.readFileSync(file, 'utf8'), { timeout: 10000 }).toContain('```stat-skill\n[Skill: ]\nRank:');
    await page.getByRole('button', { name: 'E-book' }).click();
    await expect(page.locator('.ebook pre code.language-stat-skill')).toBeVisible();
  } finally { await app.close(); }
});
