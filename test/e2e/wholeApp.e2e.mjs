// One walk through the whole app, as an author goes through it (plan for the night of 24 December, 1.3): a new novel, plan, outline, cast,
// two chapters from the writer, one by hand, a rename, a search, reading aloud, publishing, the e-book, and everything again after a restart.
// The other tests look at one page each; this one looks for what gets lost between them.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'node:module';
import { launch } from './app.mjs';
import { fakeOllama } from '../fakes/ollama.mjs';

const require = createRequire(import.meta.url);
const NIGHTS = ['The Lamp', 'The Wreck'];
const plan = (/** @type {number} */ n) => ({ title: NIGHTS[(n - 1) % 2], scenes: [{ summary: `Mara and the ${NIGHTS[(n - 1) % 2]}.`, cast: ['Mara'], mature: 'none', words: 1400, beats: [{ goal: 'one', words: 700 }, { goal: 'two', words: 700 }] }] });

test('the whole way: from an empty shelf to an e-book, and nothing is missing after a restart', async () => {
  test.setTimeout(120000);
  const ollama = await fakeOllama({ plan, beat: n => `Beat number ${n}. Mara looked at the ${n % 2 ? 'grey harbour' : 'broken mast'}. ${'The lamp burned on over the water. '.repeat(70)}`.trim(), beatMs: 5 });
  const settings = { backend: 'ollama', ollamaHost: ollama.host, ollamaModel: 'fake-writer:12b', helperModel: '' };
  let { app, page, userData } = await launch({ width: 1500, height: 1000, settings });
  const errors = /** @type {string[]} */ ([]);
  const watch = (/** @type {import('@playwright/test').Page} */ p) => { p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); };
  const go = (/** @type {string} */ name) => page.locator('.nav').getByRole('button', { name, exact: true }).click();
  watch(page); page.setDefaultTimeout(15000);
  try {
    // a new novel
    await page.getByRole('button', { name: 'New novel' }).first().click();
    await page.getByLabel(/^Working title/).fill('Harbour Light');
    await page.getByRole('button', { name: 'Create and start planning' }).click();
    await expect(page.locator('.titlebar .tb-novel')).toContainText('Harbour Light');
    const novel = path.join(userData, 'Novels', fs.readdirSync(path.join(userData, 'Novels'))[0]);
    const data = (/** @type {string} */ f) => JSON.parse(fs.readFileSync(path.join(novel, '.margin', f), 'utf8'));
    const chapters = () => fs.readdirSync(path.join(novel, 'Chapters')).filter(f => f.endsWith('.md')).sort();

    // a character
    await go('Cast');
    await page.getByRole('button', { name: /New character/ }).first().click();
    await page.getByLabel('Name of the new character').fill('Mara');
    await page.getByLabel('Name of the new character').press('Enter');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => fs.existsSync(path.join(novel, '.margin', 'inkwright', 'cast', 'mara.json'))).toBe(true);

    // the Story Bible, written in another program while Inkwright is open
    fs.writeFileSync(path.join(novel, 'Story Bible.md'), '# Story Bible\r\n\r\n## Mara\r\nAge: 30. Keeps the light.\r\n');

    // two chapters from the writer, taken into the book
    await go('Write');
    const side = page.locator('.side');
    await side.getByLabel('How many chapters to write').fill('2');
    await side.getByRole('button', { name: 'Write 2 chapters' }).click();
    await expect(side.locator('.local-draft .row', { hasText: 'Draft:' })).toHaveCount(2, { timeout: 40000 });
    for (const left of [1, 0]) {
      await side.locator('.local-draft').getByRole('button', { name: 'Review' }).first().click();
      const dlg = page.getByRole('dialog', { name: /Review draft/ });
      await dlg.getByRole('button', { name: 'Accept all' }).click();
      await dlg.getByRole('button', { name: 'Put into a new chapter' }).click();
      await expect(dlg).toHaveCount(0);
      await expect(side.locator('.local-draft .row', { hasText: 'Draft:' })).toHaveCount(left);
    }
    await expect.poll(() => chapters().length).toBe(2);
    expect(chapters().map(f => NIGHTS.findIndex(t => f.includes(t)))).toEqual([0, 1]);   // in the order they were written

    // one by hand, named while it is made, and a sentence that is searched for later
    await page.getByTitle('New chapter').click();
    await page.locator('.file-row input').fill('The Quay'); await page.keyboard.press('Enter');
    await expect.poll(() => chapters().filter(f => /The Quay/.test(f)).length).toBe(1);
    await page.locator('.tiptap').click(); await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter'); await page.keyboard.type('Mara found a brass thimble. "Mine," she said.');
    await expect.poll(() => fs.readFileSync(path.join(novel, 'Chapters', chapters().find(f => /The Quay/.test(f)) || ''), 'utf8')).toContain('brass thimble');

    // the first one gets another name: its summary, its history and who wrote it stay with it
    const was = `Chapters/${chapters()[0]}`, wrote = data('inkwright/provenance.json').chapters[was];
    expect(wrote).toBeTruthy();
    const row = page.locator('.file-row', { hasText: NIGHTS[0] }); await row.hover(); await row.getByTitle('Rename').click();
    await page.locator('.file-row input').fill('The Lantern'); await page.keyboard.press('Enter');
    await expect.poll(() => chapters().some(f => /The Lantern/.test(f))).toBe(true);
    const now = `Chapters/${chapters()[0]}`;
    expect(now).toMatch(/The Lantern/);
    expect(data('inkwright/provenance.json').chapters[now]).toBeTruthy(); expect(data('inkwright/provenance.json').chapters[was]).toBeUndefined();
    await expect.poll(() => data('chapter-log.json').map((/** @type {any} */ e) => e.path).includes(now)).toBe(true);

    // found again from another page
    await go('Notes desk');
    await page.keyboard.press('Control+K');
    await page.locator('.palette input').fill('brass thimble');
    await page.locator('.palette-item', { has: page.locator('mark') }).first().click();
    await expect(page.locator('.tiptap')).toContainText('brass thimble');

    // read aloud, and stopped by leaving the page
    await page.getByRole('button', { name: 'Read aloud' }).click();
    await expect(page.getByRole('group', { name: 'Read aloud' })).toBeVisible();

    // every other page opens without an error
    for (const name of ['Plan', 'Story outline', 'Power system', 'Universe', 'Roadmap', 'Story graph', 'Style & voice', 'Revise', 'Images']) { await go(name); await expect(page.locator('main')).not.toBeEmpty(); await page.waitForTimeout(150); }

    // publish: one is posted
    await go('Publish');
    const rows = page.locator('table tr', { has: page.getByRole('button', { name: 'Mark posted' }) });
    await expect(rows).toHaveCount(3);
    await rows.first().getByRole('button', { name: 'Mark posted' }).click();
    await expect(rows).toHaveCount(2);

    // the e-book has all three, in order, with their names
    const epub = path.join(userData, 'book.epub');
    await app.evaluate(({ dialog, shell }, file) => { dialog.showSaveDialog = /** @type {any} */ (async () => ({ canceled: false, filePath: file })); shell.showItemInFolder = () => {}; }, epub);
    await go('Book');
    await page.getByRole('button', { name: 'E-book (EPUB)' }).click();
    await expect(page.locator('.toast', { hasText: '3 chapters' })).toBeVisible();   // where Windows has no voice, its message is still there too
    const zip = await require('jszip').loadAsync(fs.readFileSync(epub)), nav = await zip.file('OEBPS/nav.xhtml').async('string');
    expect([...nav.matchAll(/<a [^>]*>([^<]+)<\/a>/g)].map(m => m[1]).filter(t => /Lantern|Wreck|Quay/.test(t))).toEqual(['The Lantern', 'The Wreck', 'The Quay']);

    // closed and opened again: the same book, the same counts
    const count = () => ({ chapters: chapters(), log: data('chapter-log.json').length, cast: fs.readdirSync(path.join(novel, '.margin', 'inkwright', 'cast')).length, posted: Object.keys(data('schedule.json').posted), wrote: Object.keys(data('inkwright/provenance.json').chapters).sort(), text: chapters().map(f => fs.readFileSync(path.join(novel, 'Chapters', f), 'utf8')) });
    const before = count(), words = await page.evaluate(() => /** @type {any} */ (window).inkwright.invoke('publish.plan', []).then((/** @type {any} */ r) => r.value));
    await app.close();
    ({ app, page } = await launch({ userData, width: 1500, height: 1000 }));
    watch(page); page.setDefaultTimeout(15000);
    await page.locator('.tile').first().click();
    await expect(page.locator('.titlebar .tb-novel')).toContainText('Harbour Light');
    await go('Write');
    await expect(page.locator('.file-row')).toHaveCount(3);
    expect(count()).toEqual(before);
    expect(await page.evaluate(() => /** @type {any} */ (window).inkwright.invoke('publish.plan', []).then((/** @type {any} */ r) => r.value))).toMatchObject({ buffer: 2, wordsToday: words.wordsToday });
  } finally { await app.close(); await ollama.close(); }
  expect(errors).toEqual([]);
});
