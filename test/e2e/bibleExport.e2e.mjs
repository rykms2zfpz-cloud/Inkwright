// Export to Story Bible (Builders M14b, ADR 076): review, export, edit by hand, export again; the author's line stays.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'node:module';
import { launch, tempNovel } from './app.mjs';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

test('export to Story Bible: a new file, then only the changed lines, and the author’s own line is kept', async () => {
  const dir = tempNovel();
  const file = path.join(dir, 'Story Bible.md'), read = () => fs.readFileSync(file, 'utf8');
  fs.rmSync(file, { force: true });
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950, reducedMotion: 'reduce' });
  try {
    const save = more => page.evaluate(m => /** @type {any} */ (window).inkwright.invoke('cast.save', [{ id: 'wren', name: 'Wren', role: 'lamplighter', ancestry: [{ race: 'human', share: 1 }], look: { description: 'Short copper hair.' }, ...m }]), more);
    expect((await save({ age: 34 })).ok).toBe(true);
    await page.locator('.nav').getByRole('button', { name: 'Cast', exact: true }).click();
    const open = page.locator('.cast').getByRole('button', { name: 'Export to Story Bible…' }), box = page.getByRole('dialog', { name: 'Export to Story Bible' });
    await open.click();
    await expect(box.getByRole('group', { name: /^Wren/ })).toContainText('Age / birthday: 34');
    await page.screenshot({ path: 'test-results/bible-export-new.png' });
    expect(fs.existsSync(file)).toBe(false);
    await box.getByRole('button', { name: 'Export 2 parts' }).click();
    await expect(box).toContainText('up to date');
    expect(read()).toMatch(/## 3\. Characters[\s\S]*### Wren\n- \*\*Role in story:\*\* lamplighter[\s\S]*## 4\. /);
    await box.getByRole('button', { name: 'Close', exact: true }).last().click();

    fs.writeFileSync(file, read().replace('Short copper hair.', 'Copper hair, cut with a knife.'));
    expect((await save({ age: 35, look: { description: 'Grey hair.' } })).ok).toBe(true);
    await open.click();
    const wren = box.getByRole('group', { name: /^Wren/ });
    await expect(wren.getByRole('checkbox')).toHaveCount(2);
    await expect(wren.getByRole('checkbox', { name: /35/ })).toBeChecked();
    await expect(wren.getByRole('checkbox', { name: /Grey hair/ })).not.toBeChecked();
    await page.screenshot({ path: 'test-results/bible-export-changed.png' });
    await page.evaluate(AXE);
    const r = await page.evaluate(() => /** @type {any} */ (window).axe.run('.bible-export', { runOnly: ['wcag2a', 'wcag2aa'] }));
    expect(r.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(', ')}`)).toEqual([]);
    await box.getByRole('button', { name: 'Export one part' }).click();
    await expect(box).toContainText('up to date');
    expect(read()).toContain('birthday:** 35');
    expect(read()).toContain('cut with a knife');
    await box.getByRole('button', { name: 'Open the Story Bible' }).click();
    await expect(page.locator('.write, .editor').first()).toContainText('cut with a knife');
  } finally { await app.close(); }
});

test('what is still to fill: listed on the Plan page, brainstormed, answered by hand, and shown in the file (ADR 077)', async () => {
  const { app, page, userData } = await launch({ width: 1600, height: 1000, reducedMotion: 'reduce' });   // the sample novel: every AI answer is recorded
  const file = path.join(userData, 'sample-novel', 'The Keeper’s Light', 'Story Bible.md'), read = () => fs.readFileSync(file, 'utf8');
  try {
    await page.keyboard.press('Control+K');
    await page.keyboard.type('Tour: Find');
    await page.keyboard.press('Enter');
    await expect(page.locator('.titlebar .tb-novel')).toHaveText('The Keeper’s Light');
    await page.locator('.tour-card').press('Escape');
    for (const name of ['Wren', 'Tamsin']) expect((await page.evaluate(n => /** @type {any} */ (window).inkwright.invoke('cast.save', [{ id: n.toLowerCase(), name: n, age: 34, role: 'lamplighter', ancestry: [{ race: 'human', share: 1 }] }]), name)).ok).toBe(true);
    await page.locator('.nav').getByRole('button', { name: 'Cast', exact: true }).click();
    await page.getByRole('button', { name: 'Export to Story Bible…' }).click();
    const box = page.getByRole('dialog', { name: 'Export to Story Bible' });
    await box.getByRole('button', { name: 'Export 3 parts' }).click();
    await expect(box).toContainText('6 things are still open');
    await box.getByRole('button', { name: 'Show the list' }).click();
    const list = page.locator('.bible-gaps');
    await expect(list.locator('li')).toHaveCount(6);

    await list.getByRole('button', { name: 'Brainstorm: Wren: Need' }).click();
    await list.getByRole('button', { name: 'Brainstorm 8 ideas' }).click();
    await expect(page.locator('.bs-card:not(.skeleton)')).toHaveCount(8);
    await page.screenshot({ path: 'test-results/bible-gaps.png' });
    await list.locator('.bs-card').nth(4).click();
    await list.getByRole('button', { name: 'Merge 1 picked' }).click();
    await expect(list.getByRole('textbox', { name: 'Merged entry' })).toHaveValue(/Tidewarden's ledger/);
    await list.getByRole('button', { name: 'Use this' }).click();
    await expect(list.locator('li')).toHaveCount(5);
    expect(read()).toMatch(/### Wren\n(?:- .*\n)*- \*\*Need:\*\* .*Tidewarden's ledger/);

    await list.getByRole('button', { name: 'Write it: Wren: Want' }).click();
    await list.getByLabel('Your answer: Wren: Want').fill('The last lamp.');
    await list.getByRole('button', { name: 'Put it in the Story Bible' }).click();
    await expect(list.locator('li')).toHaveCount(4);
    expect(read()).toContain('- **Want (conscious goal):** The last lamp.');
    await page.evaluate(AXE);
    const r = await page.evaluate(() => /** @type {any} */ (window).axe.run('.bible-gaps', { runOnly: ['wcag2a', 'wcag2aa'] }));
    expect(r.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(', ')}`)).toEqual([]);

    await list.getByRole('button', { name: 'Show in the Story Bible: Wren: Wound' }).click();   // the same line stands under Tamsin, further up
    await expect.poll(() => page.evaluate(() => String(window.getSelection()) || (e => (e ? e.value.slice(e.selectionStart, e.selectionEnd) : ''))(/** @type {any} */ (document.querySelector('.md-area'))))).toContain('Wound / lie they believe');
  } finally { await app.close(); }
});
