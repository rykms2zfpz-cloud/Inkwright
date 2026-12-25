// ADR 168: "Revise open chapter" shows each change for a yes or no; nothing is in the chapter before that.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { launch, tempNovel } from './app.mjs';
import { fakeOllama } from '../fakes/ollama.mjs';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const BEFORE = '# Arrival\n\nThe tide came in. Mara waited by the lamp. It was cold.\n';

test('a revision: one change left out with the keyboard, kept over closing and a page change, the others accepted', async () => {
  const ollama = await fakeOllama({ say: 'The tide rolled in. Mara waited by the lamp. It was icy.' });
  const dir = tempNovel(), file = path.join(dir, 'Chapters', '01 Arrival.md'), text = () => fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, BEFORE);
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950, settings: { backend: 'ollama', ollamaHost: ollama.host, ollamaModel: 'fake-writer:12b', helperModel: '' } });
  try {
    await page.locator('.files').getByText('Arrival').click();
    await expect(page.locator('.prose').first()).toContainText('It was cold.');
    const revise = page.getByRole('button', { name: 'Revise open chapter' });
    await revise.click();
    const win = page.getByRole('dialog', { name: 'Revision of Arrival' }), one = win.locator('[data-change]');
    await expect(one).toHaveCount(2);
    expect(text()).toBe(BEFORE);
    await expect(one.first()).toBeFocused();
    await page.keyboard.press('r');
    await expect(one.first()).toHaveText(/The tide came in\./);
    await expect(win.getByRole('button', { name: 'Accept 1 of 2 changes' })).toBeVisible();
    await page.screenshot({ path: 'test-results/chapter-revision.png' });
    await page.evaluate(AXE);
    const bad = await page.evaluate(() => /** @type {any} */ (window).axe.run('.chapter-revision', { runOnly: ['wcag2a', 'wcag2aa'] }));
    expect(bad.violations.map(v => `${v.id}: ${v.nodes.map(x => x.target).join(', ')}`)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(win).toHaveCount(0);
    await expect(revise).toBeDisabled();   // one revision per chapter
    // Today leads back to it, and the choice is still there
    await page.locator('.nav').getByRole('button', { name: 'Today', exact: true }).click();
    await page.getByRole('button', { name: /Revision: Arrival/ }).click();
    await expect(one.first()).toHaveText(/The tide came in\./);
    await win.getByRole('button', { name: 'Accept 1 of 2 changes' }).click();
    await expect.poll(text).toBe(BEFORE.replace('It was cold.', 'It was icy.'));
    await expect(win).toHaveCount(0);
    await expect(page.locator('.tiptap')).toContainText('It was icy.');
    await expect(page.locator('.revisions')).toHaveCount(0);
    // the second one is thrown away
    page.on('dialog', d => d.accept());
    await revise.click();
    await win.getByRole('button', { name: 'Throw away' }).click();
    await expect(win).toHaveCount(0);
    expect(text()).toBe(BEFORE.replace('It was cold.', 'It was icy.'));
    await expect(revise).toBeEnabled();
  } finally { await app.close(); await ollama.close(); }
});

test('while the author types, the window does not open by itself, and what was typed stays', async () => {
  let answer = () => {};
  const ollama = await fakeOllama({ say: () => new Promise(r => { answer = () => r('The tide rolled in. Mara waited by the lamp. It was icy.\n\nShe slept.'); }) });
  const dir = tempNovel(), file = path.join(dir, 'Chapters', '01 Arrival.md');
  fs.writeFileSync(file, `${BEFORE}\nShe slept.\n`);
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950, settings: { backend: 'ollama', ollamaHost: ollama.host, ollamaModel: 'fake-writer:12b', helperModel: '' } });
  try {
    await page.locator('.files').getByText('Arrival').click();
    const last = page.locator('.tiptap p').last();
    await expect(last).toHaveText('She slept.');
    await page.getByRole('button', { name: 'Revise open chapter' }).click();
    await last.click(); await page.keyboard.press('End');
    await page.keyboard.type(' Typed meanwhile.', { delay: 20 });
    answer();
    await page.getByRole('button', { name: 'Look at the changes in Arrival' }).waitFor({ timeout: 20000 });
    await expect(page.getByRole('dialog', { name: 'Revision of Arrival' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Look at the changes in Arrival' }).click();
    await page.getByRole('button', { name: /^Accept/ }).click();
    await expect.poll(() => fs.readFileSync(file, 'utf8')).toContain('The tide rolled in.');
    expect(fs.readFileSync(file, 'utf8')).toContain('She slept. Typed meanwhile.');
  } finally { await app.close(); await ollama.close(); }
});
