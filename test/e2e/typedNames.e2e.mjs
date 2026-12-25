// Typing other names, and a change on the roadmap right before an answer.
import { test, expect } from '@playwright/test';
import { launch, tempNovel } from './app.mjs';

const inv = (page, name, ...args) => page.evaluate(([n, a]) => window.inkwright.invoke(n, a), [name, args]);

test('other names can be typed with spaces and commas, in Cast and on the roadmap', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1500, height: 950 });
  try {
    for (const [id, name, relations] of [['ann', 'Ann', [{ to: 'gone-one', type: 'enemy', strength: -5 }]], ['bo', 'Bo', []]]) await inv(page, 'cast.save', { schemaVersion: 1, id, name, aliases: [], sex: 'other', role: '', ancestry: [{ race: 'human', share: 1 }], relations });
    await inv(page, 'roadmap.save', { version: 2, nodes: [{ id: 'a', kind: 'character', title: 'Ann', chapter: null, x: 0, y: 0 }, { id: 'p', kind: 'character', title: 'Proposed One', chapter: null, proposed: true, x: 0, y: 200 }], links: [] });
    const go = n => page.locator('.nav').getByRole('button', { name: n, exact: true }).click();
    await go('Cast');
    const field = page.locator('.cast').getByLabel('Aliases');
    await field.pressSequentially('Ann of the Ash, Little Bird');
    await expect(field).toHaveValue('Ann of the Ash, Little Bird');
    await page.locator('.cast').getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(async () => (await inv(page, 'cast.get', 'ann')).value.aliases).toEqual(['Ann of the Ash', 'Little Bird']);
    // somebody who was deleted is not shown as the first other person
    await page.locator('.cast').getByRole('tab', { name: 'Relations' }).click();
    await expect(page.getByLabel('Relation 1: who').locator('option:checked')).toHaveText('gone-one (no longer in the cast)');

    await go('Roadmap');
    await page.locator('.prop').filter({ hasText: 'Proposed One' }).click();
    const also = page.getByLabel('Also called (comma separated)');
    await also.pressSequentially('The Grey Man, Old Tom');
    await page.locator('.inspector').getByRole('button', { name: 'Accept', exact: true }).click();   // within the 0.6 s before it is stored
    await expect.poll(async () => { const p = (await inv(page, 'roadmap.state')).value.map.nodes.find(n => n.id === 'p'); return [!!p.proposed, p.aliases]; }).toEqual([false, ['The Grey Man', 'Old Tom']]);
    await expect(also).toHaveValue('The Grey Man, Old Tom');
  } finally { await app.close(); }
});
