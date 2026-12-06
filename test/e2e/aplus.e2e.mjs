// A+ content (ADR 028): a story-moment picture becomes the 1940 × 600 banner and a 600 × 600 square, both JPEG under
// 2 MB marked 300 DPI in Upload/A+ Content; the cover picture gets a reuse warning; the text check names KDP's rules.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { launch, tempNovel } from './app.mjs';
const require = createRequire(import.meta.url);
const ap = require('../../electron/core/aplus.cjs');
const ce = require('../../electron/core/coverExport.cjs');

test('A+ content: banner and square from a picture, cover reuse warning, text check', async () => {
  const novel = tempNovel();
  fs.mkdirSync(path.join(novel, '.margin'), { recursive: true });
  fs.writeFileSync(path.join(novel, '.margin', 'book.json'), JSON.stringify({ title: 'Embers', author: 'T. L. Writer' }));
  const dir = path.join(novel, 'Art', 'Chapters', '01 Arrival');
  const covers = path.join(novel, 'Art', 'Covers', 'Embers');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(covers, { recursive: true });
  const side = { kind: 'moment', modelId: 'z-image-turbo-gguf', model: 'z_image_turbo-Q8_0.gguf', license: 'Apache-2.0', created: '2026-12-06T10:00:00Z' };
  fs.writeFileSync(path.join(dir, 'wreck.json'), JSON.stringify({ ...side, title: 'The wreck' }));
  fs.writeFileSync(path.join(covers, 'cover.json'), JSON.stringify({ ...side, kind: 'cover', book: 'Embers', created: '2026-12-05T10:00:00Z' }));
  fs.writeFileSync(path.join(novel, '.margin', 'cover.json'), JSON.stringify({ art: 'Art/Covers/Embers/cover.png' }));

  const { app, page } = await launch({ novel, width: 1500, height: 1000 });
  try {
    // real pictures: a wide 2400 × 1600 painting and a cover, made with Electron's own image tools
    for (const [file, w, h] of [[path.join(dir, 'wreck.png'), 2400, 1600], [path.join(covers, 'cover.png'), 1600, 2560]]) {
      const png = await app.evaluate(({ nativeImage }, [w, h]) => {
        const bmp = Buffer.alloc(w * h * 4);
        for (let i = 0; i < bmp.length; i += 4) { bmp[i] = (i / 4) % w % 256; bmp[i + 1] = Math.floor(i / 4 / w) % 256; bmp[i + 2] = 120; bmp[i + 3] = 255; }
        return nativeImage.createFromBitmap(bmp, { width: w, height: h }).toPNG().toString('base64');
      }, [w, h]);
      fs.writeFileSync(file, Buffer.from(png, 'base64'));
    }

    await page.locator('.nav').getByRole('button', { name: 'Book', exact: true }).click();
    const box = page.locator('[data-tour="aplus"]');
    await expect(box.getByRole('combobox', { name: 'Picture', exact: true })).toHaveValue('Art/Chapters/01 Arrival/wreck.png');   // not the cover
    await expect(box.getByAltText('A+ picture preview')).toBeVisible();
    await box.getByRole('button', { name: 'Export for A+' }).click();
    await expect(page.locator('.toast')).toContainText('Upload/A+ Content/Embers - banner.jpg');

    await box.getByLabel('Module').selectOption('three');
    await box.getByLabel('Picture number').selectOption('2');
    await box.getByLabel('Part of the picture to keep').selectOption('top');
    await box.getByRole('button', { name: 'Export for A+' }).click();
    await expect(page.locator('.toast').last()).toContainText('Embers - three 2.jpg');

    const out = path.join(novel, 'Upload', 'A+ Content');
    const banner = fs.readFileSync(path.join(out, 'Embers - banner.jpg'));
    expect(ce.jpegSize(banner)).toEqual({ width: 1940, height: 600 });
    expect(ap.checkFile(banner, ap.MODULES[0])).toEqual([]);
    const sq = fs.readFileSync(path.join(out, 'Embers - three 2.jpg'));
    expect(ce.jpegSize(sq)).toEqual({ width: 600, height: 600 });
    expect(ap.dpiOf(sq)).toBe(300);

    // the cover picture: KDP wants A+ pictures that aren't on the page already
    await box.getByRole('combobox', { name: 'Picture', exact: true }).selectOption('Art/Covers/Embers/cover.png');
    await expect(box).toContainText('This is your cover picture');

    await box.getByLabel('A+ text to check').fill('The #1 fantasy of the year, free with Kindle Unlimited! Visit www.example.com');
    await expect(box.locator('.aplus-notes')).toContainText('Boastful claims');
    await expect(box.locator('.aplus-notes')).toContainText('Promotions');
    await expect(box.locator('.aplus-notes')).toContainText('Links');
    await box.getByLabel('A+ text to check').fill('Three sisters cross a drowned kingdom to bring back the light.');
    await expect(box).toContainText('No problems found');
  } finally { await app.close(); }
});
