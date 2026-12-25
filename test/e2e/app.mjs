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

// What the first-start check "finds" in tests: a PC with a 12 GB card and nothing installed (ADR 030)
export const FRESH_PC = {
  platform: 'win32', winget: true, hw: { gpus: [{ vramMB: 12288 }] }, advice: { writer: { model: 'mistral-nemo:12b-instruct-2407-q5_K_M', label: 'Mistral Nemo 12B', size: '8.7 GB' } },
  ollama: { running: false, installed: false, models: [] }, claude: { installed: false, loggedIn: false }, comfy: { installed: false, imageModels: [] },
};

/**
 * @param {{ width?: number, height?: number, settings?: object, novel?: string, scale?: number, userData?: string, setupFacts?: object }} [o]
 */
export async function launch(o = {}) {
  // `userData`: start again with the profile of an earlier launch (a restart), keeping its settings as the app left them
  const userData = o.userData || fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-e2e-profile-'));
  const settings = { onboarded: true, autoUpdate: false, tourHint: false, startPage: 'write' /* most tests begin on the chapter; the default is Today, see today.e2e.mjs */, novelsFolder: path.join(userData, 'Novels'), recent: o.novel ? [o.novel] : [], ...(o.settings || {}) };
  if (!o.userData) fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify(settings));
  const app = await electron.launch({ args: ['.', ...(o.scale ? [`--force-device-scale-factor=${o.scale}`] : [])], env: { ...process.env, INKWRIGHT_USER_DATA: userData, INKWRIGHT_DEV: '', INKWRIGHT_E2E: '1', INKWRIGHT_SETUP_FACTS: JSON.stringify(o.setupFacts || FRESH_PC) } });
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
