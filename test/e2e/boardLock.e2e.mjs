// ADR 153: a drag on a locked board moves the picture and never a card; E unlocks.
import { test, expect } from '@playwright/test';
import { launch, tempNovel } from './app.mjs';

test('boards: cards are locked until E, in the Roadmap and in the Story graph', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1500, height: 900 });
  try {
    const ask = (/** @type {string} */ name, /** @type {any[]} */ ...args) => page.evaluate(([n, a]) => window.inkwright.invoke(n, a), [name, args]).then(r => r.value);
    const go = (/** @type {string} */ n) => page.locator('.nav').getByRole('button', { name: n, exact: true }).click(), lock = page.locator('.board-lock');
    const drag = async (/** @type {any} */ el, /** @type {number} */ by) => { const b = await el.boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 + by, b.y + b.height / 2 + by / 2, { steps: 6 }); await page.mouse.up(); return b; };
    const map = (await ask('roadmap.state')).map;
    await ask('roadmap.save', { ...map, nodes: [{ id: 'e1', kind: 'event', title: 'The ford', summary: '', chapter: null, x: 0, y: 0 }, { id: 'e2', kind: 'event', title: 'The debt', summary: '', chapter: null, x: 300, y: 0 }], links: [] });
    await go('Roadmap');
    const ford = page.locator('.react-flow__node', { hasText: 'The ford' }), spot = () => ask('roadmap.state').then(s => { const n = s.map.nodes.find((/** @type {any} */ x) => x.id === 'e1'); return [n.x, n.y]; });
    await expect(lock).toHaveText('Cards locked');
    const was = await drag(ford, 120);
    await expect.poll(async () => Math.round((await ford.boundingBox())?.x - was.x)).toBeGreaterThan(100);   // the picture went along
    await page.waitForTimeout(1000);   // longer than the delay before a move is saved
    expect(await spot()).toEqual([0, 0]);
    await page.getByPlaceholder('Find…').fill('e');   // an e that is typed is no command
    await expect(lock).toHaveText('Cards locked');
    await page.getByPlaceholder('Find…').fill('');
    await page.locator('.roadmap h1').click();
    await page.keyboard.press('e');
    await expect(lock).toHaveText('Cards can move');
    await drag(ford, 120);
    await expect.poll(async () => (await spot())[0]).toBeGreaterThan(60);

    await go('Story graph');
    await expect(lock).toHaveText('Points locked');   // locked again on each page
    const point = page.locator('.graph-canvas g.node > :first-child').first();
    await expect(point).toBeVisible();
    await page.waitForTimeout(1500);   // the points come to rest
    const from = await point.boundingBox(), other = page.locator('.graph-canvas g.node > :first-child').nth(1), rest = await other.boundingBox();
    await drag(point, 90);
    const now = await point.boundingBox(), next = await other.boundingBox();
    expect(Math.abs((now?.x || 0) - (from?.x || 0) - 90)).toBeLessThan(12);
    expect(Math.abs((next?.x || 0) - (rest?.x || 0) - 90)).toBeLessThan(12);   // all of it moved together
    await point.click();
    await expect(page.locator('.graph-details h3')).toBeVisible();
    await lock.click();
    await expect(lock).toHaveAttribute('aria-pressed', 'true');
  } finally { await app.close(); }
});
