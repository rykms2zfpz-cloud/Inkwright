// ADR 092: files dropped from the Explorer.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

test('dropped files become chapters after a yes, a folder opens as a novel, other files are refused; the page can’t make up a path', async () => {
  const novel = tempNovel(), other = tempNovel(), d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-drop-'));
  fs.writeFileSync(path.join(d, 'book.md'), '# The Gate\n\nIt was shut.\n\n# The Key\n\nIt was lost.\n');
  fs.writeFileSync(path.join(d, 'x.exe'), 'no');
  const { app, page } = await launch({ novel, width: 1400, height: 900 });
  try {
    await app.evaluate(({ dialog }) => { const g = /** @type {any} */ (globalThis); g.asked = []; g.answer = 1; dialog.showMessageBox = /** @type {any} */ (async (/** @type {any} */ _w, /** @type {any} */ o) => { g.asked.push(`${o.message}\n${o.detail}`); return { response: g.answer }; }); });
    const answer = (/** @type {number} */ n) => app.evaluate((_e, v) => { /** @type {any} */ (globalThis).answer = v; }, n), asked = () => app.evaluate(() => /** @type {any} */ (globalThis).asked);
    const cdp = await page.context().newCDPSession(page);
    const drag = (/** @type {'dragEnter' | 'dragOver' | 'drop'} */ type, /** @type {string[]} */ files) => cdp.send('Input.dispatchDragEvent', { type, x: 700, y: 400, data: { items: [], files, dragOperationsMask: 1 } });
    const drop = async (/** @type {string[]} */ ...files) => { await drag('dragEnter', files); await expect(async () => { await drag('dragOver', files); await expect(page.getByText('Drop it here')).toBeVisible({ timeout: 500 }); }).toPass({ timeout: 10000 }); /* a held file sends dragover all the time */ await drag('drop', files); await expect(page.getByText('Drop it here')).toHaveCount(0); };
    const count = () => fs.readdirSync(path.join(novel, 'Chapters')).length;

    await drop(path.join(d, 'book.md'));
    await expect.poll(async () => (await asked()).length).toBe(1);
    expect((await asked())[0]).toMatch(/Add 2 chapters[\s\S]*The Gate[\s\S]*The Key/);
    expect(count(), 'Cancel adds nothing').toBe(3);
    await answer(0);
    await drop(path.join(d, 'book.md'));
    await expect(page.locator('.toast')).toContainText('Added 2 chapters');
    expect(count()).toBe(5);
    await page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    await expect(page.locator('.file-list .file')).toHaveCount(5);
    await expect(page.locator('.file-list .file').last()).toContainText('The Key');

    await drop(path.join(d, 'x.exe'));
    await expect(page.locator('.toast')).toContainText('You can drop Word');
    await drop(other);
    await expect(page.locator('.titlebar .tb-novel')).toContainText(path.basename(other));
    const made = await page.evaluate(() => /** @type {any} */ (window).inkwright.dropped([new File(['x'], 'C:\\\\Windows\\\\win.ini')]));
    expect(made.ok, 'a file the page made has no path').toBe(false);
  } finally { await app.close(); }
});
