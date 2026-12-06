// M11 crash reports (ADR 025): errors in the window and a crashed window become redacted reports on this PC; the
// next start says so once; Settings shows the report exactly as it would be shared, copies it and deletes them all.
import { test, expect } from '@playwright/test';
import os from 'os';
import path from 'path';
import { launch, tempNovel } from './app.mjs';
import fs from 'fs';
const VERSION = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'package.json'), 'utf8')).version;

test('a window error and a window crash are kept as redacted reports, shown in Settings, and can be deleted', async () => {
  test.setTimeout(90000);
  const first = await launch({ novel: tempNovel() });
  let { app, page } = first;
  try {
    const home = os.homedir();
    // an error in the page whose message has a path in the home folder, an e-mail and a sentence from the book
    await page.evaluate(h => { setTimeout(() => { throw new Error(`Could not read ${h}\\Secret Folder\\notes.json for me@example.com: "The lantern swung over the quiet harbour"`); }); }, home);
    await page.evaluate(() => { Promise.reject(new Error('second problem')); });
    await expect.poll(() => page.evaluate(() => window.inkwright.invoke('crash.list').then(r => r.value.length))).toBe(2);

    await app.close();

    // the next start says so once
    ({ app, page } = await launch({ userData: first.userData }));
    await expect(page.locator('.toast')).toContainText('Inkwright had a problem last time', { timeout: 15000 });

    // the window process crashes: Inkwright reloads it and keeps a report (Playwright can't use a crashed page, so
    // the reloaded window is asked from the main process)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer());
    const count = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents
      .executeJavaScript('window.inkwright.invoke("crash.list").then(r => r.value.length)')).catch(() => -1);
    await expect.poll(count, { timeout: 20000 }).toBe(3);
    await app.close();
    ({ app, page } = await launch({ userData: first.userData }));

    await page.locator('.nav').getByRole('button', { name: 'Settings', exact: true }).click();
    const card = page.locator('[data-tour="crash-reports"]');
    await expect(card.locator('.crash-list li')).toHaveCount(3);
    await expect(card).toContainText('The window stopped');
    // the error report, exactly as it would be shared: no home path, user name, e-mail or book text
    await card.locator('li', { hasText: 'Could not read' }).getByRole('button', { name: 'Look at it' }).click();
    const text = await card.locator('.crash-text').innerText();
    expect(text).toContain(`Inkwright ${VERSION} crash report (window)`);
    expect(text).toContain('<home>');
    for (const secret of [home, os.userInfo().username, 'me@example.com', 'lantern']) expect(text).not.toContain(secret);
    expect(text).not.toContain(path.basename(home));

    await card.locator('li', { hasText: 'second problem' }).getByRole('button', { name: 'Copy' }).click();
    expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toContain('second problem');

    await card.getByRole('button', { name: 'Delete all reports' }).click();
    await expect(card).toContainText('No crash reports');
  } finally { await app.close(); }
});
