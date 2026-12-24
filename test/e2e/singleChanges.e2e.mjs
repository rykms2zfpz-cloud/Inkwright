// T2 (ADR 149): what the AI changed can be taken or left one change at a time, in a rewritten passage and in the agent's review.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'node:module';
import { launch, tempNovel } from './app.mjs';
import { fakeOllama } from '../fakes/ollama.mjs';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const axe = async (/** @type {any} */ page, /** @type {string} */ where) => {
  await page.evaluate(AXE);
  const r = await page.evaluate((/** @type {string} */ w) => /** @type {any} */ (window).axe.run(w, { runOnly: ['wcag2a', 'wcag2aa'] }), where);
  expect(r.violations.map((/** @type {any} */ v) => `${v.id}: ${v.nodes.map((/** @type {any} */ x) => x.target).join(', ')}`)).toEqual([]);
};

test('a rewritten passage: one change is left out with the keyboard, and italics in the kept words stay', async () => {
  const ollama = await fakeOllama({ say: 'The tide rolled in. Mara waited by the *lamp*. It was icy.' });
  const dir = tempNovel(), file = path.join(dir, 'Chapters', '01 Arrival.md');
  fs.writeFileSync(file, '# Arrival\n\nThe *tide* came in. Mara waited by the *lamp*. It was cold.\n');
  const { app, page } = await launch({ novel: dir, width: 1400, height: 900, settings: { backend: 'ollama', ollamaHost: ollama.host, ollamaModel: 'fake-writer:12b', helperModel: '' } });
  try {
    await page.locator('.files').getByText('Arrival').click();
    await expect(page.locator('.prose')).toContainText('It was cold.');
    await page.locator('.prose p').first().click(); await page.keyboard.press('Home'); await page.keyboard.press('Shift+End');
    await page.getByRole('button', { name: 'Rewrite selection' }).hover();
    await page.getByRole('button', { name: 'More tension' }).click();
    const list = page.getByRole('group', { name: 'The changes, one by one' }), one = list.getByRole('button');
    await expect(one).toHaveCount(2);
    await expect(one.first()).toBeFocused();
    await expect(page.locator('.modal').getByRole('button', { name: 'Use it' })).toBeVisible();
    await page.keyboard.press('r');
    await expect(one.first()).toHaveText(/The \*tide\* came in\./);
    await expect(one.nth(1)).toBeFocused();
    await page.screenshot({ path: 'test-results/single-changes.png' });
    await axe(page, '.modal');
    await page.locator('.modal').getByRole('button', { name: 'Use 1 of 2 changes' }).click();
    await expect.poll(() => fs.readFileSync(file, 'utf8')).toBe('# Arrival\n\nThe *tide* came in. Mara waited by the *lamp*. It was icy.\n');
  } finally { await app.close(); await ollama.close(); }
});

test('the agent’s review: a change is left out with a click, and only the others reach the file', async () => {
  const dir = tempNovel(), file = path.join(dir, 'Chapters', '01 Arrival.md'), before = '# Arrival\n\nTobin ran.\n\nThe sea was dark.\n\nTobin slept.\n';
  fs.writeFileSync(file, before);
  const other = path.join(dir, 'Chapters', '02 The Ledger.md'), two = fs.readFileSync(other, 'utf8');
  fs.mkdirSync(path.join(dir, '.margin', 'inkwright'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.margin', 'inkwright', 'agent-review.json'), JSON.stringify({ id: 'r', date: '2026-12-24T10:00:00Z', prompt: 'rename', summary: 'Renamed.', changes: [
    { id: 'c1', path: 'Chapters/01 Arrival.md', status: 'changed', before, after: '# Arrival\n\nTomas ran.\n\nThe sea was black.\n\nTomas slept.\n', decision: 'pending' },
    { id: 'c2', path: 'Chapters/02 The Ledger.md', status: 'changed', before: two, after: two.replace('# ', '# X ').trimEnd() + '\n\nTomas read on.\n', decision: 'pending' }] }));
  const { app, page } = await launch({ novel: dir, width: 1400, height: 900 });
  try {
    await page.locator('.files').getByText('Arrival').click();
    await page.getByRole('button', { name: 'Agent', exact: true }).click();
    const review = page.getByTestId('agent-review'), one = review.locator('.agent-change').first().locator('[data-change]');
    await expect(one).toHaveCount(3);
    await one.nth(1).click();
    await expect(one.nth(1)).toHaveText('The sea was dark.');
    await page.screenshot({ path: 'test-results/single-changes-agent.png' });
    await axe(page, '.agent-review');
    await review.getByRole('button', { name: 'Accept 2 of 3 changes' }).click();
    await expect.poll(() => fs.readFileSync(file, 'utf8')).toBe('# Arrival\n\nTomas ran.\n\nThe sea was dark.\n\nTomas slept.\n');
    await expect(page.locator('.tiptap')).toContainText('Tomas ran.');
    // "Accept all" also leaves out what the author left out
    await review.locator('.agent-change').nth(1).locator('[data-change]').first().click();
    await review.getByRole('button', { name: 'Accept all' }).click();
    await expect.poll(() => fs.readFileSync(other, 'utf8')).toBe(two.trimEnd() + '\n\nTomas read on.\n');
  } finally { await app.close(); }
});
