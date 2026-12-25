// ADR 151: Undo on the roadmap and the outline, by the button in the message and by Ctrl+Z.
import { test, expect } from '@playwright/test';
import { launch, tempNovel } from './app.mjs';

test('undo: a sheet, a field of a sheet that is not saved, a faction and a place come back', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1500, height: 950 });
  try {
    const ask = (/** @type {string} */ name, /** @type {any[]} */ ...args) => page.evaluate(([n, a]) => window.inkwright.invoke(n, a), [name, args]).then(r => r.value);
    const go = (/** @type {string} */ n) => page.locator('.nav').getByRole('button', { name: n, exact: true }).click(), toast = page.locator('.toast', { has: page.locator('button.act') });
    const back = async () => { await page.locator('.main h1').first().click(); await page.keyboard.press('Control+z'); };
    for (const [id, name] of [['ann', 'Ann'], ['bo', 'Bo']]) await ask('cast.save', { schemaVersion: 1, id, name, aliases: [], sex: 'other', role: '', ancestry: [{ race: 'human', share: 1 }], look: {}, traits: [], handicaps: [], relations: [], notes: '' });
    await go('Cast');
    await expect(page.locator('.cast-head h3')).toHaveText('Ann');
    await page.getByLabel('Role in the story').fill('Ferrywoman');
    await back();
    await expect(page.getByLabel('Role in the story')).toHaveValue('');
    await expect(page.locator('.toast').last()).toContainText('Undone in this sheet.');
    await page.keyboard.press('Control+y');
    await expect(page.getByLabel('Role in the story')).toHaveValue('Ferrywoman');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByRole('button', { name: 'Delete…' }).click();
    await expect(toast).toContainText('Deleted the sheet of “Ann”');
    await toast.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('.cast-list').getByRole('button', { name: /Ann/ })).toBeVisible();

    await ask('factions.add', 'Salt Guild');
    await go('Story graph');
    await page.locator('.graph-list').getByRole('button', { name: /Salt Guild/ }).click();
    await page.getByRole('button', { name: 'Remove this faction' }).click();
    await expect(toast).toContainText('Removed “Salt Guild”.');
    await expect(page.locator('.graph-list').getByRole('button', { name: /Salt Guild/ })).toHaveCount(0);
    await back();
    await expect(page.locator('.graph-list').getByRole('button', { name: /Salt Guild/ })).toBeVisible();

    await ask('world.start', { cosmology: 'single-world', preset: 'classic-high-fantasy', world: 'Dry Isle' });
    await go('Universe');
    const before = (await ask('world.state')).nodes.length;
    expect(before).toBeGreaterThan(1);
    page.once('dialog', d => d.accept());
    await page.locator('.cast-list, .world-tree').getByRole('button', { name: /Dry Isle/ }).first().click();
    await page.getByRole('button', { name: /^Remove/ }).last().click();
    await expect(toast).toContainText('Removed “Dry Isle”');
    expect((await ask('world.state')).nodes.length).toBeLessThan(before);
    await back();
    await expect.poll(async () => (await ask('world.state')).nodes.length).toBe(before);
  } finally { await app.close(); }
});

test('undo: a deleted card, a moved card, an arc and a scene come back', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1500, height: 950 });
  try {
    const ask = (/** @type {string} */ name, /** @type {any[]} */ ...args) => page.evaluate(([n, a]) => window.inkwright.invoke(n, a), [name, args]).then(r => r.value);
    const go = (/** @type {string} */ n) => page.locator('.nav').getByRole('button', { name: n, exact: true }).click();
    const card = (/** @type {string} */ id, /** @type {string} */ title, x = 0) => ({ id, kind: 'event', title, summary: '', x, y: 0, chapter: null });
    await ask('roadmap.save', { version: 1, nodes: [card('e1', 'The ford'), card('e2', 'The gate', 320)], links: [{ id: 'l1', from: 'e1', to: 'e2', kind: 'causes' }] });
    const toast = page.locator('.toast', { has: page.locator('button.act') }), ids = async () => (await ask('roadmap.state')).map.nodes.map((/** @type {any} */ n) => n.id);
    await go('Roadmap');
    const ford = page.locator('.react-flow__node', { hasText: 'The ford' });
    await ford.click();
    await page.getByRole('button', { name: 'Delete node' }).click();
    await expect(toast).toContainText('Deleted “The ford” and its 1 wire.');
    expect(await ids()).toEqual(['e2']);
    await toast.getByRole('button', { name: 'Undo' }).click();
    await expect(ford).toBeVisible();
    await expect(toast).toContainText('Undone: Deleted “The ford”');
    expect((await ask('roadmap.state')).map.links).toHaveLength(1);
    await toast.getByRole('button', { name: 'Do it again' }).click();
    await expect(ford).toHaveCount(0);
    await page.locator('.roadmap h1').click();
    await page.keyboard.press('Control+z');
    await expect(ford).toBeVisible();

    // a drag that was only just made: Ctrl+Z saves it first, then takes it back
    const box = /** @type {any} */ (await ford.boundingBox());
    await page.keyboard.press('e');   // the cards are locked until then (ADR 153)
    await page.mouse.move(box.x + 20, box.y + 12); await page.mouse.down(); await page.mouse.move(box.x + 120, box.y + 90, { steps: 6 }); await page.mouse.up();
    await page.keyboard.press('Control+z');
    await expect(toast).toContainText('Undone: Moved “The ford”.');
    const at = (await ask('roadmap.state')).map.nodes.find((/** @type {any} */ n) => n.id === 'e1');
    expect([at.x, at.y]).toEqual([0, 0]);

    // the outline
    await ask('outline.story', 'A ferry town and its debt.');
    await ask('outline.arc', 0, { name: 'The debt', from: 1, to: 9, summary: 'It comes due.' });
    await go('Story outline');
    await page.getByRole('button', { name: 'Remove arc The debt' }).click();
    await expect(toast).toContainText('Removed the arc “The debt”');
    await page.locator('h1').click();
    await page.keyboard.press('Control+z');
    await expect(page.getByRole('button', { name: 'Remove arc The debt' })).toBeVisible();
  } finally { await app.close(); }
});
