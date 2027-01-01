// The last words typed are never lost (ADR 064): the page saves 1.2 s after the last key, so closing the window,
// quitting, closing the novel, a failed save or a crash inside that time must still keep the text.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { launch as start, tempNovel } from './app.mjs';

const launch = o => start({ width: 1600, height: 1000, ...o });   // wide enough to show the chapter list
const WORDS = 'The bell rang twice before dawn.';

/** Opens chapter 1 and types at its end. */
async function type(page, words = WORDS) {
  await page.locator('.files .file', { hasText: 'Arrival' }).first().click();
  const editor = page.locator('.editor-content');
  await expect(editor).toContainText('Arrival');
  await page.locator('.editor-content [contenteditable="true"], .editor-content[contenteditable="true"]').first().focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.insertText(` ${words}`);
}
const chapter = dir => path.join(dir, 'Chapters', '01 Arrival.md');
const closed = app => new Promise(resolve => { app.process().once('exit', resolve); });

for (const [name, leave] of /** @type {[string, (app: any) => Promise<any>][]} */ ([
  ['closing the window', app => app.evaluate(({ BrowserWindow }) => { setTimeout(() => BrowserWindow.getAllWindows()[0].close()); })],
  ['quitting', app => app.evaluate(({ app: a }) => { setTimeout(() => a.quit()); })],
])) {
  test(`${name} right after typing saves the text first`, async () => {
    const dir = tempNovel();
    const { app, page } = await launch({ novel: dir });
    const gone = closed(app);
    try {
      await type(page);
      await leave(app);
      await gone;
      expect(fs.readFileSync(chapter(dir), 'utf8')).toContain(WORDS);
    } finally { await app.close().catch(() => {}); }
  });
}

test('"Restart and update" saves the text before the installer starts', async () => {
  const dir = tempNovel();
  const { app, page } = await launch({ novel: dir });
  try {
    await type(page);
    // the fake installer notes what the chapter holds at the moment it would start
    await app.evaluate((_e, file) => {
      const t = /** @type {any} */ (globalThis).inkwrightTest;
      t.install = () => { t.atInstall = process.getBuiltinModule('fs').readFileSync(file, 'utf8'); };
      t.updateReady();
    }, chapter(dir));
    await page.evaluate(() => window.inkwright.invoke('update.install'));
    await expect.poll(() => app.evaluate(() => /** @type {any} */ (globalThis).inkwrightTest.atInstall || '')).toContain(WORDS);
  } finally { await app.close(); }
});

test('closing the novel right after typing saves the text first', async () => {
  const dir = tempNovel();
  const { app, page } = await launch({ novel: dir });
  try {
    await type(page);
    await page.getByRole('button', { name: 'Close novel' }).click();
    await expect(page.locator('.tile').first()).toBeVisible();
    await expect.poll(() => fs.readFileSync(chapter(dir), 'utf8')).toContain(WORDS);
  } finally { await app.close(); }
});

test('after a crash the unsaved text is offered, and goes back in only when the author says so', async () => {
  test.setTimeout(120000);
  const dir = tempNovel();
  const before = fs.readFileSync(chapter(dir), 'utf8');
  const first = await launch({ novel: dir });
  let { app, page } = first;
  try {
    await app.evaluate(() => { /** @type {any} */ (globalThis).inkwrightTest.api['novel.save'] = () => new Promise(() => {}); });
    await type(page);
    await page.waitForTimeout(700);   // inside the 1.2 s before the page saves
    // the whole process tree: a helper process left over keeps the single-instance lock
    const gone = closed(app);
    // taskkill also fails when a helper ends by itself meanwhile; that the app is gone is checked by `gone`
    if (process.platform === 'win32') { try { execFileSync('taskkill', ['/PID', String(app.process().pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* see above */ } } else app.process().kill('SIGKILL');
    await gone;
    // Windows keeps the lock of a killed program for a moment, longer on a busy PC
    const lock = path.join(first.userData, 'lockfile');
    await expect.poll(() => { try { fs.rmSync(lock, { force: true }); return true; } catch { return false; } }, { timeout: 20000 }).toBe(true);
    expect(fs.readFileSync(chapter(dir), 'utf8')).toBe(before);

    ({ app, page } = await launch({ novel: dir, userData: first.userData }));
    await page.locator('.files .file', { hasText: 'Low Tide' }).first().click();
    await expect(page.locator('.recovered')).toHaveCount(0);
    await page.locator('.files .file', { hasText: 'Arrival' }).first().click();
    const offer = page.locator('.recovered');
    await expect(offer).toContainText('not saved');
    await offer.getByRole('button', { name: 'Show it' }).click();
    await expect(offer).toContainText(WORDS);
    expect(fs.readFileSync(chapter(dir), 'utf8')).toBe(before);   // nothing written by itself

    await offer.getByRole('button', { name: 'Put it back' }).click();
    await expect(offer).toHaveCount(0);
    await expect(page.locator('.editor-content')).toContainText(WORDS);
    expect(fs.readFileSync(chapter(dir), 'utf8')).toContain(WORDS);
    expect(fs.readdirSync(path.join(first.userData, 'recovery'), { recursive: true }).filter(f => String(f).endsWith('.json'))).toEqual([]);
  } finally { await app.close(); }
});

test('a save that fails keeps the text for the next start', async () => {
  const dir = tempNovel();
  const first = await launch({ novel: dir });
  let { app, page } = first;
  try {
    await app.evaluate(() => { /** @type {any} */ (globalThis).inkwrightTest.api['novel.save'] = () => { throw new Error('The disk is full.'); }; });
    await type(page);
    await expect(page.locator('.save.error')).toBeVisible();
    await app.close();
    ({ app, page } = await launch({ novel: dir, userData: first.userData }));
    await page.locator('.files .file', { hasText: 'Arrival' }).first().click();
    await expect(page.locator('.recovered')).toBeVisible();
    await page.locator('.recovered').getByRole('button', { name: 'Delete it' }).click();
    await expect(page.locator('.recovered')).toHaveCount(0);
  } finally { await app.close(); }
});

// Saving waits for the disk without stopping the app (ADR 176); here the disk answers only when the test says so.
test('while a save waits for the disk, typing goes on and a new name waits for the saved page', async () => {
  const dir = tempNovel();
  const { app, page } = await launch({ novel: dir });
  try {
    await app.evaluate((_e, file) => {
      const g = /** @type {any} */ (globalThis), { io, real } = process.getBuiltinModule('module').createRequire(file)(file);
      g.held = [];
      io.fsync = (fd, cb) => { g.held.push(() => real.fsync(fd, cb)); };
      g.letGo = () => { io.fsync = real.fsync; for (const go of g.held) go(); };
    }, path.resolve('electron/storage/io.cjs'));
    await type(page);
    await expect(page.locator('.save')).toContainText(/saving/i);
    await page.keyboard.insertText(' Nobody came.');
    await page.evaluate(() => { const w = /** @type {any} */ (window); w.order = []; w.renamed = window.inkwright.invoke('novel.rename', ['Chapters/01 Arrival.md', 'Landfall']).then(r => { w.order.push('renamed'); return r; }); });
    await page.waitForTimeout(400);
    expect(fs.readFileSync(chapter(dir), 'utf8')).not.toContain(WORDS);   // the old chapter, whole
    expect(await page.evaluate(() => /** @type {any} */ (window).order)).toEqual([]);
    await app.evaluate(() => /** @type {any} */ (globalThis).letGo());
    const to = await page.evaluate(() => /** @type {any} */ (window).renamed);
    const now = fs.readFileSync(path.join(dir, to.value), 'utf8');
    expect(now).toContain(WORDS);
    expect(now).toContain('# Landfall');
  } finally { await app.close(); }
});

test('recovered text never overwrites a change made elsewhere since the crash', async () => {
  const dir = tempNovel();
  const { app, page } = await launch({ novel: dir });
  try {
    const rel = 'Chapters/01 Arrival.md';
    await type(page, 'A saved sentence.');
    await expect.poll(() => fs.readFileSync(chapter(dir), 'utf8')).toContain('A saved sentence.');
    await page.locator('.files .file', { hasText: 'Low Tide' }).first().click();
    await expect(page.locator('.editor-content')).toContainText('Low Tide');
    // what a crash leaves behind, then Margin or sync changes the heading of the same chapter
    await page.evaluate(async ([r, words]) => {
      const { text, hash } = (await window.inkwright.invoke('novel.load', [r])).value;
      await window.inkwright.invoke('recovery.keep', [r, `${text.trimEnd()}\n\n${words}\n`, hash]);
    }, [rel, WORDS]);
    fs.writeFileSync(chapter(dir), fs.readFileSync(chapter(dir), 'utf8').replace('# Arrival', '# Arrival by night'));
    await page.locator('.files .file', { hasText: 'Arrival' }).first().click();
    await page.locator('.recovered').getByRole('button', { name: 'Put it back' }).click();
    await expect(page.locator('.recovered')).toHaveCount(0);
    const now = fs.readFileSync(chapter(dir), 'utf8');
    expect(now).toContain('# Arrival by night');
    expect(now).toContain(WORDS);
  } finally { await app.close(); }
});
