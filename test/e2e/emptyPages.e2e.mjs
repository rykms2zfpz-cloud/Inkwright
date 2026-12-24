// A page with nothing in it says what it is for, has one button to start and leads to an example.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { launch, tempNovel } from './app.mjs';

test('empty pages: what the page is for, one button to start, an example', async () => {
  const dir = tempNovel();
  for (const f of fs.readdirSync(dir)) if (f !== 'Chapters') fs.rmSync(path.join(dir, f), { recursive: true, force: true });
  for (const f of fs.readdirSync(path.join(dir, 'Chapters'))) fs.rmSync(path.join(dir, 'Chapters', f), { recursive: true, force: true });
  const { app, page } = await launch({ novel: dir, width: 1600, height: 1000 });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  try {
    const go = name => page.locator('.nav').getByRole('button', { name, exact: true }).click(), empty = page.locator('.main .empty-page');
    for (const [name, start] of [['Story outline', 'Open Plan'], ['Cast', 'New character'], ['Roadmap', 'Add an event'], ['Story graph', 'Add people in Cast'], ['Notes desk', ''], ['Revise', 'Go to Write'], ['Write', 'New chapter']]) {
      await go(name);
      await expect(empty, name).toHaveCount(1);
      await expect(empty.locator('button.primary'), name).toHaveCount(start ? 1 : 0);
      if (start) await expect(empty.getByRole('button', { name: start, exact: true })).toBeVisible();
      await empty.getByRole('button', { name: 'See an example' }).click();
      await expect(page.locator('.help-md')).toContainText(name === 'Write' ? 'Write' : 'An example');
    }
    await go('Roadmap');
    await empty.getByRole('button', { name: 'Add an event' }).click();
    await expect(empty).toHaveCount(0);
    await go('Write');
    await empty.getByRole('button', { name: 'New chapter' }).click();
    await expect(page.locator('.ProseMirror')).toBeVisible();
    expect(errors).toEqual([]);
  } finally { await app.close(); }
});
