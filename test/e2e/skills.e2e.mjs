// The Skills tab of a character sheet (Builders M14 item 10, ADR 075).
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'node:module';
import { launch, tempNovel } from './app.mjs';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

test('skills: from the power system to a sheet with a chapter range, plus one of the author’s own', async () => {
  const dir = tempNovel();
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950 });
  try {
    const nav = page.locator('.nav');
    await nav.getByRole('button', { name: 'Cast', exact: true }).click();
    const view = page.locator('.cast');
    await view.getByRole('button', { name: 'New character' }).click();
    await view.getByLabel('Name of the new character').fill('Wren');
    await view.getByLabel('Name of the new character').press('Enter');
    await view.getByRole('button', { name: 'Save', exact: true }).click();
    await view.getByRole('tab', { name: 'Skills' }).click();
    await view.getByRole('button', { name: 'Choose one' }).click();   // no power system yet: this leads there
    await page.locator('.powers').getByRole('button', { name: /^Cultivation/ }).click();
    await page.locator('.powers').getByRole('button', { name: 'Start with Cultivation' }).click();
    await expect(page.locator('.powers').getByRole('tab', { name: /^Ranks/ })).toBeVisible();

    await nav.getByRole('button', { name: 'Cast', exact: true }).click();
    await view.locator('.cast-list').getByRole('button', { name: 'Wren' }).click();
    await view.getByRole('tab', { name: 'Skills' }).click();
    await view.getByLabel('Search skills').fill('qi blade');
    await view.getByRole('button', { name: 'Add Qi Blade' }).click();
    const qi = view.getByRole('group', { name: 'Qi Blade', exact: true });
    await qi.getByLabel('Status').selectOption('planned');
    await qi.getByLabel('From chapter').fill('2');
    await expect(qi).toContainText('Chapter 2 is written');
    await qi.getByLabel('Until chapter').fill('1');
    await expect(qi).toContainText('ends before it begins');
    await qi.getByLabel('Until chapter').fill('9');

    await view.getByRole('button', { name: 'New skill of your own…' }).click();
    await view.getByLabel('Skill name').fill('Lamplight Step');
    await view.getByLabel('Needs rank').selectOption('body-tempering');
    await view.getByLabel('Skills it needs first: add').selectOption('qi-blade');
    await page.screenshot({ path: 'test-results/skills.png' });
    await page.evaluate(AXE);
    const r = await page.evaluate(() => /** @type {any} */ (window).axe.run('.cast', { runOnly: ['wcag2a', 'wcag2aa'] }));
    expect(r.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(', ')}`)).toEqual([]);
    await view.getByRole('button', { name: 'Save skill' }).click();
    await expect(view.getByRole('group', { name: 'Lamplight Step' })).toBeVisible();
    await view.getByRole('button', { name: 'Save', exact: true }).click();
    const sheet = path.join(dir, '.margin', 'inkwright', 'cast', 'wren.json');
    await expect.poll(() => JSON.parse(fs.readFileSync(sheet, 'utf8')).skills).toEqual([
      { skill: 'qi-blade', status: 'planned', fromChapter: 2, untilChapter: 9 }, { skill: 'own-lamplight-step', status: 'known' }]);
    const own = JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'inkwright', 'powers', 'skills.json'), 'utf8'));
    expect(own.skills).toMatchObject([{ id: 'own-lamplight-step', rank: 'body-tempering', prerequisites: { skills: ['qi-blade'] } }]);
  } finally { await app.close(); }
});
