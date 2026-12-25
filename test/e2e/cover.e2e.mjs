// M9 "done when" (HANDOFF Part 7.2, scenario 13): the cover studio paints text-free art through (fake) ComfyUI,
// shows KDP's sizes, previews the cover, exports a 1600 × 2560 eBook JPEG and a paperback PDF whose page is exactly
// the calculated wrap, and refuses art from a model whose license doesn't allow selling.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { launch, tempNovel } from './app.mjs';
import { fakeComfy, PNG } from '../fakes/comfy.mjs';
const require = createRequire(import.meta.url);
const ce = require('../../electron/core/coverExport.cjs');
const cover = require('../../electron/core/cover.cjs');

test('cover studio: paint art, see the KDP sizes, export the eBook JPEG and the paperback wrap, block a non-commercial model', async () => {
  const comfy = await fakeComfy({ models: { checkpoints: ['juggernautXL_ragnarok.safetensors'] } });
  const novel = tempNovel();
  fs.mkdirSync(path.join(novel, '.margin'), { recursive: true });
  fs.writeFileSync(path.join(novel, '.margin', 'book.json'), JSON.stringify({ title: 'The Keeper’s Light', author: 'T. L. Writer', trim: '6x9' }));
  // art someone made with FLUX.1 [dev] (non-commercial)
  fs.mkdirSync(path.join(novel, 'Art', 'Covers', 'Old'), { recursive: true });
  fs.writeFileSync(path.join(novel, 'Art', 'Covers', 'Old', 'flux.png'), PNG);
  fs.writeFileSync(path.join(novel, 'Art', 'Covers', 'Old', 'flux.json'), JSON.stringify({ kind: 'cover', modelId: 'flux1-dev', model: 'flux1-dev-fp8.safetensors', license: 'FLUX.1 [dev] Non-Commercial License', created: '2026-01-01' }));
  const { app, page } = await launch({ novel, width: 1500, height: 1000, settings: { comfyHost: comfy.base, ollamaHost: 'http://127.0.0.1:9' } });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Book', exact: true }).click();
    const studio = page.locator('.cover-studio');
    await expect(studio).toContainText('Cover studio');

    // the size for KDP: 6 × 9, 500 cream pages → 1.25 in spine, 13.5 × 9.25 in
    await studio.getByLabel('Page count').fill('500');
    await expect(studio.locator('.cover-dims')).toContainText('1.25 in');
    await expect(studio.locator('.cover-dims')).toContainText('13.5 in × 9.25 in');
    await expect(studio.locator('.cover-dims')).toContainText('4050 × 2775 px');

    // the license block
    await studio.getByLabel('Cover picture').selectOption('Art/Covers/Old/flux.png');
    await expect(studio.getByRole('alert')).toContainText('does not allow commercial use');
    await expect(studio.getByRole('button', { name: 'Export for KDP' })).toBeDisabled();

    // paint new art: no text in the prompt, tall, saved under Art/Covers/<book>/ and picked
    await studio.getByLabel('Cover art idea').fill('a lighthouse on a black cliff in a storm');
    await studio.getByRole('button', { name: 'Paint cover art' }).click();
    await expect(studio.getByLabel('Cover picture')).toHaveValue(/^Art\/Covers\/The Keeper’s Light\//, { timeout: 30000 });
    const wf = Object.values(comfy.calls.prompts[0].prompt);
    expect(wf.find(n => n.class_type === 'CLIPTextEncode').inputs.text).toMatch(/no text/i);
    const latent = wf.find(n => n.class_type === 'EmptyLatentImage').inputs;
    expect(latent.height / latent.width).toBeGreaterThan(1.5);
    await expect(studio.getByRole('alert')).toHaveCount(0);

    await studio.getByLabel('Tagline').fill('Every lamp has a keeper.');
    await studio.getByRole('button', { name: 'Show preview' }).click();
    await expect(studio.getByAltText('eBook cover preview')).toBeVisible({ timeout: 20000 });
    await expect(studio.getByAltText('The cover at Amazon thumbnail size')).toBeVisible();
    await expect(studio).toContainText('smaller than the 1600 × 2560 eBook cover');   // the fake art is 1 × 1 px

    await studio.getByRole('button', { name: 'Export for KDP' }).click();
    await expect(page.locator('.toast').last()).toContainText('Upload/Covers', { timeout: 30000 });
    const dir = path.join(novel, 'Upload', 'Covers');
    const files = fs.readdirSync(dir);
    const jpg = fs.readFileSync(path.join(dir, files.find(f => f.endsWith('.jpg'))));
    expect(ce.jpegSize(jpg)).toEqual({ width: 1600, height: 2560 });
    // the whole page was rendered, not just a screen's height stretched to 2560: the author's name (light text,
    // 120 px above the bottom) is really there
    const band = await app.evaluate(({ nativeImage }, file) => {
      const img = nativeImage.createFromPath(file);
      const { width } = img.getSize(), bmp = img.toBitmap();
      let bright = 0;
      for (let y = 2340; y < 2440; y += 2) for (let x = 300; x < 1300; x += 2) { const i = (y * width + x) * 4; if (bmp[i] + bmp[i + 1] + bmp[i + 2] > 600) bright++; }
      return bright;
    }, path.join(dir, files.find(f => f.endsWith('.jpg'))));
    expect(band).toBeGreaterThan(200);
    const pdf = fs.readFileSync(path.join(dir, files.find(f => f.endsWith('.pdf'))));
    const dims = cover.paperback({ trim: '6x9', pages: 500, paper: 'cream' });
    expect(ce.checkWrap(pdf, dims)).toEqual([]);
    expect(ce.pdfPageSize(pdf)).toEqual({ width: 13.5, height: 9.25, pages: 1 });

    // the brief for a human designer
    await app.evaluate(({ shell }) => { shell.showItemInFolder = () => {}; });
    await studio.getByText('Hire a designer instead').click();
    await studio.getByLabel('Notes for the designer').fill('No swords, please.');
    await studio.getByRole('button', { name: 'Make the brief' }).click();
    const brief = path.join(dir, 'The Keeper’s Light - brief for the designer.pdf');
    await expect.poll(() => fs.existsSync(brief), { timeout: 20000 }).toBe(true);
    expect(ce.pdfPageSize(fs.readFileSync(brief)).width).toBeCloseTo(8.27, 1);
    fs.copyFileSync(brief, 'test-results/brief.pdf');

    // the same cover in the e-book, and the painted picture under a chapter title (ADR 088)
    await page.getByRole('button', { name: 'Use the Cover studio' }).click();
    await expect(page.getByText('from the Cover studio below')).toBeVisible();
    const pics = page.locator('.card', { hasText: 'Pictures in the chapters' });
    const saved = () => { try { return JSON.parse(fs.readFileSync(path.join(novel, '.margin', 'book.json'), 'utf8')).pictures || []; } catch { return []; } };
    const add = async (/** @type {string} */ file) => { await pics.getByRole('combobox', { name: 'Picture', exact: true }).selectOption(file); await pics.getByLabel('In chapter').selectOption({ index: 1 }); await pics.getByRole('button', { name: 'Add' }).click(); await expect.poll(() => saved().map((/** @type {any} */ p) => p.file)).toEqual([file]); };
    const epub = path.join(novel, 'b.epub');
    await app.evaluate(({ dialog, shell }, file) => { dialog.showSaveDialog = /** @type {any} */ (async () => ({ canceled: false, filePath: file })); shell.showItemInFolder = () => {}; }, epub);
    const make = () => page.evaluate(() => /** @type {any} */ (window).inkwright.invoke('book.epub', []));
    await add('Art/Covers/Old/flux.png');
    const refused = await make();
    expect(refused.ok).toBe(false);
    expect(JSON.stringify(refused)).toContain('does not allow commercial use');
    expect(fs.existsSync(epub)).toBe(false);
    await pics.getByRole('button', { name: 'Take out' }).click();
    await expect.poll(() => saved().length).toBe(0);
    await add(await studio.getByLabel('Cover picture').inputValue());
    await pics.getByLabel('Caption').fill('The storm');
    await expect.poll(() => saved()[0]?.caption).toBe('The storm');
    await expect(pics.locator('li img')).toBeVisible();
    await pics.screenshot({ path: 'test-results/book-pictures.png' });
    expect(await make()).toMatchObject({ ok: true });
    const zip = await require('jszip').loadAsync(fs.readFileSync(epub));
    expect(ce.jpegSize(await zip.file('OEBPS/cover.jpg').async('nodebuffer'))).toEqual({ width: 1600, height: 2560 });
    expect(await zip.file('OEBPS/ch002.xhtml').async('string')).toContain('<figcaption>The storm</figcaption>');
    expect([...(await zip.file('OEBPS/pic2-1.jpg').async('nodebuffer')).subarray(0, 2)]).toEqual([0xff, 0xd8]);
  } finally { await app.close(); await comfy.close(); }
});

test('cover studio: letters typed while an answer is still on its way stay (long novels)', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1500, height: 1000 });
  try {
    await app.evaluate(({ ipcMain }) => {
      const all = ipcMain._invokeHandlers;
      for (const [channel, handler] of all) all.set(channel, async (...a) => { const r = await handler(...a); if (a.includes('cover.set')) await new Promise(ok => setTimeout(ok, 250)); return r; });
    });
    await page.locator('.nav').getByRole('button', { name: 'Book', exact: true }).click();
    const field = page.locator('.cover-studio').getByLabel('Tagline');
    await field.pressSequentially('Every lamp has a keeper', { delay: 60 });
    await page.waitForTimeout(600);
    await expect(field).toHaveValue('Every lamp has a keeper');
  } finally { await app.close(); }
});

test('cover studio: a wide banner is cut from the chosen part of the picture, shown, and saved at the exact size', async () => {
  const novel = tempNovel(), dir = path.join(novel, 'Upload', 'Covers');
  fs.mkdirSync(path.join(novel, '.margin'), { recursive: true }); fs.mkdirSync(path.join(novel, 'Art', 'Covers', 'Ash'), { recursive: true });
  fs.writeFileSync(path.join(novel, '.margin', 'book.json'), JSON.stringify({ title: 'Ash and Bone', author: 'T. L. Writer' }));
  const { app, page } = await launch({ novel, width: 1500, height: 1000, settings: { comfyHost: 'http://127.0.0.1:9', ollamaHost: 'http://127.0.0.1:9' } });
  try {
    await app.evaluate(({ shell }) => { shell.showItemInFolder = () => {}; });
    // red above, blue below; made by the author, so without a sidecar
    const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 2560; const x = c.getContext('2d'); x.fillStyle = '#c02020'; x.fillRect(0, 0, 1600, 1280); x.fillStyle = '#2020c0'; x.fillRect(0, 1280, 1600, 1280); return c.toDataURL('image/png').split(',')[1]; });
    fs.writeFileSync(path.join(novel, 'Art', 'Covers', 'Ash', 'mine.png'), Buffer.from(png, 'base64'));
    await page.evaluate(() => window.inkwright.invoke('cover.set', [{ art: 'Art/Covers/Ash/mine.png' }]));
    await page.locator('.nav').getByRole('button', { name: 'Book', exact: true }).click();
    const box = page.locator('.cover-studio details', { hasText: 'Wide banner' });
    await box.getByText('Wide banner').click();
    await box.getByLabel('Which part of the picture').fill('0');
    await box.getByRole('button', { name: 'Show the banner' }).click();
    await expect(box.getByAltText('Banner preview')).toBeVisible({ timeout: 20000 });
    await box.screenshot({ path: 'test-results/cover-banner.png' });
    expect(fs.existsSync(dir)).toBe(false);   // only shown so far
    const corner = () => app.evaluate(({ nativeImage }, d) => { const img = nativeImage.createFromPath(d), b = img.toBitmap(), i = (300 * img.getSize().width + 20) * 4; return { size: img.getSize(), red: b[i + 2], blue: b[i] }; }, path.join(dir, 'Ash and Bone - banner.jpg'));
    await box.getByRole('button', { name: 'Save the banner' }).click();
    await expect(page.locator('.toast').last()).toContainText('Ash and Bone - banner.jpg', { timeout: 20000 });
    const top = await corner();
    expect(top.size).toEqual({ width: 2500, height: 625 });
    expect(top.red).toBeGreaterThan(top.blue + 60);
    await box.getByLabel('Which part of the picture').fill('100');
    await expect(box.getByAltText('Banner preview')).toHaveCount(0);   // the old look is gone with the new choice
    await box.getByRole('button', { name: 'Save the banner' }).click();
    await expect.poll(async () => { const c = await corner(); return c.blue - c.red; }, { timeout: 20000 }).toBeGreaterThan(60);
  } finally { await app.close(); }
});

// 3D titles (ADR 113): Blender is never started in tests. Without it the page says what to do; with a finished title the
// preview and both exports use it, and a changed book title is refused until the lettering is made again.
test('cover studio: a 3D title needs Blender, lands on the cover, and never goes out with an old book title', async () => {
  const t3 = require('../../electron/core/title3d.cjs');
  const novel = tempNovel(), book = title => fs.writeFileSync(path.join(novel, '.margin', 'book.json'), JSON.stringify({ title, author: 'T. L. Writer', trim: '6x9' }));
  fs.mkdirSync(path.join(novel, '.margin'), { recursive: true }); book('Ash');
  const { app, page } = await launch({ novel, width: 1500, height: 1000, settings: { comfyHost: 'http://127.0.0.1:9', ollamaHost: 'http://127.0.0.1:9' } });
  const invoke = (name, ...a) => page.evaluate(([n, x]) => window.inkwright.invoke(n, x), [name, a]);
  try {
    await app.evaluate(({ shell }) => { shell.showItemInFolder = () => {}; });
    await page.locator('.nav').getByRole('button', { name: 'Book', exact: true }).click();
    const studio = page.locator('.cover-studio');
    await studio.getByLabel('Lettering').selectOption({ label: '3D: Gold' });
    await expect(studio).toContainText('3D lettering needs Blender 4.2 or newer');
    await expect(studio.getByRole('button', { name: 'Get Blender' })).toBeVisible();
    await studio.getByLabel('Page count').fill('300');
    await studio.getByRole('button', { name: 'Show preview' }).click();
    await expect(studio).toContainText('The 3D title is not made yet');
    expect((await invoke('cover.export')).error).toMatch(/3D title is not made yet/);
    await invoke('book.settings', { cover: 'studio' });
    expect((await invoke('book.epub')).error).toMatch(/3D title is not made yet/);   // never a flat title without a word

    // a finished title, as Blender would leave it: a yellow block
    const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 950; c.height = 350; const x = c.getContext('2d'); x.fillStyle = '#ffd000'; x.fillRect(0, 0, 950, 350); return c.toDataURL('image/png').split(',')[1]; });
    fs.mkdirSync(path.join(novel, 'Upload', 'Covers'), { recursive: true });
    fs.writeFileSync(path.join(novel, 'Upload', 'Covers', 'Ash - 3D title gold.png'), Buffer.from(png, 'base64'));
    await invoke('cover.set', { title3d: { material: 'gold', key: t3.key('Ash', 'gold'), file: 'Upload/Covers/Ash - 3D title gold.png', lines: 1, width: 950, height: 350 } });
    const shown = (await invoke('cover.preview')).value;
    expect(shown.warnings.join(' ')).not.toMatch(/3D title|contrast/);
    const yellow = await page.evaluate(async src => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return [...x.getImageData(i.width / 2, Math.round(i.height * 0.13), 1, 1).data]; }, shown.image);
    expect(yellow[0]).toBeGreaterThan(200); expect(yellow[2]).toBeLessThan(60);
    const out = await invoke('cover.export');
    expect(out.error || '').toBe('');
    expect(out.value.files).toHaveLength(2);

    book('Ash and Bone');
    expect((await invoke('cover.export')).error).toMatch(/not made yet for this title/);
  } finally { await app.close(); }
});
