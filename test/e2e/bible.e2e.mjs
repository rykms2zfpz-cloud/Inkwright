// ADR 043: editing the Story Bible in the Write view keeps its tables, quotes and lists; a file the Write view would
// change opens in the Markdown view instead.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';
import { sameMarkdown } from '../../src/mdSafe.js';

const BIBLE = [
  '# Story Bible — Test', '',
  '> **What this is:** the single source of truth.', '> When the two disagree, the bible wins.', '',
  '## 1. Series core', '- **Logline**: A lamplighter finds a lamp.', '- **Premise / hook**: Lamps under the sea.', '',
  '## 4. Characters — supporting & minor cast', '| Name | Role | Status |', '|---|---|---|', '| Tamsin | Friend | alive |', '',
  '## 6. Places', '### Saltmere', '- **Mood:** tar and salt', '',
].join('\n');

async function openRef(page, name) {
  await page.locator('summary', { hasText: 'Reference' }).click();
  await page.locator('.files .file', { hasText: name }).first().click();
}

test('Story Bible: typing in the Write view keeps tables, quotes and lists', async () => {
  const dir = tempNovel();
  const file = path.join(dir, 'Story Bible.md');
  fs.writeFileSync(file, BIBLE);
  const { app, page } = await launch({ novel: dir, width: 1600, height: 1000 });
  try {
    await openRef(page, 'Story Bible');
    await expect(page.locator('.ProseMirror table')).toBeVisible();
    await expect(page.locator('.md-kept')).toHaveCount(0);
    await page.locator('.ProseMirror li', { hasText: 'Lamps under the sea.' }).click();
    await page.keyboard.press('End');
    await page.keyboard.type(' Green ones.');
    await expect.poll(() => fs.readFileSync(file, 'utf8'), { timeout: 10000 }).toContain('Lamps under the sea. Green ones.');
    const saved = fs.readFileSync(file, 'utf8');
    expect(sameMarkdown(saved, BIBLE.replace('Lamps under the sea.', 'Lamps under the sea. Green ones.'))).toBe(true);
    expect(saved).toContain('| Tamsin | Friend | alive |');
    expect(saved).toContain('> When the two disagree, the bible wins.');
    expect(saved).not.toContain('> >');
  } finally { await app.close(); }
});

test('a file the Write view would change opens in the Markdown view, saved exactly as typed', async () => {
  const dir = tempNovel();
  const file = path.join(dir, 'Story Bible.md');
  const text = '# Bible\n\n<div class="box">Kept as HTML</div>\n\nA line.\n';
  fs.writeFileSync(file, text);
  const { app, page } = await launch({ novel: dir, width: 1600, height: 1000 });
  try {
    await openRef(page, 'Story Bible');
    await expect(page.locator('.md-kept')).toContainText('Shown as Markdown so nothing changes');
    const area = page.locator('textarea.md-area');
    await area.click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('Another line.\n');
    await expect.poll(() => fs.readFileSync(file, 'utf8'), { timeout: 10000 }).toBe(text + 'Another line.\n');
  } finally { await app.close(); }
});
