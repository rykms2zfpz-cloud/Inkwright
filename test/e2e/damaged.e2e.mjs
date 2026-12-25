// A round with damaged files: a novel with every data file there is, each broken in the same way, and every page opened. A page may
// say that something is missing; it may not stay white, and nobody should read "Cannot read properties of undefined".
import { test, expect } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

const OLD = JSON.parse(fs.readFileSync('test/fixtures/old-novels/v1.7.0.json', 'utf8')).files;
/** What a novel of today has beside those: small, but with the names of the parts. @type {Record<string, any>} */
const MORE = {
  'factions.json': { schemaVersion: 1, factions: [{ id: 'guild', name: 'Salt Guild' }] }, 'path.json': { schemaVersion: 1, stops: [{ chapter: 1 }] }, 'revision.json': { version: 1, pass: 'threads', done: { threads: {} }, own: [] },
  'story-order.json': { schemaVersion: 1, events: {} }, 'whereabouts.json': { version: 1, chapters: {} }, 'world-pages.json': { pages: {} }, 'character-talk.json': { talks: {} }, 'rehearsal.json': { version: 1, turns: [] },
  'outline-chat.json': { version: 1, turns: [] }, 'agent-review.json': { changes: [] }, 'chapter-revisions.json': { version: 1, chapters: {} }, 'merges.json': {}, 'clips.json': { clips: [] }, 'overnight.json': { status: 'done', chapters: 1 }, 'spoken-names.json': { names: {} }, 'vault.json': { files: {} }, 'voice.json': { profile: {} },
  'plan-proposals.json': { proposals: [] }, 'reconcile.json': { items: [] }, 'context-log.json': [{ at: 1 }], 'novel.json': { id: 'x' }, 'powers/system.json': { schemaVersion: 1, ranks: [] }, 'powers/skills.json': { schemaVersion: 1, skills: [] },
  'world/home.json': { schemaVersion: 1, id: 'home', name: 'Home', scale: 'universe' }, 'world/coast.json': { schemaVersion: 1, id: 'coast', name: 'Coast', scale: 'region', parent: 'home' }, '../notes-desk.json': { proposals: [], cards: [] }, '../muse.json': { cards: [] },
};
const RAW = /Cannot read|undefined|is not a function|is not iterable|Unexpected (token|end)|\[object |TypeError|not valid JSON/;
/** @type {Record<string, (text: string) => string>} */
const BREAK = {
  'cut in half': t => t.slice(0, Math.floor(t.length / 2)),
  'an empty list': () => '[]',
  'an empty object': () => '{}',
  'every value gone': t => { const v = JSON.parse(t); return JSON.stringify(Array.isArray(v) ? v.map(() => null) : Object.fromEntries(Object.keys(v).map(k => [k, null]))); },
  'every value a word': t => { const v = JSON.parse(t); return JSON.stringify(Array.isArray(v) ? v.map(() => 'x') : Object.fromEntries(Object.keys(v).map(k => [k, 'x']))); },
};

for (const [how, broken] of Object.entries(BREAK)) test(`every page opens when every data file is ${how}`, async () => {
  const novel = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-e2e-damaged-')), 'Broken');
  const put = (/** @type {string} */ rel, /** @type {Buffer | string} */ data) => { const p = path.join(novel, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); };
  for (const [rel, b64] of Object.entries(OLD)) { const data = Buffer.from(String(b64), 'base64'); put(rel, /^\.margin\/.*\.json$/.test(rel) ? broken(data.toString('utf8')) : data); }
  for (const [rel, value] of Object.entries(MORE)) put(path.join('.margin/inkwright', rel), broken(JSON.stringify(value)));
  const chapter = fs.readdirSync(path.join(novel, 'Chapters')).filter(f => f.endsWith('.md')).sort()[0], text = fs.readFileSync(path.join(novel, 'Chapters', chapter), 'utf8');
  const { app, page } = await launch({ novel, width: 1500, height: 1000, settings: { ollamaHost: 'http://127.0.0.1:9', comfyHost: 'http://127.0.0.1:9' } });
  /** @type {string[]} */ const found = []; let at = 'start';
  page.on('pageerror', e => found.push(`${at}: ${String(e.stack || e).slice(0, 700)}`));
  page.setDefaultTimeout(6000);
  try {
    for (const b of await page.locator('.nav button:not(.pin)').all()) {
      const name = await b.getAttribute('title');
      if (!name || /close novel|dark mode|light mode|help$/i.test(name)) continue;
      at = name.split(/[:.(]/)[0].slice(0, 40);
      await b.click();
      await expect(page.locator('.view-loading')).toHaveCount(0);
      await page.waitForTimeout(250);
      const seen = await page.evaluate(() => document.querySelector('.main')?.textContent || '');
      const shown = await page.evaluate(() => [...document.querySelectorAll('.toast, .error, [role="alert"]')].map(e => e.textContent || ''));
      for (const s of [...shown, ...(RAW.test(seen) ? [seen.slice(Math.max(0, seen.search(RAW) - 80), seen.search(RAW) + 120)] : [])]) if (RAW.test(s)) found.push(`${at}: “${s.slice(0, 200)}”`);
      if (seen.trim().length < 20 || /^Loading…?$/.test(seen.trim())) found.push(`${at}: stays empty`);
      for (const c of await page.locator('.toast button[aria-label="Close"]').all()) await c.click().catch(() => {});
    }
    expect(fs.readFileSync(path.join(novel, 'Chapters', chapter), 'utf8')).toBe(text);
  } catch (e) { found.push(`${at}: ${String(e).slice(0, 160)} ON SCREEN ${(await page.evaluate(() => document.body.innerText).catch(() => '')).slice(0, 300)}`); }
  finally { await app.close(); }
  expect([...new Set(found)], [...new Set(found)].join('\n')).toEqual([]);
});

test('an error in one page stays in that page: it says so, the menu goes on, and the next visit is a new try', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1500, height: 1000 });
  try {
    // one call answers nonsense, as a bug would
    await app.evaluate(() => { const { api } = /** @type {any} */ (globalThis).inkwrightTest; const real = api['style.checks']; api['style.checks'] = () => { api['style.checks'] = real; return [null]; }; });
    const menu = page.locator('.nav');
    await menu.getByRole('button', { name: /^Style/ }).click();
    const net = page.getByRole('alert').filter({ hasText: 'This page can’t be shown' });
    await expect(net).toBeVisible();
    await menu.getByRole('button', { name: 'Write', exact: true }).click();
    await expect(net).toHaveCount(0); await expect(page.locator('.ProseMirror')).toBeVisible();
    await menu.getByRole('button', { name: /^Style/ }).click();
    await expect(net).toHaveCount(0); await expect(page.locator('.main')).toContainText('active');
    expect((await page.evaluate(() => window.inkwright.invoke('crash.list'))).value).toHaveLength(1);
  } finally { await app.close(); }
});
