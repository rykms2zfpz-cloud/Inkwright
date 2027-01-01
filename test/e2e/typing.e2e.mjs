// The editor hands the chapter over every 0.3 s, not at every key (ADR 175). Whatever the author does inside that time, no word is lost.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

const file = (dir, name) => fs.readFileSync(path.join(dir, 'Chapters', name), 'utf8');
const row = (page, name) => page.locator('.files .file', { hasText: name }).first();
async function atEnd(page, name) {
  await row(page, name).click();
  await expect(page.locator('.prose h1')).toHaveText(name);
  await page.locator('.prose').focus();
  await page.keyboard.press('Control+End');
}

test('words typed just before another chapter, view or page is opened are kept, each in its own chapter', async () => {
  const novel = tempNovel(), { app, page } = await launch({ novel, width: 1600, height: 1000 });
  try {
    await atEnd(page, 'Arrival');
    await page.keyboard.insertText(' First words.');
    await row(page, 'The Ledger').click();
    await expect(page.locator('.prose h1')).toHaveText('The Ledger');
    await expect.poll(() => file(novel, '01 Arrival.md')).toContain('First words.');

    await atEnd(page, 'The Ledger');
    await page.keyboard.insertText(' Second words.');
    await page.locator('.seg').getByRole('button', { name: 'Markdown' }).click();
    await expect(page.locator('.md-area')).toHaveValue(/Second words\./);
    await page.locator('.seg').getByRole('button', { name: 'Write', exact: true }).click();
    await expect(page.locator('.prose')).toContainText('Second words.');

    await atEnd(page, 'Low Tide');
    await page.keyboard.insertText(' Third words.');
    await page.locator('.nav').getByRole('button', { name: 'Style & voice', exact: true }).click();
    await expect.poll(() => file(novel, '03 Low Tide.md')).toContain('Third words.');

    expect(file(novel, '02 The Ledger.md')).toContain('Second words.');
    for (const [name, own] of [['01 Arrival.md', 'First'], ['02 The Ledger.md', 'Second'], ['03 Low Tide.md', 'Third']]) expect(file(novel, name).match(/(First|Second|Third) words\./g)).toEqual([`${own} words.`]);
  } finally { await app.close(); }
});

test('typing on without a pause keeps every letter, the cursor and a copy for a crash', async () => {
  const novel = tempNovel(), { app, page } = await launch({ novel, width: 1600, height: 1000 });
  const line = ' ' + Array.from({ length: 60 }, (_, i) => `w${i}`).join(' ') + ' end.';
  try {
    await atEnd(page, 'Arrival');
    await app.evaluate(() => { const t = /** @type {any} */ (globalThis).inkwrightTest; t.kept = 0; const keep = t.api['recovery.keep']; t.api['recovery.keep'] = (...a) => { t.kept++; return keep(...a); }; });
    await page.keyboard.type(line, { delay: 12 });
    expect(await app.evaluate(() => /** @type {any} */ (globalThis).inkwrightTest.kept)).toBeGreaterThan(3);   // during the typing, not after it
    await expect(page.locator('.save')).toHaveText('Saved', { timeout: 10000 });
    expect(file(novel, '01 Arrival.md').trimEnd().endsWith(line)).toBe(true);
    await page.keyboard.type(' More.');
    await expect.poll(() => file(novel, '01 Arrival.md').trimEnd().endsWith(`${line} More.`)).toBe(true);
  } finally { await app.close(); }
});
