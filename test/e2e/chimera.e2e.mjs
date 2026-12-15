// Builders M13 item 5: the chimera example (docs/DATA-MODEL.md) built in the Cast view gives the documented numbers.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

const stat = (view, id) => view.locator(`[data-stat="${id}"] b`);

test('chimera: build the example body region by region; the stats match the data model at integration 0 and 1', async () => {
  const dir = tempNovel();
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Cast', exact: true }).click();
    const view = page.locator('.cast');
    await view.getByRole('button', { name: 'New character' }).click();
    await view.getByLabel('Name of the new character').fill('The vessel');
    await view.getByLabel('Name of the new character').press('Enter');
    await view.getByLabel('Sex').selectOption('female');
    await view.getByLabel('Age').fill('18');

    await view.getByRole('tab', { name: 'Ancestry' }).click();
    const races = [['homunculus', 0.4], ['high-elf', 0.2], ['dragonkin', 0.2], ['beastkin-cat', 0.2]];
    for (const [i, [race, share]] of races.entries()) {
      if (i) await view.getByRole('button', { name: 'Add a race' }).click();
      await view.getByLabel(`Race ${i + 1}`, { exact: true }).selectOption(race);
      await view.getByLabel(`Share of race ${i + 1}`).fill(String(share));
    }
    await view.getByLabel('Chimera: body parts from different races').check();
    const paint = { homunculus: ['torso', 'organs', 'channels'], 'High elf': ['head', 'eyes', 'ears'], Dragonkin: ['arms', 'blood'], 'Beast-kin \\(cat\\)': ['legs', 'tail'] };
    for (const [name, regions] of Object.entries(paint)) {
      await view.getByRole('radio', { name: new RegExp(`Paint with ${name}`, 'i') }).check();
      for (const r of regions) {
        // on the outline a part can be two shapes (two eyes): click one of them, as a person would
        await view.locator(`svg [data-region="${r}"] > :not(title)`).first().or(view.locator(`button[data-region="${r}"]`)).click();
        await expect(view.locator(`[data-region="${r}"]`)).toHaveAttribute('aria-label', new RegExp(name, 'i'));
      }
    }
    await view.getByLabel("Soul's race").selectOption('');          // a human soul
    await view.getByLabel('Overlays').selectOption(['soulless-vessel', 'reincarnated']);
    await view.getByLabel('Integration').fill('0');

    await view.getByRole('tab', { name: 'Stats' }).click();
    const fresh = { STR: '9.2', AGI: '9.9', VIT: '9.1', INT: '11', WIS: '11', PER: '8.1', CHA: '10', MAN: '9.7' };
    for (const [id, v] of Object.entries(fresh)) await expect(stat(view, id)).toHaveText(v);
    await expect(view.locator('[data-stat="STR"]')).toHaveAttribute('title', /integration/i);

    await view.getByRole('tab', { name: 'Ancestry' }).click();
    await view.getByLabel('Integration').fill('1');
    await view.getByRole('tab', { name: 'Stats' }).click();
    const grown = { STR: '11.4', AGI: '12.2', VIT: '11.3', PER: '10', MAN: '12' };
    for (const [id, v] of Object.entries(grown)) await expect(stat(view, id)).toHaveText(v);

    await view.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(view.locator('.cast-list')).toContainText('The vessel');
    const sheet = JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'inkwright', 'cast', 'the-vessel.json'), 'utf8'));
    expect(sheet.ancestry.map(a => [a.race, a.regions.sort()])).toEqual([
      ['homunculus', ['channels', 'organs', 'torso']], ['high-elf', ['ears', 'eyes', 'head']], ['dragonkin', ['arms', 'blood']], ['beastkin-cat', ['legs', 'tail']]]);
    expect(sheet.integration).toBe(1);
  } finally { await app.close(); }
});

test('race preset: the Body tab fills height, weight and build from the race for the character\'s sex', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1500, height: 950 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Cast', exact: true }).click();
    const view = page.locator('.cast');
    await view.getByRole('button', { name: 'New character' }).click();
    await view.getByLabel('Name of the new character').fill('Ael');
    await view.getByLabel('Name of the new character').press('Enter');
    await view.getByLabel('Sex').selectOption('female');
    await view.getByRole('tab', { name: 'Ancestry' }).click();
    await view.getByLabel('Race 1', { exact: true }).selectOption('high-elf');
    await view.getByRole('tab', { name: 'Body' }).click();
    await view.getByRole('button', { name: /Use the High elf preset/ }).click();
    await expect(view.getByLabel('Height (cm)')).toHaveValue('180');
    await expect(view.getByLabel('Build')).toHaveValue('slender');
  } finally { await app.close(); }
});
