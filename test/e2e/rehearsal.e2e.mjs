// ADR 161: rehearse a scene with a (fake) model on this PC, steer it, and put the beats into the outline.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { launch, tempNovel } from './app.mjs';
import { fakeOllama } from '../fakes/ollama.mjs';

test('two characters play a scene, the author directs, and the beats land in a planned chapter', async () => {
  const ollama = await fakeOllama({ say: b => (/You turn a rehearsal into beats/.test(b.messages[0].content) ? '- Mara asks for the key.\n- Teo admits that it is gone.' : /You are Mara/.test(b.messages[0].content) ? 'I hold out my hand for the key.' : 'I look away.') });
  const dir = tempNovel(), file = path.join(dir, '.margin', 'inkwright', 'outline.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ version: 2, total: 4, chapters: [{ number: 3, title: 'The Gate' }, { number: 4, title: 'The Ford' }] }));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 1000, settings: { backend: 'ollama', ollamaHost: ollama.host, ollamaModel: 'fake-writer:12b', helperModel: '' } });
  try {
    for (const name of ['Mara', 'Teo']) await page.evaluate(n => window.inkwright.invoke('cast.save', [{ schemaVersion: 1, id: n.toLowerCase(), name: n, aliases: [], sex: 'other', role: 'Keeper', ancestry: [{ race: 'human', share: 1 }], look: {}, traits: [], handicaps: [], relations: [], notes: '' }]), name);
    await page.locator('.nav').getByRole('button', { name: 'Story outline', exact: true }).click();
    await page.getByRole('button', { name: 'Rehearse a scene…' }).click();
    const box = page.getByRole('dialog', { name: 'Rehearse a scene' });
    await expect(box.getByRole('button', { name: 'Begin' })).toBeDisabled();
    await box.getByRole('button', { name: 'Mara' }).click(); await box.getByRole('button', { name: 'Teo' }).click();
    await box.getByLabel('Where').fill('The lamp room');
    await box.getByRole('button', { name: 'Begin' }).click();
    await box.getByRole('button', { name: 'Everyone once' }).click();
    await expect(box.locator('.outline-chat-msg.ai')).toHaveCount(2, { timeout: 30000 });
    await expect(box.locator('.outline-chat-msg.ai').first()).toContainText('I hold out my hand');
    await box.getByLabel('Direct the scene').fill('A bell rings.');
    await box.getByLabel('Direct the scene').press('Enter');
    await expect(box.locator('.outline-chat-msg.author')).toHaveCount(1);
    await box.getByRole('button', { name: 'Teo', exact: true }).click();
    await expect(box.locator('.outline-chat-msg.ai')).toHaveCount(3, { timeout: 30000 });
    expect(ollama.calls.chat.at(-1).messages.at(-1).content).toContain('[The author directs: A bell rings.]');
    await box.getByLabel('Who hears it').selectOption({ label: 'Only Teo' });
    await box.getByLabel('Direct the scene').fill('You took the key yourself.');
    await box.getByRole('button', { name: 'Whisper' }).click();
    await expect(box.locator('.outline-chat-msg.author').last()).toContainText('Only Teo hears this');
    await expect(box.getByRole('button', { name: 'Direct', exact: true })).toBeVisible();   // back to everyone
    await box.getByRole('button', { name: 'Everyone once' }).click();
    await expect(box.locator('.outline-chat-msg.ai')).toHaveCount(5, { timeout: 30000 });
    const told = who => ollama.calls.chat.filter(c => c.messages[0].content.includes(`You are ${who}`)).some(c => JSON.stringify(c.messages).includes('You took the key yourself'));
    expect([told('Teo'), told('Mara')]).toEqual([true, false]);
    await page.screenshot({ path: 'test-results/rehearsal.png' });
    await box.getByRole('button', { name: 'Make beats…' }).click();
    await expect(box.getByLabel('What happens, one beat per line')).toHaveValue('Mara asks for the key.\nTeo admits that it is gone.', { timeout: 30000 });
    await box.getByLabel('Into chapter').selectOption('4');
    await box.getByRole('button', { name: 'Add to the outline' }).click();
    const scenes = () => JSON.parse(fs.readFileSync(file, 'utf8')).chapters.find(c => c.number === 4).scenes;
    await expect.poll(scenes).toEqual([{ title: 'Scene with Mara and Teo', place: 'The lamp room', cast: ['Mara', 'Teo'], steps: ['Mara asks for the key.', 'Teo admits that it is gone.'] }]);
    await expect(page.locator('.story-outline')).toContainText('Teo admits that it is gone.');
  } finally { await app.close(); await ollama.close(); }
});
