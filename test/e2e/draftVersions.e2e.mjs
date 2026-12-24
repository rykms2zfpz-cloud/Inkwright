// S2 (ADR 132): in the draft review a part is written again (fake Ollama), both versions stay, the keyboard switches and
// decides, and only the picked version lands.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';
import { fakeOllama } from '../fakes/ollama.mjs';

const plan = { title: 'Lamp Room', scenes: [{ summary: 'Mara keeps the light.', pov: 'Mara', place: 'lamp room', goal: 'g', conflict: 'c', turn: 't', cast: ['Mara'], mature: 'none', words: 1400, beats: [{ goal: 'one', words: 700 }, { goal: 'two', words: 700 }] }] };
const beat = (id, text) => ({ id, goal: `goal ${id}`, text, words: text.split(' ').length, model: 'nemo:12b', provenance: 'ai-generated', decision: 'pending' });

test('another version of a part: the first one stays, the keyboard switches and decides, the picked one lands', async () => {
  const ollama = await fakeOllama({ plan: () => plan, beat: n => `Fresh ${n}. ${'The lamp burned on over the water. '.repeat(70)}`.trim() });
  const novel = tempNovel();
  const staging = path.join(novel, '.margin', 'inkwright', 'staging');
  fs.mkdirSync(staging, { recursive: true });
  fs.writeFileSync(path.join(staging, '2026-12-24-abcd1234.json'), JSON.stringify({ version: 1, id: '2026-12-24-abcd1234', status: 'open', created: '2026-12-24T10:00:00Z', title: 'Lamp Room', model: 'nemo:12b', swaps: [], plan, note: '',
    scenes: [{ summary: 'Mara keeps the light.', mature: 'none', cast: ['Mara'], beats: [beat('s1b1', 'Mara lit the lamp.'), beat('s1b2', ' The flame was dull.')] }] }));
  const { app, page } = await launch({ novel, width: 1600, height: 1000, settings: { backend: 'ollama', ollamaHost: ollama.host, ollamaModel: 'fake-writer:12b', helperModel: '' } });
  try {
    await page.locator('.files .file', { hasText: 'Arrival' }).first().click();
    await page.getByRole('button', { name: 'Write next' }).click();
    // a key pressed in the very moment the review appears counts too: on a slow PC the review showed before it listened
    await page.evaluate(() => new MutationObserver((_m, o) => {
      if (!document.querySelector('.draft-beat.here')) return;
      o.disconnect(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true, cancelable: true }));
    }).observe(document.body, { childList: true, subtree: true }));
    await page.locator('[data-tour="local-draft"]').getByRole('button', { name: 'Review' }).click();
    const dlg = page.getByRole('dialog', { name: /Review draft Lamp Room/ });
    const [one, two] = [dlg.locator('.draft-beat').nth(0), dlg.locator('.draft-beat').nth(1)];
    await expect(two).toHaveClass(/here/);
    await page.keyboard.press('k'); await expect(one).toHaveClass(/here/);

    await page.keyboard.press('a');                                   // accepts and goes to the next part
    await expect(one).toHaveClass(/accepted/); await expect(two).toHaveClass(/here/);
    await two.getByRole('button', { name: 'Another version' }).click();
    await expect(two).toContainText('2 of 2', { timeout: 30000 });
    await expect(two).toContainText('Fresh 1.'); await expect(two).not.toContainText('The flame was dull.');
    expect(ollama.calls.generate[0].prompt).toContain('Mara lit the lamp.');
    await expect(dlg.getByRole('button', { name: 'Put into a new chapter' })).toBeDisabled();   // the new text is not decided yet
    await page.screenshot({ path: 'test-results/draft-versions.png' });

    await page.keyboard.press('ArrowLeft');
    await expect(two).toContainText('1 of 2'); await expect(two).toContainText('The flame was dull.');
    await page.keyboard.press('ArrowRight');
    await expect(two).toContainText('2 of 2');
    await page.keyboard.press('r'); await expect(two).toHaveClass(/rejected/);
    await page.keyboard.press('a'); await expect(two).toHaveClass(/accepted/);
    await dlg.getByRole('button', { name: 'Put into a new chapter' }).click();
    await expect(dlg).toHaveCount(0);
    const added = fs.readdirSync(path.join(novel, 'Chapters')).find(f => /Lamp Room/.test(f));
    const text = fs.readFileSync(path.join(novel, 'Chapters', String(added)), 'utf8');
    expect(text).toContain('Mara lit the lamp.'); expect(text).toContain('Fresh 1.'); expect(text).not.toContain('The flame was dull.');
  } finally { await app.close(); await ollama.close(); }
});
