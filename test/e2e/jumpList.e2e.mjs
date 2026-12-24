// ADR 090: a start from the taskbar menu opens that novel, also when Inkwright already runs; unknown folders are ignored.
import { test, expect } from '@playwright/test';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { launch, tempNovel } from './app.mjs';
const exe = /** @type {string} */ (/** @type {unknown} */ (createRequire(import.meta.url)('electron')));

test('a second start with a novel switches to it and saves what was typed; an unknown folder does nothing', async () => {
  const one = tempNovel(), two = tempNovel(), stranger = tempNovel();
  const { app, page, userData } = await launch({ novel: one, width: 1400, height: 900, settings: { recent: [one, two] } });
  const start = (/** @type {string} */ dir) => new Promise(done => spawn(exe, ['.', `--novel=${dir}`], { env: { ...process.env, INKWRIGHT_USER_DATA: userData, INKWRIGHT_E2E: '1' }, stdio: 'ignore' }).on('exit', done));
  try {
    const name = page.locator('.titlebar .tb-novel');
    await expect(name).toContainText(path.basename(one));
    await page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    await page.locator('.file-list .file').first().click();
    await page.locator('.prose p').first().click();
    await page.keyboard.type('Zebra');
    await start(stranger);
    await page.waitForTimeout(500);
    await expect(name).toContainText(path.basename(one));
    await start(two);
    await expect(name).toContainText(path.basename(two));
    expect(fs.readFileSync(path.join(one, 'Chapters', '01 Arrival.md'), 'utf8')).toContain('Zebra');
    expect(fs.readFileSync(path.join(two, 'Chapters', '01 Arrival.md'), 'utf8')).not.toContain('Zebra');
  } finally { await app.close(); }
});

test('an idea typed on the Plan page of one novel does not stand in the next one', async () => {
  const [one, two] = [0, 1].map(() => { const d = tempNovel(); fs.rmSync(path.join(d, 'Chapters'), { recursive: true }); return d; });
  const { app, page, userData } = await launch({ novel: one, width: 1400, height: 900, settings: { recent: [one, two] } });
  try {
    const idea = page.getByLabel('Your idea (optional)');
    await idea.fill('A lighthouse that eats ships');
    await new Promise(done => spawn(exe, ['.', `--novel=${two}`], { env: { ...process.env, INKWRIGHT_USER_DATA: userData, INKWRIGHT_E2E: '1' }, stdio: 'ignore' }).on('exit', done));
    await expect(page.locator('.titlebar .tb-novel')).toContainText(path.basename(two));
    await expect(idea).toHaveValue('');
  } finally { await app.close(); }
});
