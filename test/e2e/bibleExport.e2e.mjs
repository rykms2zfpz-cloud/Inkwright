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
