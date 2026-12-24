// Pictures of every page, for looking at the design before and after a change. Not part of the normal run:
//   INKWRIGHT_SHOTS=<folder> npx playwright test shots
// An invented full novel in five looks (ultrawide, desktop in three themes, portrait), and an empty one.
import { test } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { launch } from './app.mjs';
import { bigNovel, lifeOf } from '../../scripts/bigNovel.mjs';

const OUT = process.env.INKWRIGHT_SHOTS || '';
const PAGES = ['Library', 'Plan', 'Story outline', 'Cast', 'Power system', 'Universe', 'Roadmap', 'Story graph', 'Write', 'Style & voice', 'Notes desk', 'Revise', 'Images', 'Book', 'Publish', 'Reference books', 'Help', 'Settings'];
const LOOKS = [
  { name: 'wide-light', width: 3440, height: 1440, theme: 'light', full: true }, { name: 'desk-light', width: 1440, height: 900, theme: 'light', full: true },
  { name: 'desk-dark', width: 1440, height: 900, theme: 'dark', full: true }, { name: 'desk-sepia', width: 1440, height: 900, theme: 'sepia', full: true },
  { name: 'tall-light', width: 1080, height: 1920, theme: 'light', full: true }, { name: 'empty-light', width: 1440, height: 900, theme: 'light', full: false },
];
const ONLY = (process.env.INKWRIGHT_SHOTS_PAGES || '').split(',').filter(Boolean);

test.describe.configure({ mode: 'parallel' });
for (const look of LOOKS) test(`pictures: ${look.name}`, async () => {
  test.skip(!OUT, 'only with INKWRIGHT_SHOTS');
  test.setTimeout(180000);
  const novel = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-shots-'));
  if (look.full) { bigNovel(novel, { chapters: 40, words: 60000 }); lifeOf(novel, { people: 14 }); } else { fs.mkdirSync(path.join(novel, 'Chapters')); fs.writeFileSync(path.join(novel, 'Chapters', '01 First.md'), '# First\n\n'); }
  const { app, page } = await launch({ novel, width: 1440, height: 900, settings: { theme: look.theme } });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: look.width, height: look.height, deviceScaleFactor: 1, mobile: false });
  for (const [i, name] of PAGES.entries()) {
    if (ONLY.length && !ONLY.includes(name)) continue;
    const button = page.locator('.nav').getByRole('button', { name, exact: true });
    if (!await button.count()) { console.log(`${look.name}: no button "${name}"`); continue; }
    await button.first().click();
    await page.waitForTimeout(1200);
    const dir = path.join(OUT, `${String(i + 1).padStart(2, '0')} ${name}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${look.name}.png`), Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  }
  await app.close();
  fs.rmSync(novel, { recursive: true, force: true });
});
