// Reference books (ADR 063): add a folder, rate a book, try a scene, block a passage, remove the book. Throwaway profile.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import JSZip from 'jszip';
import { launch, tempNovel } from './app.mjs';

test('Story bibles: add a folder, search, read, copy, remove', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-bibles-'));
  const entry = (section, subject, fact) => ({ section, subject, fact, book: 1, chapter: 3, quote: 'the bell rang twice' });
  fs.mkdirSync(path.join(dir, 'The Sand Bell')); fs.mkdirSync(path.join(dir, 'Broken'));
  fs.writeFileSync(path.join(dir, 'Broken', 'story-bible.json'), '{');
  fs.writeFileSync(path.join(dir, 'The Sand Bell', 'story-bible.json'), JSON.stringify({ title: 'The Sand Bell', author: 'Test Author', series: 'sand-bell', by: 'me', note: ['Made up.'],
    entries: [entry('2. World rules', 'Bell law', 'Nobody may speak while it rings.'), entry('3. Main cast', 'Keeper', 'Rings the bell at dusk.')] }));
  const { app, page } = await launch({ novel: tempNovel(), width: 1400, height: 1000 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Reference books', exact: true }).click();
    const shelf = page.getByRole('region', { name: 'Story bibles' });
    await expect(shelf).toContainText('No story bibles yet.');
    await app.evaluate(({ dialog }, d) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [d] }); }, dir);
    await shelf.getByRole('button', { name: 'Add a folder of story bibles…' }).click();
    await expect(shelf).toContainText('1 story bible, 2 entries');
    await expect(shelf.getByRole('alert')).toContainText('Broken: the file is not readable JSON');
    await shelf.getByLabel('Search all story bibles').fill('bell dusk');
    await shelf.getByRole('button', { name: 'Search all' }).click();
    const found = shelf.getByRole('list', { name: 'Entries found' });
    await expect(found.getByRole('listitem')).toHaveCount(1);
    await expect(found).toContainText('The Sand Bell · 3. Main cast · chapter 3');
    await found.getByRole('button', { name: 'Copy: Keeper' }).click();
    await expect(page.getByText('Copied.')).toBeVisible();
    await shelf.getByLabel('Open a story bible').selectOption({ label: 'The Sand Bell' });
    const book = shelf.getByRole('article', { name: 'Story bible of The Sand Bell' });
    await book.getByText('2. World rules').click();
    await expect(book).toContainText('Nobody may speak while it rings.');
    if (process.env.SHOT_DIR) await shelf.screenshot({ path: path.join(process.env.SHOT_DIR, 'bible-shelf.png') });
    page.once('dialog', d => d.accept());
    await book.getByRole('button', { name: 'Remove' }).click();
    await expect(shelf).toContainText('No story bibles yet.');
    expect(fs.existsSync(path.join(dir, 'The Sand Bell', 'story-bible.json'))).toBe(true);
  } finally { await app.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Reference books: add a folder, try a scene, rate and remove', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-refs-'));
  const zip = new JSZip();
  zip.file('META-INF/container.xml', '<container><rootfiles><rootfile full-path="c.opf"/></rootfiles></container>');
  zip.file('a.xhtml', `<html><body><h1>One</h1>${Array.from({ length: 30 }, (_, i) => `<p>She fought the duel in the old arena while the crowd forgot to breathe, and bell ${i} rang over the sand.</p>`).join('')}</body></html>`);
  zip.file('c.opf', '<package><metadata><dc:title>The Sand Bell</dc:title><dc:creator>Test Author</dc:creator></metadata><manifest><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="a"/></spine></package>');
  fs.mkdirSync(path.join(dir, 'LitRPG'));
  fs.writeFileSync(path.join(dir, 'LitRPG', 'bell.epub'), await zip.generateAsync({ type: 'nodebuffer' }));
  const { app, page } = await launch({ novel: tempNovel(), width: 1400, height: 1000 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Reference books', exact: true }).click();
    await expect(page.getByText('No books yet.')).toBeVisible();
    await app.evaluate(({ dialog }, d) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [d] }); }, dir);
    await page.getByRole('button', { name: 'Add a folder of books…' }).click();
    const books = page.getByRole('region', { name: 'Books', exact: true });
    await expect(books).toContainText('The Sand Bell', { timeout: 20000 });
    await expect(books).toContainText('LitRPG');

    await page.getByLabel('Try it: describe a scene').fill('A duel in the arena before a crowd.');
    await page.getByRole('button', { name: 'Find passages' }).click();
    const passage = page.getByRole('article', { name: 'Passage from The Sand Bell' });
    await expect(passage).toContainText('matches: duel');
    if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'references.png') });
    await passage.getByRole('button', { name: 'Never use this passage' }).click();
    await expect(page.getByText('Nothing in your books fits this scene well enough.')).toBeVisible();

    // the passage hidden above is found, read whole and brought back in the scene browser
    const finder = page.getByRole('region', { name: 'Find scenes' });
    const go = finder.getByRole('button', { name: 'Find scenes' });
    await finder.getByLabel('What happens in the scene').fill('duel arena');
    await finder.getByLabel('Only the ones I hid').check();
    await go.click();
    const scene = finder.getByRole('article', { name: 'Scene from The Sand Bell' });
    await expect(scene).toContainText('third person');
    await expect(scene).toContainText('not rated');
    await expect(scene).not.toContainText('bell 29');
    await scene.getByRole('button', { name: 'Read the whole passage' }).click();
    await expect(scene).toContainText('bell 29');
    if (process.env.SHOT_DIR) await finder.screenshot({ path: path.join(process.env.SHOT_DIR, 'scene-browser.png') });
    await scene.getByRole('button', { name: 'Use it again' }).click();
    await expect(finder).toContainText('No hidden passage fits.');
    await finder.getByLabel('Only the ones I hid').uncheck();
    await finder.getByLabel('Genre').selectOption('LitRPG');
    await go.click();
    await expect(scene).toBeVisible();
    await finder.getByLabel('Who tells it').selectOption('first');
    await go.click();
    await expect(finder).toContainText('No passage fits.');

    const notes = page.getByRole('region', { name: 'Scene notes' });
    await expect(notes).toContainText('0 notes so far');
    await expect(notes).toContainText('no names or sentences from a book');
    await expect(notes.getByRole('button', { name: 'Study more scenes' })).toBeEnabled();

    await expect(books).toContainText('1 without a rating');
    await expect(books).toContainText('with the title and author only');
    await expect(books.getByRole('button', { name: 'Look up ratings online' })).toBeEnabled();

    await books.getByLabel('Rating of The Sand Bell', { exact: true }).fill('4.6');
    await books.getByLabel('Number of ratings of The Sand Bell').fill('9000');
    await books.getByRole('button', { name: 'Save' }).click();
    await expect(books.getByRole('button', { name: 'Save' })).toHaveCount(0);
    await expect(books.getByLabel('Rating of The Sand Bell', { exact: true })).toHaveValue('4.6');
    await expect(books.getByRole('button', { name: 'Look up ratings online' })).toBeDisabled();

    page.once('dialog', d => d.accept());
    await books.getByRole('button', { name: 'Remove The Sand Bell' }).click();
    await expect(page.getByText('No books yet.')).toBeVisible();
    expect(fs.existsSync(path.join(dir, 'LitRPG', 'bell.epub'))).toBe(true);
  } finally { await app.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
