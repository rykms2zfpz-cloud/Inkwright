// S16 (ADR 146): Ctrl+K finds a passage by what happens in it. The model and the first reading come only when asked for.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';
import { fakeOllama } from '../fakes/ollama.mjs';

test('Ctrl+K: get the model, read the novel once, then find a passage by its meaning', async () => {
  const novel = tempNovel(), long = 'Nothing else happened for a while and the hall was quiet. '.repeat(12);
  fs.writeFileSync(path.join(novel, 'Chapters', '02 The Ledger.md'), `# The Ledger\n\nMara stirred the *soup* and cut the bread. ${long}\n\nKael lifted his sword. ${long}\n`);
  const ollama = await fakeOllama({ embed: t => [/soup|meal/.test(t) ? 1 : 0.01, /sword/.test(t) ? 1 : 0.01, 0.1] });
  const { app, page } = await launch({ novel, width: 1500, height: 1000, settings: { ollamaHost: ollama.host, ollamaModel: 'fake-writer:12b' } });
  try {
    const note = page.locator('.palette-note'), ask = page.locator('.palette-item', { hasText: 'Find passages about' });
    await page.keyboard.press('Control+K');
    await page.locator('.palette input').fill('who made a meal');
    await expect(note).toHaveText('Not in the text of the novel.');
    expect(ollama.calls.embeds).toHaveLength(0);   // nothing is sent to a model before the author chooses it
    await page.keyboard.press('Enter');
    await expect(note).toContainText('a download of 639 MB, once');
    await note.getByRole('button', { name: 'Download the model' }).click();
    await expect(note).toContainText('has to read your novel once');
    await page.screenshot({ path: 'test-results/meaning-first.png' });
    await note.getByRole('button', { name: 'Read my novel' }).click();
    await expect(note).toContainText('The nearest passages, best first.');
    const first = page.locator('.palette-item').first();
    await expect(first).toContainText('Mara stirred the soup'); await expect(first).toContainText('The Ledger');
    await page.screenshot({ path: 'test-results/meaning-found.png' });
    await page.keyboard.press('Enter');
    await expect(page.locator('.palette')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => String(window.getSelection()))).toContain('Mara stirred the soup');

    // the second time it answers at once, on the processor, and typing on goes back to the words
    const before = ollama.calls.embeds.length;
    await page.keyboard.press('Control+K');
    await page.locator('.palette input').fill('a fight with a sword');
    await ask.click();
    await expect(first).toContainText('Kael lifted his sword.');
    expect(ollama.calls.embeds.slice(before).map(e => [e.input.length, e.options.num_gpu])).toEqual([[1, 0]]);
    await page.locator('.palette input').fill('stirred');
    await expect(note).toHaveText('1 place in 1 file.');
  } finally { await app.close(); await ollama.close(); }
});
