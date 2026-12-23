// Plot lines as rows (ADR 116): marks from the roadmap, the quiet stretch, planning ahead by mouse and by keyboard.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'node:module';
import { launch, tempNovel } from './app.mjs';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

test('plot lines: where a setup was planted, that it went quiet, and coming back to it in the outline', async () => {
  const dir = tempNovel(), own = path.join(dir, '.margin'), chapters = path.join(dir, 'Chapters');
  for (let i = 4; i <= 18; i++) fs.writeFileSync(path.join(chapters, `${String(i).padStart(2, '0')} Day ${i}.md`), `# Day ${i}\n\nThe tide came in.${i === 9 ? ' Mara waited.' : ''}\n`);
  const at = n => `Chapters/${fs.readdirSync(chapters).sort()[n - 1]}`;
  fs.mkdirSync(path.join(own, 'inkwright'), { recursive: true });
  fs.writeFileSync(path.join(own, 'roadmap.json'), JSON.stringify({ nodes: [
    { id: 'k', kind: 'thread', title: 'The missing ledger page', status: 'open' }, { id: 'o', kind: 'thread', title: 'The harbour master’s oath', status: 'open' }, { id: 'm', kind: 'character', title: 'Mara' },
    { id: 'e1', kind: 'event', title: 'A page is torn out', chapter: at(1) }, { id: 'e2', kind: 'event', title: 'Ink on a sleeve', chapter: at(4) },
    { id: 'e3', kind: 'event', title: 'The oath is sworn', chapter: at(6) }, { id: 'e4', kind: 'event', title: 'The oath is kept', chapter: at(12) },
  ], links: [{ id: 'a', from: 'e1', to: 'k', kind: 'plants' }, { id: 'b', from: 'e2', to: 'k', kind: 'plants' }, { id: 'c', from: 'e3', to: 'o', kind: 'plants' }, { id: 'd', from: 'o', to: 'e4', kind: 'paysOff' }] }));
  const file = path.join(own, 'inkwright', 'outline.json'), happens = n => JSON.parse(fs.readFileSync(file, 'utf8')).chapters.find(c => c.number === n)?.happens;
  fs.writeFileSync(file, JSON.stringify({ version: 2, story: null, total: 30, follow: true, arcs: [{ name: 'The first tide', from: 1, to: 20 }, { name: 'High water', from: 21, to: 30 }], chapters: [{ number: 20, title: 'Back at the quay', summary: 'Mara finds the missing ledger page.', happens: [] }] }));
  const { app, page } = await launch({ novel: dir, width: 1600, height: 900 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Roadmap', exact: true }).click();
    await page.getByRole('button', { name: 'Plot lines', exact: true }).click();
    const view = page.locator('.plot-lines'), rows = view.locator('.plot-row');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText('15 chapters without it (5–19)');
    await expect(rows.nth(1)).toContainText('paid');
    await expect(rows.nth(1).locator('.pm.pay')).toHaveCount(1);
    // by mouse: chapter 25 of the second row, and out again
    const track = rows.nth(1).locator('.plot-track');
    await track.click({ position: { x: 24 * 24 + 12, y: 6 } });
    await expect.poll(() => happens(25)).toEqual(['Come back to “The harbour master’s oath”']);
    await rows.nth(1).locator('.pm.plan').click();
    await expect.poll(() => happens(25)).toEqual([]);
    // by keyboard: the form
    await rows.nth(0).locator('.plot-name').click();
    await expect(page.locator('.inspector').getByLabel('Title')).toHaveValue('The missing ledger page');
    await view.getByLabel(/^Come back to/).fill('22');
    await view.getByRole('button', { name: 'Plan it' }).click();
    await expect.poll(() => happens(22)).toEqual(['Come back to “The missing ledger page”']);
    await expect(view.getByRole('button', { name: 'Take it out' })).toBeVisible();
    await page.evaluate(AXE);
    const r = await page.evaluate(() => /** @type {any} */ (window).axe.run('.plot-lines', { runOnly: ['wcag2a', 'wcag2aa'] }));
    expect(r.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(', ')}`)).toEqual([]);
    await page.screenshot({ path: 'test-results/plot-lines.png' });
    await view.getByRole('button', { name: /^People and things/ }).click();
    await expect(rows.first()).toContainText('Mara');
    await rows.nth(0).locator('.pm').first().click();
    await expect(page.locator('.inspector').getByLabel('Title')).toHaveValue('Mara');
    // no outline: the page says how to get one
    fs.rmSync(file);
    await page.getByRole('button', { name: 'Timeline' }).click(); await page.getByRole('button', { name: 'Plot lines', exact: true }).click();
    await view.getByRole('button', { name: 'outline the coming chapters' }).click();
    await expect(page.locator('.story-outline')).toBeVisible();
  } finally { await app.close(); }
});
