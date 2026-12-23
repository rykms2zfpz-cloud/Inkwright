// The Cast view's "3D models" form (M15 15a, ADR 061): add a model, see what is wrong with a bad one, remove it.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { launch, tempNovel } from './app.mjs';
const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

test('3D models: add one from a file, a fake file is refused, remove it again', async () => {
  const dir = tempNovel();
  const { app, page, userData } = await launch({ novel: dir, width: 1500, height: 950 });
  const answer = f => app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, f);
  const good = path.join(dir, 'Elf Ears.fbx'), fake = path.join(dir, 'fake.fbx');
  fs.writeFileSync(good, Buffer.concat([Buffer.from('Kaydara FBX Binary  \0'), Buffer.alloc(64, 7)]));
  fs.writeFileSync(fake, 'not a model');
  try {
    await page.locator('.nav').getByRole('button', { name: 'Cast', exact: true }).click();
    await page.getByRole('button', { name: '3D models…' }).click();
    const dlg = page.getByRole('dialog', { name: '3D models' });
    await expect(dlg).toContainText('No models added yet');
    await answer(fake);
    await dlg.getByRole('button', { name: 'Pick model file…' }).click();
    await dlg.getByLabel('Name', { exact: true }).fill('Elf Ears');
    await dlg.getByLabel('Which part?').selectOption('long-elf-ears');
    await dlg.getByRole('button', { name: 'Add model' }).click();
    await expect(dlg.getByRole('alert')).toContainText('licence');
    await dlg.getByLabel('Licence').fill('my own work');
    await dlg.getByRole('button', { name: 'Add model' }).click();
    await expect(dlg.getByRole('alert')).toContainText('does not look like a real FBX');

    await answer(good);
    await dlg.getByRole('button', { name: 'Pick model file…' }).click();
    const pictures = ['ears_basecolor.png', 'ears_normal.png'].map(n => { const p = path.join(dir, n); fs.writeFileSync(p, 'x'); return p; });
    await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: p }); }, pictures);
    await dlg.getByRole('button', { name: 'Pick textures…' }).click();
    await expect(dlg).toContainText('Recognised: colour, bumps.');
    if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'form.png') });
    await dlg.getByRole('button', { name: 'Add model' }).click();
    await expect(dlg.getByLabel('Added models')).toContainText('elf-ears');
    await expect(dlg.getByLabel('Added models')).toContainText('Long elf ears');
    const reg = JSON.parse(fs.readFileSync(path.join(userData, 'studio', 'assets', 'registry.json'), 'utf8'));
    expect(reg.assets[0]).toMatchObject({ id: 'elf-ears', for: { part: 'long-elf-ears' }, licence: 'my own work', skeleton: 'none' });
    expect(reg.assets[0].files.map(f => f.name)).toEqual(['Elf Ears.fbx', 'ears_basecolor.png', 'ears_normal.png']);

    await dlg.getByLabel('What is it?').selectOption('creature');
    await expect(dlg).toContainText('stands in for everyone of this race');
    if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'list.png') });
    await page.evaluate(AXE);
    const bad = await page.evaluate(() => window.axe.run(document.querySelector('.cast-models'), { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } }));
    expect(bad.violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => `${v.id}: ${v.nodes[0].html}`)).toEqual([]);

    page.on('dialog', d => d.accept());
    await dlg.getByRole('button', { name: 'Remove elf-ears' }).click();
    await expect(dlg).toContainText('No models added yet');
    expect(fs.existsSync(good)).toBe(true);   // the author's own file is never touched
    await dlg.getByRole('button', { name: 'Close' }).click();
    await expect(dlg).toHaveCount(0);
  } finally { await app.close(); }
});
