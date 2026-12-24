// A robot opens every view with a copy of the sample novel and presses each harmless button once. It knows nothing of what a button
// should do; it finds the ones that break: an error in the window or in the main process, or a window Esc doesn't close.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

const SKIP = /start comfyui|delete|remove|install|download|restart|quit|update|sign in|reset|close novel|training|open studio|forget|dark mode|light mode|[🗑]/iu;
const GROUPS = [['Library', 'Reference books', 'Plan'], ['Story outline', 'Cast', 'Roadmap'], ['Power system'], ['Universe', 'Story graph', 'Style & voice'], ['Write', 'Notes desk', 'Revise', 'Images'], ['Book', 'Publish', 'Help', 'Settings']];

const WINDOWS = '.modal, .setup-sheet';   // the story setup is a sheet over the page, menu included; Esc closes it like any window

/** Marks the next button not pressed yet, in the window on top if there is one. @param {{ done: string[], over: string }} o */
function markNext({ done, over }) {
  const root = [...document.querySelectorAll(over)].pop() || document.querySelector('main') || document.body;
  for (const e of root.querySelectorAll('button,[role=tab],summary,input[type=checkbox],select')) {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (r.width < 3 || r.height < 3 || e.disabled || s.visibility === 'hidden' || s.pointerEvents === 'none' || e.closest('.nav,.titlebar,.statusbar,.acts')) continue;
    const name = `${root.matches(over) ? 'window ' : ''}${e.tagName} ${(e.getAttribute('aria-label') || e.textContent || e.closest('label')?.textContent || e.title || '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
    if (done.includes(name)) continue;
    document.querySelectorAll('[data-robot]').forEach(x => x.removeAttribute('data-robot'));
    e.setAttribute('data-robot', '1');
    return { name, tag: e.tagName };
  }
  return null;
}

for (const views of GROUPS) test(`every button of ${views.join(', ')} can be pressed`, async () => {
  test.setTimeout(150000);
  const novel = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-e2e-robot-')), nobody = 'http://127.0.0.1:9';
  for (const n of ['Chapters', 'Reference Material', 'Story Bible.md', 'Style Guide.md']) fs.cpSync(path.join('resources/sample-novel', n), path.join(novel, n), { recursive: true });
  // No AI program answers, so nothing is written, painted or paid for
  const { app, page } = await launch({ novel, width: 1600, height: 1000, settings: { ollamaHost: nobody, koboldHost: nobody, comfyHost: nobody, claudePath: 'C:/none/claude.exe' } });
  const broken = [], pressed = [];
  let at = 'start';
  page.on('pageerror', e => broken.push(`${at}: ${e.message}`));
  page.on('dialog', d => d.dismiss().catch(() => {}));
  try {
    await app.evaluate(({ dialog, shell }) => {
      const g = /** @type {any} */ (globalThis);
      g.robotErrors = [];
      process.on('uncaughtException', e => g.robotErrors.push(e.stack));
      process.on('unhandledRejection', e => g.robotErrors.push(String(/** @type {any} */ (e)?.stack || e)));
      dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
      dialog.showSaveDialog = async () => ({ canceled: true, filePath: '' });
      dialog.showMessageBox = async (...a) => ({ response: /** @type {any} */ (a.at(-1))?.cancelId ?? 0, checkboxChecked: false });
      shell.openExternal = async () => {}; shell.openPath = async () => ''; shell.showItemInFolder = () => {}; shell.trashItem = async () => {};
    });
    await page.evaluate(() => window.inkwright.invoke('cast.save', [{ schemaVersion: 1, id: 'ada', name: 'Ada', age: 30, aliases: [], sex: 'female', role: '', ancestry: [{ race: 'human', share: 1 }], look: {}, traits: [], handicaps: [], relations: [], notes: '' }]));
    const windows = page.locator(WINDOWS);
    const leave = async () => { for (let i = 0; i < 4 && await windows.count(); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); } if (await windows.count()) { broken.push(`${at}: Esc does not close “${(await windows.last().innerText()).slice(0, 40)}”`); await page.reload(); await page.waitForSelector('.app'); } };
    for (const view of views) {
      const tab = page.locator('.nav').getByRole('button', { name: view, exact: true });
      // a novel created by the last press can still open its setup after `leave` found nothing: close that one too
      await expect(async () => { await leave(); await tab.click({ timeout: 2000 }); }).toPass({ timeout: 20000 });
      await expect.poll(() => page.evaluate(markNext, { done: [], over: WINDOWS }), { message: `${view} has buttons`, timeout: 10000 }).not.toBeNull();   // views load when they are opened
      const done = [];
      const end = Date.now() + 100000 / views.length;
      while (Date.now() < end) {
        await page.waitForTimeout(90);
        const next = await page.evaluate(markNext, { done, over: WINDOWS });
        if (!next) { if (await windows.count()) { await leave(); continue; } break; }
        done.push(next.name);
        if (SKIP.test(next.name)) continue;
        at = `${view} › ${next.name}`;
        const el = page.locator('[data-robot]').first();
        if (next.tag === 'SELECT') { const other = await el.evaluate(s => [...s.options].find(o => !o.disabled && o.value !== s.value)?.value); if (other !== undefined) await el.selectOption(other, { timeout: 1500 }).catch(() => {}); }
        else await el.click({ timeout: 1500 }).catch(() => { /* covered or gone after the button before: not this test's business */ });
        // the head of a section folds it: open it again, or the robot would never press what is inside
        if (await page.locator('.fold-head [data-robot][aria-expanded="false"]').count()) await el.click({ timeout: 1500 });
        if (await page.getByText('Something went wrong').count()) broken.push(`${at}: the view crashed`);
        if (!(await windows.count()) && !/\bon\b/.test(await tab.getAttribute('class') || '')) await tab.click({ timeout: 1500 }).catch(() => {});
      }
      pressed.push(`${view} ${done.length}`);
      await leave();
    }
    broken.push(...await app.evaluate(() => /** @type {any} */ (globalThis).robotErrors));
    test.info().annotations.push({ type: 'pressed', description: pressed.join(', ') });
    expect(broken).toEqual([]);
  } finally { await app.close(); }
});

test('“New note” and “Your own instruction…” ask in a window of their own, and Esc closes it', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1500, height: 950 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    await page.getByText(/^Reference \(/).click();
    await page.getByRole('button', { name: '+ New note' }).click();
    const box = page.getByRole('dialog', { name: 'New note' });
    await expect(box.getByLabel('Name of the new note')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(box).toHaveCount(0);
    await page.getByRole('button', { name: '+ New note' }).click();
    await page.keyboard.type('Harbour law');
    await page.keyboard.press('Enter');
    await expect(page.locator('.file.ref', { hasText: 'Harbour law' })).toBeVisible();

    await page.locator('.file', { hasText: 'Arrival' }).first().click();
    await page.locator('.ProseMirror p').first().click({ clickCount: 3 });
    await page.getByRole('button', { name: 'Rewrite selection ▾' }).hover();
    await page.getByRole('button', { name: 'Your own instruction…' }).click();
    await page.getByLabel('How should the selected passage change?').fill('Make it colder');
    await page.getByRole('button', { name: 'Rewrite', exact: true }).click();
    await expect(page.locator('.modal h2', { hasText: 'Rewrite' }).or(page.locator('.toast.error'))).toBeVisible();   // no AI here: it starts, or says why not
  } finally { await app.close(); }
});
