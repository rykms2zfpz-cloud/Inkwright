// ADR 159: pins of a region map hide by group, and a place lists the scenes that play there.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { launch, tempNovel } from './app.mjs';

test('pins hide by group, and a town lists its scenes', async () => {
  const dir = tempNovel(), { app, page } = await launch({ novel: dir, width: 1500, height: 1000 });
  try {
    const ask = (/** @type {string} */ name, /** @type {any[]} */ ...args) => page.evaluate(([n, a]) => window.inkwright.invoke(n, a), [name, args]).then(r => r.value);
    await ask('world.start', { cosmology: 'single-world', preset: 'classic-high-fantasy', world: 'Saltmere' });
    const body = (await ask('world.state')).nodes.find(n => n.scale === 'body'), land = (await ask('world.add', { parent: body.id, scale: 'region', name: 'Hollow Coast' })).node;
    const map = (await ask('world.region', land.id)).map, town = (await ask('world.keepTown', land.id, map.towns[0].key)).node;
    fs.writeFileSync(path.join(dir, 'Chapters', '03 Low Tide.md'), `# Low Tide\n\nThe gates of ${town.name} were shut.\n\n---\n\nNobody slept.\n`);
    await page.locator('.nav').getByRole('button', { name: 'Universe', exact: true }).click();
    const view = page.locator('.world');
    await view.locator('.world-tree').getByRole('button', { name: 'Hollow Coast', exact: true }).click();
    await expect(view.locator('.place-scenes')).toContainText(`3.1 The gates of ${town.name} were shut.`);
    await view.getByRole('tab', { name: 'Map' }).click();
    const pins = view.locator('.region-map .town');
    await expect(pins.first()).toBeVisible();
    const before = await pins.count();
    expect(before).toBeGreaterThan(1);
    await view.getByRole('checkbox', { name: 'Only where a scene plays' }).check();
    await expect(pins).toHaveCount(1);
    await page.screenshot({ path: 'test-results/map-folders.png' });
    await view.getByRole('checkbox', { name: 'Only where a scene plays' }).uncheck();
    await expect(pins).toHaveCount(before);
    await view.getByRole('button', { name: /^Yours 1$/ }).click();
    await expect(pins).toHaveCount(before - 1);
    await view.locator('.region .orbits').getByRole('button', { name: town.name, exact: true }).click();
    await expect(pins).toHaveCount(before);   // the chosen one shows anyway
    await view.locator('.place-scenes').getByRole('button', { name: '3.1' }).click();
    await expect(page.locator('.file-row .file.on .n')).toHaveText('3');
  } finally { await app.close(); }
});
