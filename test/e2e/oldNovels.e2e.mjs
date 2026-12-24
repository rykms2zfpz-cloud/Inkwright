// Step 1.6: the app itself opens a novel from an older version; every page works and the chapter text is on screen.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { launch } from './app.mjs';

for (const version of ['v0.2.0', 'v1.7.0']) test(`a novel and the settings from ${version} open in the app, and every page works`, async () => {
  const old = JSON.parse(fs.readFileSync(`test/fixtures/old-novels/${version}.json`, 'utf8'));
  const novel = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-e2e-old-')), 'The Salt Bell');
  for (const [rel, b64] of Object.entries(old.files)) { fs.mkdirSync(path.dirname(path.join(novel, rel)), { recursive: true }); fs.writeFileSync(path.join(novel, rel), Buffer.from(b64, 'base64')); }
  const { novelsFolder: _n, recent: _r, ...settings } = old.settings;
  const { app, page } = await launch({ novel, width: 1500, height: 1000, settings: { ...settings, tourHint: false, ollamaHost: 'http://127.0.0.1:9', comfyHost: 'http://127.0.0.1:9' } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  try {
    for (const b of await page.locator('.nav button:not(.pin)').all()) {
      const name = await b.getAttribute('title');
      if (!name || /close novel|dark mode|light mode|help$/i.test(name)) continue;
      await b.click();
      await expect(page.locator('.view-loading')).toHaveCount(0);
      await expect(page.locator('.toast.error')).toHaveCount(0);
    }
    // the first chapter is there to read, with all its history steps
    await page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    await page.getByText('Low Water').first().click();
    await expect(page.locator('.ProseMirror')).toContainText('The twelfth rang from under the sea.');
    const steps = await page.evaluate(() => window.inkwright.invoke('novel.history', []));
    expect(steps.value).toHaveLength(old.expect.history.length);
    expect(errors).toEqual([]);
  } finally { await app.close(); }
});
