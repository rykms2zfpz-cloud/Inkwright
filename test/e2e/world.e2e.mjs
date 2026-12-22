// The Universe page (Builders M16, ADR 078): start a universe, change laws down the tree, and find it all again.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'node:module';
import { launch, tempNovel } from './app.mjs';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const axe = async page => {
  await page.evaluate(AXE);
  const r = await page.evaluate(() => /** @type {any} */ (window).axe.run('.world', { runOnly: ['wcag2a', 'wcag2aa'] }));
  expect(r.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(', ')}`)).toEqual([]);
};

test('universe: start it, add a place, switch a law off, see the planes, and remove a place', async () => {
  const dir = tempNovel(), folder = path.join(dir, '.margin', 'inkwright', 'world');
  const read = id => JSON.parse(fs.readFileSync(path.join(folder, `${id}.json`), 'utf8'));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950 });
  try {
    const nav = page.locator('.nav'), view = page.locator('.world');
    await nav.getByRole('button', { name: 'Universe', exact: true }).click();
    await view.getByRole('group', { name: 'How the universe is built' }).getByRole('button', { name: /^Single world/ }).click();
    await view.getByRole('group', { name: 'Laws' }).getByRole('button', { name: /^Classic high fantasy/i }).click();
    await view.getByLabel('Name of the first world').fill('Saltmere');
    await axe(page);
    expect(fs.existsSync(folder), 'nothing is written before the start').toBe(false);
    await view.getByRole('button', { name: 'Start this universe' }).click();
    const tree = view.getByRole('navigation', { name: 'Places' });
    await expect(tree.getByRole('button', { name: 'Saltmere', exact: true })).toBeVisible();
    await page.screenshot({ path: 'test-results/world-about.png' });

    await tree.getByRole('button', { name: 'Saltmere', exact: true }).click();
    await view.getByLabel('Name', { exact: true }).nth(1).fill('The Glass Coast');
    await view.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(tree.getByRole('button', { name: 'The Glass Coast', exact: true })).toBeVisible();
    await view.getByLabel('Notes').fill('Tides twice a night.');
    await view.getByRole('tab', { name: 'Laws' }).click();
    await expect(view.getByText('from The universe').first()).toBeVisible();
    await view.getByRole('button', { name: 'Switch off Ley lines' }).click();
    await view.getByLabel('Tilt of the axis, in degrees').fill('40');
    await expect(view.getByText('Switched off here:')).toBeVisible();
    await expect.poll(() => [read('saltmere').without, read('saltmere').params, read('saltmere').notes]).toEqual([['ley-lines'], { 'seasons.tiltDeg': 40 }, 'Tides twice a night.']);
    await page.screenshot({ path: 'test-results/world-laws.png' });
    await axe(page);
    await tree.getByRole('button', { name: 'The Glass Coast', exact: true }).click();
    await view.getByRole('tab', { name: 'Laws' }).click();
    await expect(view.getByLabel('Tilt of the axis, in degrees')).toHaveValue('40');
    await expect(view.getByRole('button', { name: 'Switch off Ley lines' })).toHaveCount(0);

    await tree.getByRole('button', { name: 'The universe', exact: true }).click();
    await view.getByRole('tab', { name: 'Picture' }).click();
    await expect(view.locator('.plane-node')).toHaveCount(4);
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'test-results/world-planes.png' });
    await axe(page);
    await view.locator('.plane-node').getByRole('button', { name: /^Mortal world/ }).click();
    await expect(view.getByLabel('Name', { exact: true }).first()).toHaveValue('Mortal world');

    page.once('dialog', d => { expect(d.message()).toContain('the 3 places inside it'); d.accept(); });
    await view.getByRole('button', { name: 'Remove Mortal world…' }).click();
    await expect(tree.getByRole('button', { name: 'Saltmere', exact: true })).toHaveCount(0);
    expect(fs.existsSync(path.join(folder, 'saltmere.json'))).toBe(false);
    expect(await view.evaluate(e => e.scrollWidth <= e.clientWidth), 'nothing sticks out of the page').toBe(true);
  } finally { await app.close(); }
});
