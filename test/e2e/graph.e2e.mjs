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

test('a long book: chapters folded into arcs, opened and closed again, and only what is on screen is drawn', async () => {
  const dir = tempNovel(), ch = path.join(dir, 'Chapters');
  for (const f of fs.readdirSync(ch)) fs.rmSync(path.join(ch, f));
  for (let i = 1; i <= 45; i++) fs.writeFileSync(path.join(ch, `${String(i).padStart(2, '0')} Part ${i}.md`), `# Part ${i}\n\nMara waited.\n`);
  fs.mkdirSync(path.join(dir, '.margin'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.margin', 'setup.json'), JSON.stringify({ title: 'Harbour', lists: { characters: [{ name: 'Mara', fields: {} }], arcs: [{ name: 'Dawn', fields: { span: 'Chapters 1–20' } }, { name: 'Noon', fields: { span: 'Chapters 21–44' } }] } }));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Story graph', exact: true }).click();
    const view = page.locator('.graph-view'), points = view.locator('.graph-canvas .node'), arc = view.locator('.graph-canvas .kind-arc');
    const chip = view.getByRole('button', { name: 'Fold chapters into arcs' });
    await expect(chip).toHaveAttribute('aria-pressed', 'true');                     // more than 40 chapters
    await expect(points).toHaveCount(4);                                            // two arcs, chapter 45, Mara
    await expect(arc.locator('text')).toHaveText(['Dawn', 'Noon']);
    // a chapter from the list, while its arc is folded
    await view.getByRole('button', { name: /^07 Part 7 · Chapter/ }).click();
    await expect(view.locator('.graph-details h3')).toHaveText('07 Part 7');
    await expect(view.locator('.graph-canvas .kind-arc.sel text')).toHaveText('Dawn');
    // a double click opens an arc
    await arc.filter({ hasText: 'Dawn' }).locator('rect').dblclick();
    await expect(points).toHaveCount(23);
    await expect(view.locator('.graph-canvas .kind-chapter.sel')).toHaveCount(0);
    await page.waitForTimeout(600); await page.screenshot({ path: 'test-results/graph-arcs.png' });
    // and the button on one of its chapters closes it; the same by keyboard
    await view.getByLabel('Find in the story graph').fill('Part 7'); await page.keyboard.press('Enter');
    await expect(view.locator('.graph-details h3')).toHaveText('07 Part 7');
    await view.getByRole('button', { name: 'Fold this arc again' }).press('Enter');
    await expect(points).toHaveCount(4);
    await expect(view.locator('.graph-details h4')).toHaveText('Chapters (20)');
    await view.getByRole('button', { name: 'Show its chapters' }).press('Enter');
    await expect(points).toHaveCount(23);
    await chip.click(); await expect(points).toHaveCount(46);                       // everything
    // zoomed in, what is off screen is not in the page; "Fit" brings it back
    await view.locator('.graph-canvas').hover({ position: { x: 5, y: 5 } });
    for (let i = 0; i < 12; i++) await page.mouse.wheel(0, -100);
    await expect.poll(() => points.count()).toBeLessThan(46);
    await view.getByRole('button', { name: 'Fit' }).click();
    await expect(points).toHaveCount(46);
  } finally { await app.close(); }
});
