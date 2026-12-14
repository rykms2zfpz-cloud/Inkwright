// Author's list: a novel that started as "Untitled novel" can get its title later, from the Library.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { launch } from './app.mjs';

test('Library ✎ renames an untitled novel and its folder', async () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-e2e-profile-'));
  const novels = path.join(userData, 'Novels');
  const root = path.join(novels, 'Untitled novel');
  fs.mkdirSync(path.join(root, 'Chapters'), { recursive: true });
  fs.mkdirSync(path.join(root, '.margin'), { recursive: true });
  fs.writeFileSync(path.join(root, '.margin', 'setup.json'), JSON.stringify({ title: 'Untitled novel', spark: '', done: false, started: false, values: {}, lists: {} }));
  fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ onboarded: true, autoUpdate: false, tourHint: false, novelsFolder: novels, recent: [] }));
  const { app, page } = await launch({ userData });
  try {
    await expect(page.locator('.tile h3')).toHaveText('Untitled novel');
    await page.getByRole('button', { name: 'Rename “Untitled novel”' }).click();
    await page.getByLabel('New title').fill('The Drowned Lamp');
    await page.getByLabel('New title').press('Enter');
    await expect(page.locator('.tile h3')).toHaveText('The Drowned Lamp');
    expect(fs.existsSync(path.join(novels, 'The Drowned Lamp', '.margin', 'setup.json'))).toBe(true);
    expect(fs.existsSync(root)).toBe(false);
  } finally { await app.close(); }
});
