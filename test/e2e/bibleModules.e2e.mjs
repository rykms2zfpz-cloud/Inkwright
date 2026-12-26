// Story Bible sections that follow the genre (ADR 171).
import { test, expect } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'node:module';
import { launch } from './app.mjs';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const axe = async (/** @type {any} */ page, /** @type {string} */ where) => {
  await page.evaluate(() => document.documentElement.classList.remove('mica'));
  await page.evaluate(AXE);
  const r = await page.evaluate((/** @type {string} */ w) => /** @type {any} */ (window).axe.run(w, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }), where);
  expect(r.violations.map((/** @type {any} */ v) => `${v.id}: ${v.nodes.map((/** @type {any} */ n) => n.target).join(', ')}`)).toEqual([]);
};
/** A new novel whose story setup is a cultivation story inside a novel the hero knows. */
async function setUp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-e2e-modules-'));
  fs.mkdirSync(path.join(dir, 'Chapters'), { recursive: true });
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950, reducedMotion: 'reduce' });
  const ask = (/** @type {string} */ name, /** @type {any[]} */ ...args) => page.evaluate(([n, a]) => /** @type {any} */ (window).inkwright.invoke(n, a), [name, args]);
  const fresh = (await ask('blueprint.get')).value.fresh;
  const saved = await ask('blueprint.save', { ...fresh, step: 'step.review', genres: [{ fromTemplate: { id: 'genre.cultivation', version: 1 }, role: 'primary' }],
    picks: [{ step: 'step.crossover', items: [{ fromTemplate: null, values: [{ key: 'crossover', value: 'story-world' }, { key: 'knowledge', value: 'canon' }] }] }] });
  expect(saved.ok).toBe(true);
  await page.reload();   // an empty novel opens on Plan, which has already looked for a setup
  return { app, page, dir, ask, stored: () => JSON.parse(fs.readFileSync(path.join(dir, '.margin/inkwright/bible-modules.json'), 'utf8')).modules };
}

test('the setup says what the Story Bible will contain; nothing is on before the author ticks it', async () => {
  const { app, page, dir, stored } = await setUp();
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: /^Resume/ }).click();
    const box = page.getByRole('dialog', { name: 'Story setup' }).getByRole('group', { name: 'Your Story Bible will contain' });
    const known = box.getByRole('checkbox', { name: /^Inside a story the hero knows/ }), cult = box.getByRole('checkbox', { name: /^Cultivation/ });
    await expect(known).not.toBeChecked();
    await expect(cult).not.toBeChecked();
    await expect(box.getByText('fits your story', { exact: true })).toHaveCount(2);
    expect(fs.existsSync(path.join(dir, '.margin/inkwright/bible-modules.json'))).toBe(false);
    await cult.click();
    await expect(cult).toBeChecked();
    await expect(box).toContainText('Pills, treasures and money (World rules)');
    await expect(box).not.toContainText('Dao, karma and face (World rules)');
    await box.getByRole('checkbox', { name: /^Ask for everything/ }).click();
    await expect(box).toContainText('Dao, karma and face (World rules)');
    await axe(page, '.bible-modules');
    await page.screenshot({ path: 'test-results/bible-modules-setup.png' });
    expect(stored()).toEqual([expect.objectContaining({ id: 'bible.cultivation', status: 'active', full: true })]);
    expect(fs.existsSync(path.join(dir, 'Story Bible.md'))).toBe(false);
  } finally { await app.close(); }
});
