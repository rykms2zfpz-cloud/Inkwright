// Whole-book outline (ADR 038): a made outline is shown chapter by chapter, can be edited, and becomes the chapter plan.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

test('the outline shows every chapter with what must happen; "Use as my chapter plan" turns it into chapter cards', async () => {
  const dir = tempNovel();
  fs.mkdirSync(path.join(dir, '.margin', 'inkwright'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.margin', 'setup.json'), JSON.stringify({ title: 'Harbour', done: true, values: {}, lists: {} }));
  fs.writeFileSync(path.join(dir, '.margin', 'roadmap.json'), JSON.stringify({ nodes: [], links: [], cards: [{ id: 'card-old', title: 'Old card', synopsis: 'x', order: 4 }] }));
  const chapters = [4, 5, 6].map(n => ({ number: n, title: `Tide ${n}`, happens: [`Mara does ${n}`, `Teo hides ${n}`], purpose: `Why ${n}` }));
  fs.writeFileSync(path.join(dir, '.margin', 'inkwright', 'outline.json'), JSON.stringify({ version: 1, status: 'draft', by: 'claude', created: new Date().toISOString(), from: 4, total: 6, chapters, warnings: [] }));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Roadmap', exact: true }).click();
    await page.getByRole('button', { name: 'Outline the whole book…' }).click();
    const dlg = page.getByRole('dialog', { name: 'Outline the whole book' });
    await expect(dlg.locator('.outline-list > li')).toHaveCount(3);
    await expect(dlg).toContainText('Mara does 5');
    await dlg.getByRole('button', { name: 'Edit chapter 5' }).click();
    await dlg.getByLabel('Chapter title').fill('The Lie');
    await dlg.getByRole('button', { name: 'Save' }).click();
    await expect(dlg).toContainText('The Lie');
    page.once('dialog', d => d.accept());
    await dlg.getByRole('button', { name: 'Use as my chapter plan' }).click();
    await expect(dlg).toContainText('in use as your chapter plan');
    const map = JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'roadmap.json'), 'utf8'));
    expect(map.cards.map(c => c.title)).toEqual(['Tide 4', 'The Lie', 'Tide 6']);
    expect(map.cards[1].synopsis).toContain('Must happen: Mara does 5; Teo hides 5.');
  } finally { await app.close(); }
});
