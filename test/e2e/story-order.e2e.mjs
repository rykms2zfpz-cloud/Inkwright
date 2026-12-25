// The order of happening beside the order of telling (ADR 137): a flashback is placed, the warning about it goes, the roadmap file stays.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'node:module';
import { launch, tempNovel } from './app.mjs';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

test('timeline: as told and as it happens; a flashback finds its place', async () => {
  const dir = tempNovel(), own = path.join(dir, '.margin'), at = n => `Chapters/${fs.readdirSync(path.join(dir, 'Chapters')).filter(f => f.endsWith('.md')).sort()[n - 1]}`;
  fs.mkdirSync(own, { recursive: true });
  const nodes = [{ id: 'm', kind: 'character', title: 'Mara', x: 0, y: -200 }, { id: 'e1', kind: 'event', title: 'The storm', chapter: at(1), x: 0, y: 0 },
    { id: 'e2', kind: 'event', title: 'Mara drowns', chapter: at(2), x: 300, y: 0, states: [{ entity: 'm', key: 'status', value: 'dead' }] }, { id: 'e3', kind: 'event', title: 'Mara builds the lamp', chapter: at(3), x: 600, y: 0 },
    { id: 'e4', kind: 'event', title: 'The harbour is founded', chapter: null, x: -400, y: 0 }];
  fs.writeFileSync(path.join(own, 'roadmap.json'), JSON.stringify({ nodes, links: [{ id: 'l', from: 'm', to: 'e3', kind: 'involves' }] }));
  const { app, page } = await launch({ novel: dir, width: 1600, height: 900 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Roadmap', exact: true }).click();
    const side = page.locator('.inspector');
    await expect(side).toContainText('Mara takes part in “Mara builds the lamp”');
    await page.getByRole('button', { name: 'Timeline', exact: true }).click();
    await expect(page.locator('.timeline .tl-chapter').nth(1)).toContainText('The storm');
    await page.getByRole('button', { name: 'As it happens' }).click();
    const list = page.locator('.story-order ol .tl-item b'), item = (/** @type {string} */ t) => page.locator('.story-order .tl-item').filter({ has: page.locator('b', { hasText: t }) });
    await expect(list).toHaveText(['The storm', 'Mara drowns', 'Mara builds the lamp']);
    await item('Mara builds the lamp').click();
    await side.getByLabel('Happens').selectOption('before…');
    await side.getByLabel('This event').selectOption('The storm');
    await expect(list).toHaveText(['Mara builds the lamp', 'The storm', 'Mara drowns']);
    await expect(item('Mara builds the lamp')).toContainText('told in chapter 3');
    await expect(item('Mara builds the lamp')).toContainText('happens before “The storm”');
    await item('The harbour is founded').click();                      // backstory that no chapter tells
    await side.getByLabel('Happens').selectOption('before the book begins');
    await expect(list.first()).toHaveText('The harbour is founded');
    await item('The storm').click();
    await side.getByLabel('Happens').selectOption('after…');
    await side.getByLabel('This event').selectOption('Mara builds the lamp');
    await expect(page.getByText(/go round in a circle/).first()).toBeVisible();
    await expect(side.getByLabel('Happens')).toHaveValue('');
    await page.screenshot({ path: 'test-results/story-order.png' });
    await side.getByRole('button', { name: '×' }).click();
    await expect(side).toContainText('Continuity (3)');                 // three events without wires, as before
    await expect(side).not.toContainText('takes part in');              // she may build a lamp before she dies
    await page.evaluate(AXE);
    const r = await page.evaluate(() => /** @type {any} */ (window).axe.run('.timeline-page', { runOnly: ['wcag2a', 'wcag2aa'] }));
    expect(r.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(', ')}`)).toEqual([]);
    expect(JSON.parse(fs.readFileSync(path.join(own, 'inkwright', 'story-order.json'), 'utf8')).events).toEqual({ e3: { how: 'before', to: 'e1' }, e4: { how: 'before', to: null } });
    expect(JSON.parse(fs.readFileSync(path.join(own, 'roadmap.json'), 'utf8')).nodes).toEqual(nodes);
  } finally { await app.close(); }
});

test('timeline: one lane per faction, as told and as it happens; a click opens the event', async () => {
  const dir = tempNovel(), own = path.join(dir, '.margin'), names = fs.readdirSync(path.join(dir, 'Chapters')).filter(f => f.endsWith('.md')).sort();
  fs.mkdirSync(path.join(own, 'inkwright'), { recursive: true });
  fs.writeFileSync(path.join(own, 'inkwright', 'factions.json'), JSON.stringify({ schemaVersion: 1, factions: [{ id: 'salt-guild', name: 'Salt Guild' }, { id: 'lamp-order', name: 'Lamp Order' }] }));
  fs.writeFileSync(path.join(own, 'roadmap.json'), JSON.stringify({ nodes: [{ id: 'a', kind: 'event', title: 'The Salt Guild closes the harbour', chapter: `Chapters/${names[0]}`, x: 0, y: 0 },
    { id: 'b', kind: 'event', title: 'A fire at night', summary: 'The Lamp Order and the Salt Guild blame each other.', chapter: `Chapters/${names[2]}`, x: 600, y: 0 }, { id: 'c', kind: 'event', title: 'Mara leaves', chapter: `Chapters/${names[2]}`, x: 600, y: 200 }], links: [] }));
  const { app, page } = await launch({ novel: dir, width: 1600, height: 900 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Roadmap', exact: true }).click();
    await page.getByRole('button', { name: 'Timeline', exact: true }).click();
    await page.getByLabel('One lane per').selectOption('faction');
    const lane = (/** @type {string} */ name) => page.locator('.lanes tbody tr').filter({ has: page.getByRole('rowheader', { name, exact: true }) });
    await expect(page.locator('.lanes thead th')).toHaveCount(3);   // the names, and the two chapters with events
    await expect(lane('Salt Guild').locator('.tl-item')).toHaveCount(2);
    await expect(lane('Lamp Order').locator('.tl-item b')).toHaveText(['A fire at night']);
    await expect(lane('Everything else').locator('.tl-item b')).toHaveText(['Mara leaves']);
    await page.screenshot({ path: 'test-results/time-lanes.png' });
    await page.evaluate(AXE);
    const bad = await page.evaluate(() => /** @type {any} */ (window).axe.run('.timeline-page', { runOnly: ['wcag2a', 'wcag2aa'] }).then((/** @type {any} */ r) => r.violations.map((/** @type {any} */ v) => v.id)));
    expect(bad).toEqual([]);
    await page.getByRole('button', { name: 'As it happens' }).click();
    await expect(lane('Lamp Order')).toContainText('chapter 3');
    await lane('Lamp Order').getByText('A fire at night').click();
    await expect(page.locator('.inspector').getByLabel('Title')).toHaveValue('A fire at night');
    await page.getByLabel('One lane per').selectOption('place');
    await expect(page.locator('.lanes')).toContainText('No event belongs to a region yet.');
  } finally { await app.close(); }
});
