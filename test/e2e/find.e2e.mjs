// S3 (ADR 133): Ctrl+K finds words in the text and goes to exactly that place, also from another file with the same word.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

const selected = page => page.evaluate(() => { const s = window.getSelection(); const el = s?.anchorNode?.nodeType === 1 ? s.anchorNode : s?.anchorNode?.parentElement; const r = s?.rangeCount ? s.getRangeAt(0).getBoundingClientRect() : null;
  return { text: String(s), para: el?.closest('p, h1, li')?.textContent || '', seen: !!r && r.height > 0 && r.top > 0 && r.bottom < innerHeight }; });

test('Ctrl+K finds words in the text and selects the place in the editor', async () => {
  const novel = tempNovel();
  const far = Array.from({ length: 60 }, (_, i) => `Paragraph ${i} about the grey sea.`).join('\n\n');
  fs.writeFileSync(path.join(novel, 'Chapters', '01 Arrival.md'), '# Arrival\n\nA brass thimble lay here.\n');
  fs.writeFileSync(path.join(novel, 'Chapters', '02 The Ledger.md'), `# The Ledger\n\nOne *brass* thimble.\n\n${far}\n\nHer second brass thimble didn’t shine.\n`);
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  try {
    await page.locator('.files .file', { hasText: 'Arrival' }).first().click();
    await expect(page.locator('.ProseMirror')).toContainText('A brass thimble');
    await page.keyboard.press('Control+K');
    await page.locator('.palette input').fill('brass thimble');
    await expect(page.locator('.palette-note')).toHaveText('3 places in 2 files.');
    const places = page.locator('.palette-item', { has: page.locator('mark') });
    await expect(places).toHaveCount(3);
    await expect(places.nth(2)).toContainText('Her second brass thimble didn’t shine.');
    await page.screenshot({ path: 'test-results/find-text.png' });
    await places.nth(2).click();
    await expect(page.locator('.palette')).toHaveCount(0);
    await expect.poll(() => selected(page)).toEqual({ text: 'brass thimble', para: 'Her second brass thimble didn’t shine.', seen: true });

    // the same file is open already: another place in it, with the keyboard
    await page.keyboard.press('Control+K');
    await page.locator('.palette input').fill("one brass thimble");
    await expect(page.locator('.palette-note')).toHaveText('1 place in 1 file.');
    await places.first().hover(); await page.keyboard.press('Enter');
    await expect.poll(() => selected(page)).toMatchObject({ text: 'One brass thimble', seen: true });

    await page.keyboard.press('Control+K');
    await page.locator('.palette input').fill('thimble second');
    await expect(page.locator('.palette-note')).toContainText('Not word for word.');
    await page.locator('.palette input').fill('zebra crossing');
    await expect(page.locator('.palette-note')).toHaveText('Not in the text of the novel.');
    // searching and jumping changed nothing
    expect(fs.readFileSync(path.join(novel, 'Chapters', '02 The Ledger.md'), 'utf8')).toContain('One *brass* thimble.');
  } finally { await app.close(); }
});
