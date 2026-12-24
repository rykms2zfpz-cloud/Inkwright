// M11 "done when" (HANDOFF Part 7.2, Part 11.5): axe finds no serious or critical issue in any main view, in light, sepia
// and dark mode (WCAG 2.0/2.1/2.2 A and AA rules).
import { test, expect } from '@playwright/test';
import fs from 'fs';
import { createRequire } from 'module';

// axe-core itself, injected into the page (the Playwright wrapper opens extra pages, which Electron doesn't allow)
const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
import { launch, tempNovel } from './app.mjs';

const VIEWS = ['Reference books', 'Plan', 'Cast', 'Write', 'Roadmap', 'Story graph', 'Style & voice', 'Notes desk', 'Revise', 'Images', 'Publish', 'Book'];
const PUBLISH_TABS = ['Patreon & buffer', 'Kindle exclusivity', 'AI disclosure & rules'];

async function audit(page, where) {
  await page.waitForTimeout(400);   // let the view load its data
  // Mica (Windows 11) shows through a transparent title bar and sidebar; axe can't see it and assumes white. Without
  // the class the app uses its plain theme colours, which is what Mica looks like on screen.
  await page.evaluate(() => document.documentElement.classList.remove('mica'));
  if (!await page.evaluate(() => !!window.axe)) await page.evaluate(AXE);
  const r = await page.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } }));
  if (process.env.A11Y_DUMP) {   // every failing colour pair once, to fix the theme colours rather than single elements
    for (const v of r.violations.filter(x => x.id === 'color-contrast')) for (const n of v.nodes) {
      const d = n.any[0]?.data || {};
      fs.appendFileSync(process.env.A11Y_DUMP, JSON.stringify({ where, fg: d.fgColor, bg: d.bgColor, ratio: d.contrastRatio, need: d.expectedContrastRatio, el: n.target.join(' '), html: n.html.slice(0, 120) }) + '\n');
    }
  }
  return r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
    .map(v => `${where}: [${v.impact}] ${v.id}: ${v.help} (${v.nodes.length}×) e.g. ${v.nodes[0]?.target?.join(' ')} ${v.nodes[0]?.failureSummary?.split('\n')[1]?.trim() || ''}`);
}

for (const theme of ['light', 'dark', 'sepia']) {
  test(`axe: no serious or critical issues in any main view (${theme})`, async () => {
    test.setTimeout(120000);
    const { app, page } = await launch({ novel: tempNovel(), width: 1500, height: 1000, settings: { theme } });
    const found = [];
    try {
      for (const v of VIEWS) {
        const b = page.locator('.nav').getByRole('button', { name: v, exact: true });
        if (!await b.count()) { found.push(`${v}: view button missing`); continue; }
        await b.click();
        found.push(...await audit(page, v));
        if (v === 'Publish') for (const t of PUBLISH_TABS) { await page.getByRole('button', { name: t }).click(); found.push(...await audit(page, `Publish › ${t}`)); }
      }
      await page.locator('.nav').getByRole('button', { name: 'Settings', exact: true }).click();
      found.push(...await audit(page, 'Settings'));
      await page.getByRole('searchbox', { name: 'Search the settings' }).fill('graphics card');
      found.push(...await audit(page, 'Settings › a search'));
      // the longest form: folded and open sections, with the list at the side
      await page.locator('.nav').getByRole('button', { name: 'Cast', exact: true }).click();
      await page.getByRole('button', { name: 'New character' }).click();
      await page.getByLabel('Name of the new character').fill('Kael');
      await page.getByLabel('Name of the new character').press('Enter');
      await page.locator('.cast').getByRole('tab', { name: 'Psychology' }).click();
      await page.getByLabel('Start from a story type').selectOption('protagonist.regressor');
      await page.locator('.cast-psych .fold-head').getByRole('button', { name: 'Dimensions' }).click();
      found.push(...await audit(page, 'Cast › Psychology'));
      page.once('dialog', d => d.accept());   // leave the character unsaved
      await page.locator('.nav').getByRole('button', { name: 'Help', exact: true }).click();
      found.push(...await audit(page, 'Help'));
      await page.locator('.nav').getByRole('button', { name: 'Library', exact: true }).click();
      found.push(...await audit(page, 'Library'));
    } finally { await app.close(); }
    expect(found, found.join('\n')).toEqual([]);
  });
}
