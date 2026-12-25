// ADR 162: two pages side by side in the ultrawide layout.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { launchAt, tempNovel } from './app.mjs';

const fixture = () => {
  const dir = tempNovel(), file = path.join(dir, '.margin', 'inkwright', 'outline.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ version: 2, total: 4, chapters: [{ number: 1, title: 'One', written: true }, { number: 2, title: 'Two', written: true }, { number: 4, title: 'The Gate', scenes: [{ title: 'The question', cast: ['Mara'] }] }] }));
  return { dir, file };
};
const sheet = name => ({ schemaVersion: 1, id: name.toLowerCase(), name, aliases: [], sex: 'other', role: 'Keeper', ancestry: [{ race: 'human', share: 1 }], look: {}, traits: [], handicaps: [], relations: [], notes: '' });

test('the outline beside the text: choosing on one side shows on the other, changes arrive there, and the menu swaps', async () => {
  const { dir } = fixture(), { app, page } = await launchAt({ novel: dir, width: 3440, height: 1392 });
  try {
    await page.evaluate(s => window.inkwright.invoke('cast.save', [s]), sheet('Mara'));
    await page.getByRole('button', { name: 'Two pages', exact: true }).click();
    const main = page.locator('main.main'), beside = page.getByRole('region', { name: 'The second page' }), nav = page.locator('.nav');
    await expect(main.locator('.write')).toBeVisible();
    await expect(beside.locator('.story-outline')).toBeVisible();   // the partner of Write
    // a chapter clicked in the outline opens in the editor on the other side; the outline stays
    await beside.locator('[data-chapter="1"]').getByRole('button', { name: 'One' }).click();
    const first = fs.readdirSync(path.join(dir, 'Chapters')).sort()[0].replace(/\.md$/, '');
    await expect(main.locator('.files .file.on, .files .on')).toContainText(first.replace(/^\d+\s*[-.]?\s*/, ''));
    await expect(beside.locator('.story-outline')).toBeVisible();
    // a scene removed in the outline is gone in the Scenes tab next to the editor
    await main.locator('.side .tabs').first().getByRole('button', { name: 'Scenes' }).click();
    await main.getByLabel('Chapter of the outline').selectOption('4');
    await expect(main.locator('.scenes-panel')).toContainText('The question');
    await beside.locator('[data-chapter="4"] summary').click();
    // a name in the outline opens its sheet on the other side
    await beside.locator('[data-chapter="4"]').getByRole('button', { name: 'Mara' }).click();
    await expect(main.locator('.cast')).toBeVisible();
    await expect(main.getByLabel('Name', { exact: true })).toHaveValue('Mara');
    await page.keyboard.press('Alt+ArrowLeft');
    await expect(main.locator('.write')).toBeVisible();
    await main.locator('.side .tabs').first().getByRole('button', { name: 'Scenes' }).click();
    await main.getByLabel('Chapter of the outline').selectOption('4');
    await beside.getByRole('button', { name: 'Remove scene 1' }).click();
    await expect(main.locator('.scenes-panel')).toContainText('No scenes yet.');
    // Ctrl+Z belongs to the side the author last used
    await beside.locator('h1').click();
    await page.keyboard.press('Control+z');
    await expect(main.locator('.scenes-panel')).toContainText('The question');
    // the menu opens the page that is beside: they change places
    await nav.getByRole('button', { name: 'Story outline', exact: true }).click();
    await expect(main.locator('.story-outline')).toBeVisible();
    await expect(beside.locator('.write')).toBeVisible();
    await page.screenshot({ path: 'test-results/two-pages.png' });
    await beside.getByLabel('Page on this side').selectOption('world');
    await expect(beside.locator('.world')).toBeVisible();
    // F6 reaches the second page as one area, and leaves it again
    const inside = () => page.evaluate(() => !!document.activeElement?.closest('.beside'));
    await nav.getByRole('button', { name: 'Story outline', exact: true }).focus();
    await page.keyboard.press('F6'); expect(await inside()).toBe(false);
    await page.keyboard.press('F6'); expect(await inside()).toBe(true);
    await page.keyboard.press('F6'); expect(await inside()).toBe(false);
    await beside.getByRole('button', { name: 'Close the second page' }).click();
    await expect(beside).toHaveCount(0);
  } finally { await app.close(); }
});

test('what is typed on one side is saved before the other side changes anything, and one page comes back in a narrow window', async () => {
  const { dir } = fixture(), { app, page } = await launchAt({ novel: dir, width: 3440, height: 1392, settings: { beside: 'outline' } });
  try {
    const main = page.locator('main.main'), beside = page.getByRole('region', { name: 'The second page' }), prose = main.locator('.editor-content .prose');
    await prose.click(); await page.keyboard.press('Control+End'); await page.keyboard.type(' Typed beside the outline.');
    await beside.locator('h1').click();
    const text = () => fs.readdirSync(path.join(dir, 'Chapters')).map(f => fs.readFileSync(path.join(dir, 'Chapters', f), 'utf8')).join('\n');
    await expect.poll(text).toContain('Typed beside the outline.');
    await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0], z = w.webContents.getZoomFactor(); w.setContentSize(Math.floor(1500 * z), Math.floor(1000 * z)); });
    await expect(beside).toHaveCount(0);
    await expect(prose).toContainText('Typed beside the outline.');
    await expect(page.getByRole('button', { name: 'Two pages', exact: true })).toHaveCount(0);
  } finally { await app.close(); }
});

test('the roadmap and Revise beside a page that changes: a renamed chapter, a card still being saved, a fixed line', async () => {
  const dir = tempNovel(), names = fs.readdirSync(path.join(dir, 'Chapters')).filter(f => f.endsWith('.md')).sort(), map = path.join(dir, '.margin', 'roadmap.json');
  fs.mkdirSync(path.dirname(map), { recursive: true });
  fs.writeFileSync(map, JSON.stringify({ version: 1, nodes: [{ id: 'key', kind: 'thread', title: 'The brass key', summary: '', chapter: `Chapters/${names[0]}`, status: 'open', x: 0, y: 0 }], links: [] }));
  fs.writeFileSync(path.join(dir, 'Chapters', names[0]), '# Arrival\n\nShe opened the the door.\n');
  const { app, page } = await launchAt({ novel: dir, width: 3440, height: 1392, settings: { beside: 'roadmap' } });
  try {
    const main = page.locator('main.main'), beside = page.getByRole('region', { name: 'The second page' }), node = () => JSON.parse(fs.readFileSync(map, 'utf8')).nodes[0];
    const card = beside.locator('.react-flow__node', { hasText: 'The brass key' });
    await expect(card).toBeVisible();
    const row = main.locator('.file-row', { hasText: 'Arrival' }); await row.hover(); await row.getByTitle('Rename').click();
    await main.locator('.file-row input').fill('The Quay'); await page.keyboard.press('Enter');
    await expect.poll(() => node().chapter).toContain('The Quay');
    await card.click();
    await beside.getByLabel('Title', { exact: true }).fill('The iron key');
    await expect.poll(() => node().title).toBe('The iron key');
    expect(node().chapter).toContain('The Quay');   // not the name from before
    // the card is not saved yet when the author goes to the other page: that page shows it all the same
    await page.locator('.nav').getByRole('button', { name: 'Revise', exact: true }).click();
    const open = main.locator('.revise-promises');
    await expect(open).toContainText('The iron key');
    await beside.getByLabel('Title', { exact: true }).fill('The silver key');
    await main.locator('.revise-page h2').click();
    await expect(open).toContainText('The silver key');
    // a line fixed in the chapter is no longer pointed at
    await main.getByRole('button', { name: /^Last polish/ }).click();
    await expect(main.locator('.revise-found')).toContainText('the the');
    await beside.getByLabel('Page on this side').selectOption('write');
    await beside.locator('.file-row', { hasText: 'The Quay' }).locator('.file').click();
    const prose = beside.locator('.editor-content .prose');
    await prose.locator('p').first().click(); await page.keyboard.press('Home'); await page.keyboard.press('Shift+End'); await page.keyboard.type('She opened the door.');
    await main.locator('.revise-page h2').click();
    await expect(main.locator('.revise-page')).toContainText('Nothing stands out here');
    await expect(main.locator('.revise-found')).toHaveCount(0);
  } finally { await app.close(); }
});
