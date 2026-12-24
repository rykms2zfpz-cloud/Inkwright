// S14 (ADR 144): in the Cast view the author talks to a character as they are in a chapter (fake Ollama). What comes later
// is not in the prompt; an answer reaches the sheet's notes only when it is put there and saved.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';
import { fakeOllama } from '../fakes/ollama.mjs';

test('talk to a character in chapter 1: they know nothing later, and an answer is kept only on purpose', async () => {
  const ollama = await fakeOllama({ say: 'I keep my word. That is all I have.' });
  const dir = tempNovel();
  const files = fs.readdirSync(path.join(dir, 'Chapters')).filter(f => f.endsWith('.md')).sort();
  fs.appendFileSync(path.join(dir, 'Chapters', files[0]), '\n\nKael took the oath.\n');
  fs.appendFileSync(path.join(dir, 'Chapters', files[1]), '\n\nKael broke it.\n');
  fs.mkdirSync(path.join(dir, '.margin'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.margin', 'chapter-log.json'), JSON.stringify([{ number: 1, title: 'One', path: `Chapters/${files[0]}`, summary: 'Kael swears the oath.' }, { number: 2, title: 'Two', path: `Chapters/${files[1]}`, summary: 'Kael breaks it: OATHBREAKER.' }]));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 1000, settings: { backend: 'ollama', ollamaHost: ollama.host, ollamaModel: 'fake-writer:12b', helperModel: '' } });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Cast', exact: true }).click();
    const view = page.locator('.cast');
    await view.getByRole('button', { name: 'New character' }).click();
    await view.getByLabel('Name of the new character').fill('Kael');
    await view.getByLabel('Name of the new character').press('Enter');
    await view.getByRole('tab', { name: 'Talk' }).click();
    await expect(view).toContainText('Save the sheet first');
    await view.getByRole('button', { name: 'Save', exact: true }).click();
    const tab = view.locator('.cast-talk');
    await expect(tab.locator('[data-knows]')).toContainText('knows the 2 chapters');
    await tab.getByLabel('As they are at the end of chapter').fill('1');
    await expect(tab.locator('[data-knows]')).toContainText('knows the 1 chapter they are in');
    await tab.getByLabel('Say something to Kael').fill('Who are you?');
    await tab.getByLabel('Say something to Kael').press('Enter');
    await expect(tab.locator('.outline-chat-msg.ai')).toContainText('I keep my word.', { timeout: 30000 });
    await expect(tab.locator('.outline-chat-msg.author')).toHaveCount(1);
    const system = ollama.calls.chat.at(-1).messages[0].content;
    expect(system).toContain('swears the oath'); expect(system).not.toContain('OATHBREAKER');
    await page.screenshot({ path: 'test-results/character-talk.png' });

    // the talk belongs to that chapter
    await tab.getByLabel('As they are at the end of chapter').fill('2');
    await expect(tab.locator('.outline-chat-msg')).toHaveCount(0);
    await tab.getByLabel('As they are at the end of chapter').fill('1');
    await tab.getByRole('button', { name: 'Put in the notes' }).click();
    await expect(view).toContainText('not saved');
    await view.getByRole('tab', { name: 'Notes' }).click();
    await expect(view.getByRole('textbox', { name: 'Notes' })).toHaveValue(/as of chapter 1 \(AI, not canon until you make it so\): “I keep my word\./);
    const sheet = () => fs.readFileSync(path.join(dir, '.margin', 'inkwright', 'cast', 'kael.json'), 'utf8');
    expect(sheet()).not.toContain('I keep my word');
    await view.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(sheet).toContain('I keep my word');
  } finally { await app.close(); await ollama.close(); }
});
