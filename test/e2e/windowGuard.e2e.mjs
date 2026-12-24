// Step 1.5a (ADR 066): another page never reaches Inkwright's functions, and calls can't name any path on the PC.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';
import { launch, tempNovel } from './app.mjs';

test('another local page can’t open in the window, and could not call if it did', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-e2e-other-'));
  const other = path.join(dir, 'index.html');
  fs.writeFileSync(other, '<!DOCTYPE html><title>other</title><p>Another page');
  const novel = tempNovel();
  const { app, page } = await launch({ novel });
  try {
    const call = (name, ...args) => page.evaluate(([n, a]) => window.inkwright.invoke(n, a), [name, args]);
    expect((await call('novel.info')).ok).toBe(true);
    expect((await call('novel.load', '.margin/setup.json')).code).toBe('CALL_REFUSED');
    expect((await call('library.trash', dir)).code).toBe('CALL_REFUSED');
    expect((await call('settings.set', { koboldExe: 'C:\\Windows\\System32\\calc.exe' })).code).toBe('CALL_REFUSED');
    expect(fs.existsSync(dir)).toBe(true);
    expect((await call('settings.set', { blenderPath: 'C:\\Windows\\System32\\calc.exe' })).code).toBe('CALL_REFUSED');
    // the cover: only a picture picked with the button, then it can also be taken out and put back
    const cover = path.join(dir, 'cover.png');
    expect((await call('book.settings', { cover })).code).toBe('CALL_REFUSED');
    await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, cover);
    expect((await call('book.pickCover')).value.cover).toBe(cover);
    for (const c of ['studio', cover, '']) expect((await call('book.settings', { cover: c })).value.cover).toBe(c);
    await expect(call('constructor')).rejects.toThrow(/Unknown call/);

    // the page tries to go there by itself: refused
    await page.evaluate(u => { location.href = u; }, pathToFileURL(other).href);
    await page.waitForTimeout(500);
    expect(page.url()).toBe('app://inkwright/index.html');
    // forced there from outside, it has the bridge but gets no answer
    await app.evaluate(({ BrowserWindow }, f) => BrowserWindow.getAllWindows()[0].loadFile(f), other);
    await expect(page.locator('p')).toHaveText('Another page');
    await expect(page.evaluate(() => window.inkwright.invoke('novel.info'))).rejects.toThrow(/may not use Inkwright/);
  } finally { await app.close(); }
});

test('the window gets no camera, microphone or location, and can still copy (T14)', async () => {
  const { app, page } = await launch({ novel: tempNovel() });
  try {
    const state = await page.evaluate(async () => {
      const of = async (/** @type {any} */ name) => (await navigator.permissions.query({ name })).state;
      const media = await navigator.mediaDevices.getUserMedia({ audio: true }).then(s => { s.getTracks().forEach(t => t.stop()); return 'given'; }, e => e.name);
      return { media, location: await of('geolocation'), camera: await of('camera'), read: await of('clipboard-read'), copy: await of('clipboard-write') };
    });
    expect(state.media).not.toBe('given');   // the name of the error depends on whether the PC has a microphone
    expect(state).toMatchObject({ location: 'denied', camera: 'denied', read: 'denied', copy: 'granted' });
  } finally { await app.close(); }
});
