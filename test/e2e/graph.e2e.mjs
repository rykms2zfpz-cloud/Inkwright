// Story graph (ADR 031): the map shows chapters, the cast and roadmap entries with their links; a point shows its
// connections; "Save as Obsidian notes" writes linked notes into Story Notes, which never become chapters.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

test('story graph: points and links, details on click, Obsidian notes written and kept out of the chapter list', async () => {
  const dir = tempNovel();
  fs.mkdirSync(path.join(dir, '.margin'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.margin', 'setup.json'), JSON.stringify({ title: 'Harbour', lists: { characters: [{ name: 'Mara', fields: { age: '34', look: 'copper hair' } }] } }));
  fs.writeFileSync(path.join(dir, '.margin', 'roadmap.json'), JSON.stringify({ nodes: [
    { id: 'p', kind: 'place', title: 'harbour', summary: 'Grey stone quay.' },
    { id: 'e', kind: 'event', title: 'The count', chapter: 'Chapters/01 Arrival.md' },
  ], links: [{ from: 'p', to: 'e', kind: 'at' }] }));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Story graph', exact: true }).click();
    const view = page.locator('.graph-view');
    await expect(view).toContainText('6 entries');                                 // 3 chapters, Mara, harbour, the event
    await expect(view.locator('.graph-canvas .node')).toHaveCount(6);
    await expect(view.locator('.graph-canvas .edge').first()).toBeVisible();
    // the keyboard list jumps to a point and shows what it connects to
    await view.getByRole('button', { name: /^Mara · Character/ }).click();
    await expect(view.locator('.graph-details')).toContainText('Age: 34');
    await expect(view.locator('.graph-details')).toContainText('Connections (3)');
    await view.locator('.graph-details').getByRole('button', { name: /Arrival mentions this/ }).click();
    await expect(view.locator('.graph-details h3')).toHaveText('01 Arrival');
    // hiding chapters takes their points away
    await view.getByRole('button', { name: /^Chapters 3/ }).click();
    await expect(view.locator('.graph-canvas .node')).toHaveCount(3);

    await view.getByRole('button', { name: 'Save as Obsidian notes' }).click();
    await expect(page.locator('.toast')).toContainText('notes in the “Story Notes” folder');
    const note = fs.readFileSync(path.join(dir, 'Story Notes', 'Characters', 'Mara.md'), 'utf8');
    expect(note).toContain('[[Chapters/01 Arrival|01 Arrival]]');
    expect(fs.existsSync(path.join(dir, 'Story Notes', 'Harbour.md'))).toBe(true);
    expect(fs.existsSync(path.join(dir, '.obsidian', 'graph.json'))).toBe(true);
  } finally { await app.close(); }
});
