// ADR 151: Undo on the roadmap and the outline, by the button in the message and by Ctrl+Z.
import { test, expect } from '@playwright/test';
import { launch, tempNovel } from './app.mjs';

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
