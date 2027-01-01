// Starts the built Inkwright with a fresh profile and (optionally) a small temp novel.
import { _electron as electron } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';

/** A throwaway novel folder: three short chapters. */
export function tempNovel() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-e2e-novel-'));
  const words = n => Array.from({ length: n }, (_, i) => ['The', 'lantern', 'swung', 'over', 'the', 'quiet', 'harbour', 'while', 'Mara', 'counted', 'boats.'][i % 11]).join(' ');
  fs.mkdirSync(path.join(dir, 'Chapters'), { recursive: true });
  for (const [i, t] of ['Arrival', 'The Ledger', 'Low Tide'].entries())
    fs.writeFileSync(path.join(dir, 'Chapters', `${String(i + 1).padStart(2, '0')} ${t}.md`), `# ${t}\n\n${words(220)}\n\n${words(180)}\n`);
  return dir;
}

/** A new novel: no chapters yet, so the Planner offers the setup. */
export function emptyNovel() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-e2e-new-'));
  fs.mkdirSync(path.join(dir, 'Chapters'), { recursive: true });
  return dir;
}

// What the first-start check "finds" in tests: a PC with a 12 GB card and nothing installed (ADR 030)
export const FRESH_PC = {
  platform: 'win32', winget: true, hw: { gpus: [{ vramMB: 12288 }] }, advice: { writer: { model: 'mistral-nemo:12b-instruct-2407-q5_K_M', label: 'Mistral Nemo 12B', size: '8.7 GB' } },
  ollama: { running: false, installed: false, models: [] }, claude: { installed: false, loggedIn: false }, comfy: { installed: false, imageModels: [] },
};

/**
 * @param {{ width?: number, height?: number, settings?: object, novel?: string, scale?: number, userData?: string, setupFacts?: object, env?: Record<string, string> }} [o]
 */
export async function launch(o = {}) {
  // `userData`: start again with the profile of an earlier launch (a restart), keeping its settings as the app left them
  const userData = o.userData || fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-e2e-profile-'));
  const settings = { onboarded: true, autoUpdate: false, tourHint: false, startPage: 'write' /* most tests begin on the chapter; the default is Today, see today.e2e.mjs */, novelsFolder: path.join(userData, 'Novels'), recent: o.novel ? [o.novel] : [], ...(o.settings || {}) };
  if (!o.userData) fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify(settings));
  const app = await electron.launch({ args: ['.', ...(o.scale ? [`--force-device-scale-factor=${o.scale}`] : [])], env: { ...process.env, INKWRIGHT_USER_DATA: userData, INKWRIGHT_DEV: '', INKWRIGHT_E2E: '1', INKWRIGHT_SETUP_FACTS: JSON.stringify(o.setupFacts || FRESH_PC), ...(o.env || {}) } });
  const page = await app.firstWindow();
  await page.waitForSelector('.app');
  // The top-left corner of the monitor the app opened on (the second monitor on the author's PC, see windowState.testDisplay).
  if (o.width) await app.evaluate(({ BrowserWindow, screen }, s) => { const w = BrowserWindow.getAllWindows()[0]; const a = screen.getDisplayMatching(w.getBounds()).workArea; w.unmaximize(); w.setContentSize(s.width, s.height); w.setPosition(a.x, a.y); }, { width: o.width, height: o.height || 900 });
  if (o.novel) {
    await page.locator('.tile').first().click();
    await page.waitForSelector('.titlebar .tb-novel');
  }
  return { app, page, userData };
}

/**
 * Starts a fake job in the main process that moves through stages until `finish` is called.
 * @param {import('@playwright/test').ElectronApplication} app
 */
export async function fakeJob(app) {
  await app.evaluate(() => {
    const t = /** @type {any} */ (globalThis).inkwrightTest;
    t.jobs.start('write', job => new Promise((resolve, reject) => {
      job.setStage('Writing scene 1');
      job.progress = 0.25; job.token('The lantern swung ');
      t.finish = (/** @type {string} */ how) => {
        if (how === 'error') reject(new Error('The local model stopped answering.'));
        else { job.result = { title: 'Low Tide', words: 3210, file: 'Chapters/03 Low Tide.md', ending: 'cliffhanger' }; resolve(); }
      };
    }));
  });
  return { finish: (/** @type {string} */ how = 'done') => app.evaluate((_e, h) => /** @type {any} */ (globalThis).inkwrightTest.finish(h), how) };
}

/**
 * Drags one thing onto another. Windows starts no drag in a hidden window, so Chromium hands over what the page put into
 * the drag, and the same data is then held over the target and dropped there.
 * @param {import('@playwright/test').Page} page @param {import('@playwright/test').Locator} what @param {import('@playwright/test').Locator} onto
 */
export async function dragTo(page, what, onto) {
  const cdp = await page.context().newCDPSession(page);
  try {
    const taken = new Promise(r => cdp.once('Input.dragIntercepted', e => r(e.data)));
    await cdp.send('Input.setInterceptDrags', { enabled: true });
    await onto.scrollIntoViewIfNeeded(); await what.scrollIntoViewIfNeeded();
    const at = async l => { const b = await l.boundingBox(); return { x: b.x + Math.min(b.width / 2, 20), y: b.y + b.height / 2 }; };
    const a = await at(what), b = await at(onto);
    const mouse = (type, p, by = 0) => cdp.send('Input.dispatchMouseEvent', { type, x: p.x + by, y: p.y + by, button: 'left', buttons: 1, clickCount: 1 });
    await mouse('mousePressed', a);
    for (let i = 1; i < 8; i++) mouse('mouseMoved', a, i * 3).catch(() => {});   // these don't answer once the drag has begun
    const data = await Promise.race([taken, new Promise((_r, no) => setTimeout(() => no(new Error('The page started no drag.')), 5000))]);
    for (const type of ['dragEnter', 'dragOver', 'drop']) await cdp.send('Input.dispatchDragEvent', { type, ...b, data });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...b, button: 'left', buttons: 0, clickCount: 1 }).catch(() => {});
    await cdp.send('Input.setInterceptDrags', { enabled: false });
  } finally { await cdp.detach().catch(() => {}); }
}

/**
 * Starts the app with a window of `width`×`height` CSS pixels. On a smaller screen (CI runners) the page is zoomed out
 * so the app still sees that many CSS pixels: layout, font sizes and line lengths are measured in CSS pixels.
 * @param {{ novel: string, width: number, height: number, settings?: any }} o
 */
export async function launchAt(o) {
  const r = await launch(o);
  const fits = await r.page.evaluate(({ width }) => window.innerWidth >= width - 2, o);
  if (!fits) {
    await r.app.evaluate(({ BrowserWindow, screen }, s) => {
      const w = BrowserWindow.getAllWindows()[0];
      const work = screen.getDisplayMatching(w.getBounds()).workArea;   // the monitor the test window is on
      const z = Math.min(1, (work.width - 40) / s.width, (work.height - 80) / s.height);
      w.setContentSize(Math.floor(s.width * z), Math.floor(s.height * z));
      w.setPosition(work.x, work.y);
      w.webContents.setZoomFactor(z);
    }, o);
    await r.page.waitForFunction(({ width }) => window.innerWidth >= width - 4, o);
  }
  return r;
}
