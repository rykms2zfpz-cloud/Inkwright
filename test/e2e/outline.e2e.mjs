// Story outline (ADR 038, 046): its own view between Plan and Write, from big to small (the whole story, the arcs,
// the chapters), every part editable; with "Writers follow this outline" on, Write next takes chapter N from it.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

test('the story outline: story, arcs and chapters shown and edited; the writers follow it once it is turned on', async () => {
  const dir = tempNovel();   // three chapters written, so the next one is chapter 4
  fs.mkdirSync(path.join(dir, '.margin', 'inkwright'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.margin', 'setup.json'), JSON.stringify({ title: 'Harbour', done: true, values: {}, lists: {} }));
  fs.writeFileSync(path.join(dir, '.margin', 'roadmap.json'), JSON.stringify({ nodes: [], links: [], cards: [{ id: 'card-old', title: 'Old card', synopsis: 'x', order: 4 }] }));
  const chapters = [4, 5, 6].map(n => ({ number: n, title: `Tide ${n}`, summary: `What happens in ${n}.`, happens: [`Mara does ${n}`, `Teo hides ${n}`], purpose: `Why ${n}`, basedOn: 1 }));
  fs.writeFileSync(path.join(dir, '.margin', 'inkwright', 'outline.json'), JSON.stringify({ version: 2, follow: false, total: 6, story: { text: 'Mara keeps the light and hides a smuggler.', rev: 1 },
    arcs: [{ name: 'The Wreck', from: 1, to: 6, summary: 'Teo washes ashore and Mara hides him.', rev: 1, basedOn: 1 }], chapters, warnings: [] }));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950 });
  try {
    const nav = page.locator('.nav');
    const labels = await nav.getByRole('button').allTextContents();
    expect(labels.findIndex(t => /Story outline/.test(t))).toBe(labels.findIndex(t => /^\W*Plan$/.test(t.trim())) + 1);
    await nav.getByRole('button', { name: 'Story outline', exact: true }).click();
    const view = page.locator('.story-outline');
    await expect(view).toContainText('Mara keeps the light and hides a smuggler.');
    await expect(view.locator('.outline-arc')).toContainText('The Wreck · chapters 1–6');
    await expect(view.locator('.outline-list > li')).toHaveCount(3);
    await expect(view).toContainText('Mara does 5');

    // a longer book than the outline covers is pointed out, not cut
    await expect(view.locator('.warn', { hasText: 'The outline covers' })).toHaveCount(0);
    await view.getByLabel('Chapters in the whole book').fill('1500');
    await expect(view).toContainText('The outline covers chapters 1–6, but the book has 1,500. They were made for 6: work the whole story and the arcs out again, or Add an arc for chapters 7–1500.');
    await view.getByLabel('Chapters in the whole book').fill('6');
    // edit the arc: its chapters are marked as possibly out of date
    await view.getByRole('button', { name: 'Edit arc The Wreck' }).click();
    await view.getByLabel('What happens in the arc').fill('Teo washes ashore; Mara lies to the revenue men.');
    await view.getByRole('button', { name: 'Save' }).click();
    await expect(view.locator('.outline-list .tag.warn')).toHaveCount(3);
    // edit a chapter by hand: it is the author's now
    await view.getByRole('button', { name: 'Edit chapter 5' }).click();
    await view.getByLabel('Chapter title').fill('The Lie');
    await view.getByRole('button', { name: 'Save' }).click();
    await expect(view).toContainText('The Lie');
    await expect(view.locator('.outline-list .tag.warn')).toHaveCount(2);

    // turn it on: Write next takes chapter 4 from the outline
    await view.getByLabel('Writers follow this outline').check();
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'inkwright', 'outline.json'), 'utf8')).follow).toBe(true);
    await nav.getByRole('button', { name: 'Write', exact: true }).click();
    await page.getByRole('button', { name: 'Write next' }).click();
    await expect(page.locator('.next-info')).toContainText('Story outline, chapter 4: Tide 4.');
    const map = JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'roadmap.json'), 'utf8'));
    expect(map.cards.map(c => c.id)).toEqual(['card-old']);
  } finally { await app.close(); }
});
