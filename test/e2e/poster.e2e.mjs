// The poster of a character (ADR 120): picked, previewed, saved to the Art folder and shown on the Images page.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

test('poster: picture, look and parts are picked, a minor has no picture, and the poster is saved', async () => {
  const novel = tempNovel(), dir = path.join(novel, 'Art', 'Characters', 'Ada');
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(process.env.POSTER_ART || path.resolve('resources/icon.png'), path.join(dir, 'a.png'));
  fs.writeFileSync(path.join(dir, 'a.json'), JSON.stringify({ version: 1, kind: 'portrait', character: 'Ada', model: 'test-model', seed: 1, created: '2026-12-23T00:00:00Z' }));
  const { app, page } = await launch({ novel, width: 1500, height: 1000 });
  try {
    await page.evaluate(async () => {
      for (const [id, name, age] of [['ada', 'Ada', 30], ['bo', 'Bo', 12]])
        await window.inkwright.invoke('cast.save', [{ schemaVersion: 1, id, name, age, aliases: [], sex: 'female', role: 'Harbour witch', ancestry: [{ race: 'human', share: 0.5 }, { race: 'high-elf', share: 0.5 }], look: {}, traits: ['good-mana-control', 'perfect-mana-control'], handicaps: [], relations: [], notes: '' }]);
    });
    await page.locator('.nav').getByRole('button', { name: 'Cast', exact: true }).click();
    const open = async name => { await page.locator('.cast-list').getByRole('button', { name: new RegExp(`^${name}`) }).click(); await page.getByRole('button', { name: 'Poster…' }).click(); };
    await open('Bo');
    const bo = page.getByRole('dialog', { name: 'Poster of Bo' });
    await expect(bo).toContainText('the poster has no picture');
    await expect(bo.getByLabel('Picture')).toBeDisabled();
    await expect(bo.getByRole('img')).toBeVisible({ timeout: 15000 });
    await page.keyboard.press('Escape');
    await expect(bo).toHaveCount(0);

    await open('Ada');
    const d = page.getByRole('dialog', { name: 'Poster of Ada' }), img = d.getByRole('img');
    await expect(d.getByLabel('Picture')).toHaveValue('Art/Characters/Ada/a.png');
    await expect(img).toBeVisible({ timeout: 15000 });
    if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'poster.png') });
    const before = await img.getAttribute('src');
    await d.getByLabel('Look').selectOption('system');
    await d.getByLabel('Age').check();
    await d.getByLabel('A line of your own').fill('She lit the lamp nobody else could see.');
    await expect.poll(() => img.getAttribute('src'), { timeout: 15000 }).not.toBe(before);
    await d.getByRole('button', { name: 'Save the poster' }).click();
    await expect(page.getByText('Art/Posters/Ada poster.png is saved.').first()).toBeVisible({ timeout: 15000 });
    const png = fs.readFileSync(path.join(novel, 'Art', 'Posters', 'Ada poster.png'));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1600, 2400]);
    expect(JSON.parse(fs.readFileSync(path.join(novel, 'Art', 'Posters', 'Ada poster.json'), 'utf8'))).toMatchObject({ kind: 'poster', character: 'Ada', from: 'Art/Characters/Ada/a.png', model: 'test-model' });
    if (process.env.SHOT_DIR) fs.copyFileSync(path.join(novel, 'Art', 'Posters', 'Ada poster.png'), path.join(process.env.SHOT_DIR, 'poster-system.png'));
    await page.locator('.nav').getByRole('button', { name: 'Images', exact: true }).click();
    await expect(page.getByRole('img', { name: 'Poster of Ada' })).toBeVisible();

    const bad = await page.evaluate(() => window.inkwright.invoke('cast.poster', ['bo', { look: 'night', picture: 'Art/Characters/Ada/a.png', show: [] }]));
    expect(bad).toMatchObject({ ok: false });
  } finally { await app.close(); }
});
