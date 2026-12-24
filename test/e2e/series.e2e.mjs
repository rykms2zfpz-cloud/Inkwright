// Series branding presets (HANDOFF Part 6.2; ADR 026): Book 1 saves its cover look as a preset and exports its cover;
// Book 2 (another novel folder, same PC) takes the look with its own accent colour, sees a changed title colour as
// drift, matches the series again, and the overview shows Book 1's exported cover next to Book 2's empty slot.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

/** @param {string} dir @param {string} title */
function bookFolder(dir, title) {
  fs.mkdirSync(path.join(dir, '.margin'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.margin', 'book.json'), JSON.stringify({ title, author: 'T. L. Writer', trim: '6x9' }));
  return dir;
}
const openBook = page => page.locator('.nav').getByRole('button', { name: 'Book', exact: true }).click();

test('series look: save it on Book 1, give it to Book 2 with its own accent, see drift, overview of both covers', async () => {
  test.setTimeout(120000);
  const one = bookFolder(tempNovel(), 'Embers');
  const two = bookFolder(tempNovel(), 'Storm');

  let { app, page, userData } = await launch({ novel: one, width: 1500, height: 1000 });
  try {
    await openBook(page);
    const studio = page.locator('.cover-studio');
    await studio.getByLabel('Series', { exact: true }).fill('The Ember Road');
    await studio.getByLabel('Title colour').fill('#ffeecc');
    await studio.getByLabel('Series preset name').fill('Ember Road');
    await studio.getByRole('button', { name: 'Save this look as a preset' }).click();
    await expect(studio.locator('.series-look')).toContainText('uses the series look Ember Road as Book 1');
    await studio.getByRole('button', { name: 'Export for KDP' }).click();
    await expect(page.locator('.toast').last()).toContainText('Upload/Covers', { timeout: 30000 });
  } finally { await app.close(); }

  // the same PC, the next book
  const s = JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8'));
  fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ ...s, recent: [two] }));
  ({ app, page } = await launch({ novel: two, userData, width: 1500, height: 1000 }));
  try {
    await openBook(page);
    const studio = page.locator('.cover-studio');
    await studio.getByRole('button', { name: 'Use for this book' }).click();
    await expect(studio.locator('.series-look')).toContainText('as Book 2');
    await expect(studio.getByLabel('Series', { exact: true })).toHaveValue('The Ember Road');
    await expect(studio.getByLabel('Title colour')).toHaveValue('#ffeecc');
    await expect(studio.getByLabel('Accent colour')).toHaveValue('#3a6ea5');   // Book 2's own colour

    await studio.getByLabel('Title colour').fill('#112233');
    await expect(studio.locator('.series-look')).toContainText('differs from the series look: title colour');
    await studio.getByRole('button', { name: 'Match the series' }).click();
    await expect(studio.getByLabel('Title colour')).toHaveValue('#ffeecc');
    await expect(studio.locator('.series-look')).not.toContainText('differs');

    await studio.getByRole('button', { name: 'Series overview' }).click();
    const ov = studio.getByLabel('Series overview');
    await expect(ov.getByAltText('Book 1: Embers')).toBeVisible();
    await expect(ov).toContainText('Not exported yet');
    await expect(ov).toContainText('Book 2 · Storm (this book)');
    await expect(ov.getByAltText('Book 1 at thumbnail size')).toBeVisible();
    // Book 1's folder was only read
    expect(fs.existsSync(path.join(one, '.margin', 'inkwright', 'covers', 'series.json'))).toBe(true);
    const link = JSON.parse(fs.readFileSync(path.join(two, '.margin', 'inkwright', 'covers', 'series.json'), 'utf8'));
    expect(link.number).toBe(2);
    expect(JSON.stringify(link)).not.toContain(path.basename(one));
  } finally { await app.close(); }
});
