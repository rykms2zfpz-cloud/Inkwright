// T1 (ADR 148): the author writes a name the way it sounds, listens and saves; the voice says it so, the text stays.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'node:module';
import { launch, tempNovel } from './app.mjs';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const stand = () => {
  const w = /** @type {any} */ (window), synth = new EventTarget();
  w.said = [];
  w.SpeechSynthesisUtterance = class { constructor(/** @type {string} */ text) { this.text = text; } };
  Object.assign(synth, { getVoices: () => [{ name: 'Microsoft Zira', lang: 'en-US', localService: true }], cancel: () => {}, speak: (/** @type {any} */ u) => w.said.push(u.text) });
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
};

test('a name is said the way the author wrote it down, and the chapter stays as it is', async () => {
  const dir = tempNovel(), file = path.join(dir, 'Chapters', '01 Arrival.md'), text = '# Arrival\n\nXae’lith waited.\n';
  fs.writeFileSync(file, text);
  const { app, page } = await launch({ novel: dir, width: 1400, height: 900 });
  try {
    await page.evaluate(stand);
    await page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    await page.locator('.files').getByText('Arrival').click();
    await expect(page.locator('.prose')).toContainText('waited.');
    const last = () => page.evaluate(() => /** @type {any} */ (window).said.at(-1)), bar = page.getByRole('group', { name: 'Read aloud' });
    await page.getByRole('button', { name: 'Read aloud' }).click();
    await bar.getByRole('button', { name: 'The next sentence' }).click();
    await expect.poll(last).toBe('Xae’lith waited.');
    await page.locator('.prose p').first().click(); await page.keyboard.press('Home'); await page.keyboard.press('Control+Shift+ArrowRight');
    await bar.getByRole('button', { name: 'Say names right…' }).click();
    const form = bar.getByRole('form', { name: 'Say names right' });
    await form.getByLabel('Name', { exact: true }).fill('Xae’lith');
    await form.getByLabel('Sounds like').fill('Zay-lith');
    await form.getByRole('button', { name: 'Listen' }).click();
    await expect.poll(last).toBe('Zay-lith');
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(form.getByRole('button', { name: 'Xae’lith: Zay-lith' })).toBeVisible();
    await page.screenshot({ path: 'test-results/spoken-names.png' });
    await page.evaluate(AXE);
    const r = await page.evaluate(() => /** @type {any} */ (window).axe.run('.read-aloud', { runOnly: ['wcag2a', 'wcag2aa'] }));
    expect(r.violations.map((/** @type {any} */ v) => v.id)).toEqual([]);
    await bar.getByRole('button', { name: 'From the cursor' }).click();
    await expect.poll(last).toBe('Zay-lith waited.');
    await expect(page.locator('.prose .reading')).toHaveText('Xae’lith waited.');
    // opened again, the list is still there; taken off, the name is read as it stands
    await bar.getByRole('button', { name: 'Stop reading' }).click();
    await page.getByRole('button', { name: 'Read aloud' }).click();
    await bar.getByRole('button', { name: 'From the cursor' }).click();
    await expect.poll(last).toBe('Zay-lith waited.');
    await bar.getByRole('button', { name: 'Say names right…' }).click();
    await form.getByRole('button', { name: 'Say Xae’lith as it is written' }).click();
    await expect(form.getByRole('listitem')).toHaveCount(0);
    await bar.getByRole('button', { name: 'From the cursor' }).click();
    await expect.poll(last).toBe('Xae’lith waited.');
    expect(fs.readFileSync(file, 'utf8')).toBe(text);
  } finally { await app.close(); }
});
