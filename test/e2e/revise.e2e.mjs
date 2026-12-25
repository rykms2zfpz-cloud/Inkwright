// Revision passes (ADR 117): a question, chapter by chapter, ticks that stay, and the way to the line in Write and back.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

test('revise: openings ticked off, a doubled word shown in Write, left alone, and a question of one’s own', async () => {
  const dir = tempNovel(), chapters = path.join(dir, 'Chapters'), names = fs.readdirSync(chapters).filter(f => f.endsWith('.md')).sort();
  fs.writeFileSync(path.join(chapters, names[1]), `# Two\n\nMara woke before the bell.\n\n${'The tide was out. '.repeat(60)}\n\nShe opened the the door.\n`);
  const store = () => JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'inkwright', 'revision.json'), 'utf8'));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950 });
  page.on('dialog', d => d.accept());
  try {
    const nav = page.locator('.nav'), view = page.locator('.revise');
    for (const height of [1000, 1081, 950]) {   // one page more in the menu: it still fits without a scroll bar
      await app.evaluate(({ BrowserWindow }, h) => BrowserWindow.getAllWindows()[0].setContentSize(1500, h), height);
      await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.sidebar, .sidebar *, .nav, .nav *')].filter(e => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)).length), { message: `height ${height}` }).toBe(0);
    }
    await nav.getByRole('button', { name: 'Revise', exact: true }).click();
    await view.getByRole('button', { name: /^Openings/ }).click();
    await view.getByRole('button', { name: /^Chapter 2,/ }).click();
    await expect(view.locator('.revise-text')).toContainText('Mara woke before the bell.');
    await expect(view.locator('.revise-found')).toContainText('waking up');
    await page.screenshot({ path: 'test-results/revise.png' });
    for (let i = 0; i < names.length; i++) await view.getByRole('button', { name: 'Done, next chapter' }).click();
    await expect(view.getByRole('button', { name: /^Openings/ })).toContainText(`${names.length} / ${names.length}`);
    expect(Object.keys(store().done.openings)).toHaveLength(names.length);

    await view.getByRole('button', { name: /^Last polish/ }).click();
    await view.getByRole('button', { name: /^Chapter 2,/ }).click();
    const item = view.locator('.revise-found li', { hasText: 'the the' });
    await item.getByRole('button', { name: 'Show in Write' }).click();
    await expect.poll(() => page.evaluate(() => String(window.getSelection()))).toBe('She opened the the door.');
    await nav.getByRole('button', { name: 'Revise', exact: true }).click();
    await expect(view.getByRole('button', { name: /^Chapter 2,/ })).toHaveAttribute('aria-pressed', 'true');
    await item.getByRole('button', { name: 'Leave it' }).click();
    await expect(item).toHaveCount(0);

    await view.getByLabel('Your own question').fill('Is it raining too often?');
    await view.getByRole('button', { name: 'Add' }).click();
    await expect(view.getByRole('heading', { level: 2 })).toHaveText('Is it raining too often?');
    await view.getByRole('button', { name: 'Done, next chapter' }).click();
    await view.getByRole('button', { name: 'Remove this question' }).click();
    await expect.poll(() => store().own.length).toBe(0);
  } finally { await app.close(); }
});

test('revise: the setups that are still open at a chapter, with a way to where they were set up', async () => {
  const dir = tempNovel(), names = fs.readdirSync(path.join(dir, 'Chapters')).filter(f => f.endsWith('.md')).sort(), at = i => `Chapters/${names[i]}`;
  fs.mkdirSync(path.join(dir, '.margin'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.margin', 'roadmap.json'), JSON.stringify({ version: 1, nodes: [{ id: 'key', kind: 'thread', title: 'The brass key', chapter: at(0), status: 'open' }], links: [] }));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950 });
  try {
    const view = page.locator('.revise'), open = view.locator('.revise-promises');
    await page.locator('.nav').getByRole('button', { name: 'Revise', exact: true }).click();
    await view.getByRole('button', { name: /^Chapter 2,/ }).click();
    await expect(open).toHaveAttribute('open', '');   // the question about threads stands open
    await expect(open).toContainText('The brass key: set up in chapter 1. Nothing after this comes back to it.');
    await page.screenshot({ path: 'test-results/promises.png' });
    await view.getByRole('button', { name: /^Openings/ }).click();
    await view.getByRole('button', { name: /^Chapter 2,/ }).click();   // a new question begins at the first chapter
    await expect(open).not.toHaveAttribute('open', '');
    await open.locator('summary').click();
    await open.getByRole('button', { name: 'chapter 1' }).click();
    await expect(page.locator('.files .on')).toContainText('Arrival');
  } finally { await app.close(); }
});
