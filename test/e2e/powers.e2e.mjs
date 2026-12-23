// The power system editor (Builders M14 item 8, ADR 074): combine templates, edit, and find it all again.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'node:module';
import { launch, tempNovel } from './app.mjs';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const axe = async page => {
  await page.evaluate(AXE);
  const r = await page.evaluate(() => /** @type {any} */ (window).axe.run('.powers', { runOnly: ['wcag2a', 'wcag2aa'] }));
  expect(r.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(', ')}`)).toEqual([]);
};

test('power system: LitRPG on top of cultivation, edited, saved while typing, still there after a restart of the view', async () => {
  const dir = tempNovel();
  const file = path.join(dir, '.margin', 'inkwright', 'powers', 'system.json');
  const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950 });
  try {
    const nav = page.locator('.nav');
    await nav.getByRole('button', { name: 'Power system', exact: true }).click();
    const view = page.locator('.powers');
    await view.getByRole('button', { name: /^Cultivation/ }).click();
    await view.getByRole('button', { name: /^LitRPG system/ }).click();
    await view.getByLabel(/Whose ranks/).selectOption('litrpg-system');
    await page.screenshot({ path: 'test-results/powers-start.png' });
    await axe(page);
    expect(await view.evaluate(e => e.scrollWidth <= e.clientWidth), 'nothing sticks out of the page').toBe(true);
    expect(fs.existsSync(file)).toBe(false);
    await view.getByRole('button', { name: 'Start with Cultivation + LitRPG system' }).click();
    await expect.poll(() => fs.existsSync(file)).toBe(true);
    expect(read()).toMatchObject({ from: ['cultivation', 'litrpg-system'], ladder: 'litrpg-system' });

    await view.getByLabel('Name', { exact: true }).fill('The Lamplit Way');
    await view.getByRole('tab', { name: /^Ranks/ }).click();
    const first = read().ranks[0].name, second = read().ranks[1].name;
    await view.getByRole('button', { name: `Move ${first} down` }).click();
    await view.getByRole('button', { name: 'Add a rank' }).click();
    await view.getByLabel('Name', { exact: true }).fill('Lantern');
    await view.getByRole('tab', { name: /^Affinities/ }).click();
    await view.locator('.powers-name').first().click();
    await page.screenshot({ path: 'test-results/powers-edit.png' });
    await axe(page);
    await nav.getByRole('button', { name: 'Cast', exact: true }).click();   // leaving saves at once
    await expect(page.locator('.cast')).toBeVisible();   // only then is the page really left: until Cast is loaded, React keeps the old one
    await expect.poll(() => read().ranks.at(-1).name).toBe('Lantern');
    expect([read().name, read().ranks[0].name, read().ranks[1].name]).toEqual(['The Lamplit Way', second, first]);

    await nav.getByRole('button', { name: 'Power system', exact: true }).click();
    await expect(view.getByLabel('Name', { exact: true })).toHaveValue('The Lamplit Way');

    // the picture: everything in it, and a click opens the entry
    await view.getByRole('tab', { name: 'Picture' }).click();
    const flow = view.locator('.powers-flow');
    await expect(flow.getByRole('button', { name: 'Metal (phase)' })).toBeInViewport();
    await expect(flow.locator('.e-opposed').first()).toBeAttached();
    await flow.getByRole('button', { name: 'Metal (phase)' }).hover();
    await expect(flow).toContainText('Treasure refinement');
    await page.screenshot({ path: 'test-results/powers-graph.png' });
    await axe(page);
    await flow.getByRole('button', { name: 'Lantern' }).click();
    await expect(view.getByRole('tab', { name: /^Ranks/ })).toHaveAttribute('aria-selected', 'true');
    await expect(view.getByLabel('Name', { exact: true })).toHaveValue('Lantern');

    // the check: Lantern says nothing about how to reach it; saying it settles that
    await view.getByRole('tab', { name: /^Check/ }).click();
    const missing = view.getByRole('listitem').filter({ hasText: 'what it takes to reach Lantern' });
    await page.screenshot({ path: 'test-results/powers-check.png' });
    await axe(page);
    await missing.getByRole('button').click();
    await view.getByLabel('What it takes to get there').fill('Carry a light through one whole night');
    await view.getByRole('tab', { name: /^Check/ }).click();
    await expect(missing).toHaveCount(0);
  } finally { await app.close(); }
});

test('levels and loot: a curve with chapters and fights, saved with the system; odds and a roll', async () => {
  const dir = tempNovel(), file = path.join(dir, '.margin', 'inkwright', 'powers', 'system.json');
  const { app, page } = await launch({ novel: dir, width: 1500, height: 1000 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Power system', exact: true }).click();
    const view = page.locator('.powers');
    await view.getByRole('button', { name: /^LitRPG system/ }).click();
    await view.getByRole('button', { name: /^Start with/ }).click();
    await view.getByRole('tab', { name: 'Levels and loot' }).click();
    await view.getByRole('button', { name: 'Set up levels' }).click();
    await view.getByRole('button', { name: 'Steady' }).click();
    await view.getByLabel('Highest level').fill('20');
    await view.getByLabel('XP in a usual chapter').fill('60');
    await view.getByLabel('XP in a usual fight').fill('30');
    const rows = view.locator('.levels-table tbody tr');
    await expect(rows).toHaveCount(20);
    await expect(rows.nth(2)).toHaveText('320025067');   // level 3, 200 to the next, 250 in all, chapter 6, 7 fights
    await view.getByRole('button', { name: 'Exploding' }).click();
    await view.getByLabel('% more each level').fill('180');
    await expect(view.locator('.warn')).toContainText('a billion');
    await view.getByLabel('% more each level').fill('10');

    await view.getByRole('button', { name: 'Add a loot table' }).click();
    const loot = view.locator('.loot');
    await expect(loot.locator('tbody tr').nth(2)).toContainText('5%');
    await loot.getByLabel('Weight 1').fill('0'); await loot.getByLabel('Weight 2').fill('0');
    await loot.getByRole('button', { name: 'Roll 10 times' }).click();
    await expect(loot.getByRole('status')).toContainText('A rare weapon × 10');
    await loot.getByRole('button', { name: 'Copy as a notice' }).click();
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('```stat-notice\n[A common chest]\nA rare weapon × 10\n```');
    await axe(page);
    await view.evaluate(e => e.scrollTo(0, 0));
    await page.screenshot({ path: 'test-results/powers-numbers.png', fullPage: true });
    await expect.poll(() => JSON.parse(fs.readFileSync(file, 'utf8')).leveling).toMatchObject({ kind: 'growth', by: 10, cap: 20, perChapter: 60 });
    await expect.poll(() => JSON.parse(fs.readFileSync(file, 'utf8')).loot?.[0].entries.map(e => e.weight)).toEqual([0, 0, 5]);
  } finally { await app.close(); }
});
