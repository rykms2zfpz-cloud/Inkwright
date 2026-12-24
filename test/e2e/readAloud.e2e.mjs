// Read aloud (ADR 139): the sentence that is read is marked, the text and the cursor stay, and only a voice of this PC reads.
// The voice is a stand-in: it notes what it is given and ends a sentence when the test says so.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'node:module';
import { launch, tempNovel } from './app.mjs';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const stand = (/** @type {any[]} */ voices) => {
  const w = /** @type {any} */ (window), said = /** @type {any[]} */ ([]), synth = new EventTarget();
  w.said = said; w.done = () => said.at(-1).u.onend?.({});
  w.SpeechSynthesisUtterance = class { constructor(/** @type {string} */ text) { this.text = text; } };
  Object.assign(synth, { getVoices: () => voices, cancel: () => { w.stops = (w.stops || 0) + 1; }, speak: (/** @type {any} */ u) => said.push({ text: u.text, voice: u.voice.name, rate: u.rate, u }) });
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
};

test('read aloud: sentence by sentence from the cursor, also while the author writes', async () => {
  const dir = tempNovel(), file = path.join(dir, 'Chapters', fs.readdirSync(path.join(dir, 'Chapters')).filter(f => f.endsWith('.md')).sort()[0]);
  fs.writeFileSync(file, '# Arrival\n\nThe tide came in. Mara waited.\n\n“Go!” she said.\n');
  const before = fs.readFileSync(file, 'utf8'), { app, page } = await launch({ novel: dir, width: 1400, height: 900 });
  try {
    await page.evaluate(stand, [{ name: 'Cloud voice', lang: 'en-US', localService: false }, { name: 'Microsoft Hedda', lang: 'de-DE', localService: true }, { name: 'Microsoft Zira', lang: 'en-US', localService: true }]);
    await page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    await page.locator('.files').getByText('Arrival').click();
    const said = () => page.evaluate(() => /** @type {any} */ (window).said.map((/** @type {any} */ s) => s.text)), last = () => page.evaluate(() => { const { text, voice, rate } = /** @type {any} */ (window).said.at(-1); return { text, voice, rate }; });
    const done = () => page.evaluate(() => /** @type {any} */ (window).done()), mark = page.locator('.prose .reading'), bar = page.getByRole('group', { name: 'Read aloud' });
    await expect(page.locator('.prose')).toContainText('Mara waited.');
    await page.getByRole('button', { name: 'Read aloud' }).click();
    await expect(mark).toHaveText('Arrival');
    expect(await last()).toEqual({ text: 'Arrival', voice: 'Microsoft Zira', rate: 1 });
    await done(); await expect(mark).toHaveText('The tide came in.');
    await page.screenshot({ path: 'test-results/read-aloud.png' });
    await expect(bar.getByLabel('Voice').locator('option')).toHaveText(['Zira', 'Hedda']);       // never one from the cloud
    // the author writes above the sentence: the mark goes along, and reading goes on behind it
    await page.locator('.prose h1').click(); await page.keyboard.press('End'); await page.keyboard.type(' at dusk');
    await expect(mark).toHaveText('The tide came in.');
    await done(); await expect(mark).toHaveText('Mara waited.');
    await bar.getByLabel('Speed').selectOption('1.5');
    await expect.poll(last).toEqual({ text: 'Mara waited.', voice: 'Microsoft Zira', rate: 1.5 });
    await bar.getByRole('button', { name: 'Pause' }).click();
    const n = (await said()).length; await done();
    expect((await said()).length, 'a sentence that was cut off does not start the next').toBe(n);
    await bar.getByRole('button', { name: 'Read on' }).click();
    expect((await last()).text).toBe('Mara waited.');
    await bar.getByRole('button', { name: 'The next sentence' }).click();
    await expect(mark).toHaveText('“Go!” she said.');
    await bar.getByRole('button', { name: 'The sentence before' }).click();
    await expect(mark).toHaveText('Mara waited.');
    await page.evaluate(AXE);
    const r = await page.evaluate(() => /** @type {any} */ (window).axe.run('.editor-pane', { runOnly: ['wcag2a', 'wcag2aa'] }));
    expect(r.violations.map(v => `${v.id}: ${v.nodes.map(x => x.target).join(', ')}`)).toEqual([]);
    await done(); await done();                                                                    // the end of the chapter
    await expect(mark).toHaveCount(0);
    await expect(bar.getByRole('button', { name: 'Read on' })).toBeVisible();
    await bar.getByRole('button', { name: 'Stop reading' }).click();
    await expect(bar).toHaveCount(0);
    await expect.poll(() => fs.readFileSync(file, 'utf8')).toBe(before.replace('# Arrival', '# Arrival at dusk'));   // only what the author typed
    // another chapter ends the reading
    await page.getByRole('button', { name: 'Read aloud' }).click(); await expect(bar).toBeVisible();
    const stops = await page.evaluate(() => /** @type {any} */ (window).stops);
    await page.locator('.files').getByText('The Ledger').click();
    await expect(bar).toHaveCount(0);
    expect(await page.evaluate(() => /** @type {any} */ (window).stops)).toBeGreaterThan(stops);
  } finally { await app.close(); }
});
