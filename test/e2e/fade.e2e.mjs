// ADR 069 in the real app: the setting for sexual scenes is written out by default, and fade to black is kept after a restart.
import { test, expect } from '@playwright/test';
import { launch, tempNovel } from './app.mjs';
import { fakeOllama } from '../fakes/ollama.mjs';

test('Settings › AI: sexual scenes are written out by default; fade to black is remembered', async () => {
  const ollama = await fakeOllama();
  const novel = tempNovel();
  const open = page => page.locator('.nav').getByRole('button', { name: 'Settings', exact: true }).click();
  let { app, page, userData } = await launch({ novel, settings: { backend: 'ollama', ollamaHost: ollama.base || ollama.host, ollamaModel: 'fake-writer:12b' } });
  try {
    await open(page);
    await expect(page.getByLabel('Sexual scenes')).toHaveValue('explicit');
    await page.getByLabel('Sexual scenes').selectOption('fade');
    await expect.poll(() => page.evaluate(() => window.inkwright.invoke('settings.get', []).then(r => (r?.value ?? r).matureScenes))).toBe('fade');
    await app.close();
    ({ app, page } = await launch({ novel, userData }));
    await open(page);
    await expect(page.getByLabel('Sexual scenes')).toHaveValue('fade');
  } finally { await app.close(); ollama.close(); }
});
