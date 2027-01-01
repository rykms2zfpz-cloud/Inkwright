// M11 performance budgets (HANDOFF Part 8.3 and Part 11, item 16) on the generated 1M-word novel (scripts/bigNovel.mjs):
// cold start < 1.5 s, chapter switch < 150 ms, typing p95 < 16 ms on a 15 000-word chapter, memory < 400 MB.
// Slow by design, so it only runs with INKWRIGHT_PERF=1 (`npm run perf`, and the nightly CI run).
import { test, expect } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { launch } from './app.mjs';
import { bigNovel, lifeOf } from '../../scripts/bigNovel.mjs';

// The budgets are for a real desktop PC (the author's: typing p95 6.9 ms). GitHub's shared windows-latest runner is about
// twice as slow and measured 15.7 and 16.3 ms on the same code, so the nightly flipped between pass and fail at random.
// There typing gets 1.5× room (24 ms): it still catches a real slowdown (a doubling would be ~32 ms), without noise.
const CI_TYPING_ROOM = 1.5;
const BUDGET = { startMs: 1500, switchMs: 150, typeP95Ms: 16 * (process.env.GITHUB_ACTIONS ? CI_TYPING_ROOM : 1), memoryMb: 400 };
const p95 = a => [...a].sort((x, y) => x - y)[Math.ceil(a.length * 0.95) - 1];
const median = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

test.skip(!process.env.INKWRIGHT_PERF, 'performance budgets run with INKWRIGHT_PERF=1 (npm run perf)');

test('1M-word novel: start, chapter switch, typing and memory stay within budget', async () => {
  test.setTimeout(240000);
  const novel = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-perf-novel-'));
  expect(bigNovel(novel)).toBeGreaterThanOrEqual(1_000_000);
  const results = {};

  // Cold start: from the process start until the window shows the app (first a warm-up run, so the disk cache is the
  // same as when the author starts it a second time; the very first start after a reboot is not measured).
  for (const run of ['warm-up', 'measured']) {
    // a normal desktop window: CI's small virtual screen would otherwise give the narrow layout (chapter list hidden)
    const { app, page } = await launch({ novel, width: 1440, height: 900 });
    if (run === 'measured') {
      // the app's 'inkwright-ready' mark (first frame of the real app) minus the moment the main process started
      const mainStart = await app.evaluate(() => Date.now() - process.uptime() * 1000);
      const ready = await page.evaluate(() => performance.timeOrigin + performance.getEntriesByName('inkwright-ready')[0].startTime);
      results.startMs = Math.round(ready - mainStart);
    }
    if (run === 'warm-up') { await app.close(); continue; }

    await page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    await page.waitForSelector('.files .file');

    // Chapter switch: click → the new chapter's heading is in the editor and painted.
    const switches = [];
    for (const n of [5, 120, 2, 199, 60, 3, 150, 10]) {
      await page.locator('.files .file', { hasText: `Chapter ${n}` }).first().scrollIntoViewIfNeeded();
      switches.push(await page.evaluate(n => new Promise(resolve => {
        const row = [...document.querySelectorAll('.files .file')].find(r => r.querySelector('.t')?.textContent === `Chapter ${n}`);
        const t0 = performance.now();
        const done = () => requestAnimationFrame(() => resolve(performance.now() - t0));
        const ok = () => document.querySelector('.prose h1')?.textContent === `Chapter ${n}`;
        const mo = new MutationObserver(() => { if (ok()) { mo.disconnect(); done(); } });
        mo.observe(document.body, { subtree: true, childList: true, characterData: true });
        row.click();
        if (ok()) { mo.disconnect(); done(); }
      }), n));
      await page.waitForTimeout(150);
    }
    results.switchMs = Math.round(median(switches));
    results.switchMaxMs = Math.round(Math.max(...switches));

    // Typing on the 15 000-word chapter: per key, the main-thread work from the key event until the editor, the
    // React updates it scheduled and the paint-ready frame callbacks are done (a message posted at the end of the
    // input event runs after them).
    await page.locator('.files .file', { hasText: 'Chapter 1' }).first().click();
    await page.waitForFunction(() => document.querySelector('.prose h1')?.textContent === 'Chapter 1');
    await page.evaluate(() => {
      const w = /** @type {any} */ (window);
      w.__keys = [];
      document.addEventListener('keydown', e => { w.__t0 = e.timeStamp; }, true);
      window.addEventListener('input', () => {
        const t0 = w.__t0;
        const ch = new MessageChannel();
        ch.port1.onmessage = () => w.__keys.push(performance.now() - t0);
        ch.port2.postMessage(0);
      });
    });
    // the middle of the chapter, so the document before and after the cursor is long
    await page.evaluate(() => {
      const ps = document.querySelectorAll('.prose p');
      const p = ps[Math.floor(ps.length / 2)];
      p.scrollIntoView({ block: 'center' });
      const r = document.createRange(); r.selectNodeContents(p); r.collapse(false);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      /** @type {HTMLElement} */ (document.querySelector('.prose')).focus();
    });
    // how long the main process stands still meanwhile: keys reach the window through it (ADR 175)
    await app.evaluate(() => { const t = /** @type {any} */ (globalThis); t.stops = process.getBuiltinModule('perf_hooks').monitorEventLoopDelay({ resolution: 5 }); t.stops.enable(); });
    await page.keyboard.type(' The tide turned and the boats came home one by one while the gulls cried.', { delay: 30 });
    const keys = await page.evaluate(() => /** @type {any} */ (window).__keys);
    expect(keys.length).toBeGreaterThan(50);
    results.typeP95Ms = Math.round(p95(keys) * 10) / 10;

    // Memory: the private memory of all Inkwright processes together (what Task Manager shows), with the novel and the
    // long chapter open. The working set is recorded too, but adding it up counts the shared Chromium libraries once
    // per process. privateBytes exists on Windows only; elsewhere the working set stands in.
    await page.waitForTimeout(1500);   // let the save debounce, the style checks and garbage collection settle
    results.mainStopMs = await app.evaluate(() => { const t = /** @type {any} */ (globalThis); t.stops.disable(); return Math.round(t.stops.max / 1e6); });
    const mem = await app.evaluate(({ app }) => app.getAppMetrics().reduce((n, m) => ({
      priv: n.priv + (m.memory.privateBytes || m.memory.workingSetSize), ws: n.ws + m.memory.workingSetSize }), { priv: 0, ws: 0 }));
    results.memoryMb = Math.round(mem.priv / 1024);
    results.workingSetMb = Math.round(mem.ws / 1024);
    results.heapMb = await page.evaluate(() => Math.round(/** @type {any} */ (performance).memory.usedJSHeapSize / 1048576));
    await app.close();
  }

  console.log('perf', JSON.stringify(results));
  if (process.env.INKWRIGHT_PERF_OUT) fs.writeFileSync(process.env.INKWRIGHT_PERF_OUT, JSON.stringify({ ...results, budget: BUDGET, at: new Date().toISOString() }, null, 2));
  fs.rmSync(novel, { recursive: true, force: true });
  expect.soft(results.startMs, 'cold start (ms)').toBeLessThan(BUDGET.startMs);
  expect.soft(results.switchMs, 'chapter switch, median (ms)').toBeLessThan(BUDGET.switchMs);
  expect.soft(results.typeP95Ms, 'typing p95 (ms)').toBeLessThan(BUDGET.typeP95Ms);
  expect.soft(results.memoryMb, 'memory (MB)').toBeLessThan(BUDGET.memoryMb);
});

// Every page with the novel of an author who has written for years: 500 chapters, 1M words, 60 people, 1,000 events (plan for the night
// of 24 December, 1.3). A page is there when nothing in it has changed for 800 ms; that wait is not counted. It was 900 ms, as long as
// Write waits before it looks at the style: quicker checks (ADR 175) then counted as a slow page, by chance.
const PAGE_MS = 1000;   // the limit no page may cross on the author's PC; the aim is 300
const PAGE_PARTS = 9000;   // elements drawn at once; long lists show their first entries, big boards what is on the screen
test('every page of a novel with 500 chapters', async () => {
  test.setTimeout(240000);
  const novel = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-perf-pages-'));
  bigNovel(novel, { chapters: 500 }); lifeOf(novel);
  const { app, page } = await launch({ novel, width: 1440, height: 900 }), rows = [];
  const names = ['Plan', 'Story outline', 'Cast', 'Power system', 'Universe', 'Roadmap', 'Story graph', 'Write', 'Style & voice', 'Notes desk', 'Revise', 'Images', 'Book', 'Publish'];
  const open = (/** @type {string} */ name) => page.evaluate(n => new Promise(resolve => {
    const button = /** @type {HTMLElement} */ ([...document.querySelectorAll('.nav button')].find(b => (b.textContent || '').replace(/^[^\p{L}]+/u, '').trim().startsWith(n)));
    const t0 = performance.now(); let last = t0, longest = 0;
    const tasks = new PerformanceObserver(l => { for (const e of l.getEntries()) longest = Math.max(longest, e.duration); }); tasks.observe({ entryTypes: ['longtask'] });
    const mo = new MutationObserver(() => { last = performance.now(); }); mo.observe(document.body, { subtree: true, childList: true, characterData: true });
    button.click();
    const tick = () => { if (performance.now() - last > 800 || performance.now() - t0 > 9000) { mo.disconnect(); tasks.disconnect(); resolve({ ms: Math.round(last - t0), block: Math.round(longest) }); } else setTimeout(tick, 25); };
    setTimeout(tick, 25);
  }), name);
  for (const name of names) {
    const first = await open(name), mb = await app.evaluate(({ app }) => Math.round(app.getAppMetrics().reduce((n, m) => n + (m.memory.privateBytes || m.memory.workingSetSize), 0) / 1024));
    const parts = await page.evaluate(() => document.querySelectorAll('*').length);
    await open(name === 'Notes desk' ? 'Publish' : 'Notes desk');
    rows.push({ page: name, ...first, again: (await open(name)).ms, mb, parts });
  }
  await app.close(); fs.rmSync(novel, { recursive: true, force: true });
  console.log('pages\n' + rows.sort((a, b) => b.ms - a.ms).map(r => `${String(r.ms).padStart(5)} ms  again ${String(r.again).padStart(5)} ms  longest stop ${String(r.block).padStart(4)} ms  ${r.mb} MB  ${String(r.parts).padStart(5)} parts  ${r.page}`).join('\n'));
  for (const r of rows) { expect.soft(r.ms, `${r.page} (ms)`).toBeLessThan(PAGE_MS * (process.env.GITHUB_ACTIONS ? 2 : 1)); expect.soft(r.parts, `${r.page} (elements)`).toBeLessThan(PAGE_PARTS); }
});
