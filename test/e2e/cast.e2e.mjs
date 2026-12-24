// The Cast view (Builders M13 item 4): characters as sheets with tabs; the stats follow the ancestry and the ledger.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'node:module';
import { launch, tempNovel } from './app.mjs';

test('cast: the page opens at a sheet, and later at the one looked at last', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1500, height: 950 });
  try {
    for (const [id, name] of [['ann', 'Ann'], ['bo', 'Bo']]) await page.evaluate(s => window.inkwright.invoke('cast.save', [s]), { schemaVersion: 1, id, name, aliases: [], sex: 'other', role: '', ancestry: [{ race: 'human', share: 1 }], look: {}, traits: [], handicaps: [], relations: [], notes: '' });
    const go = (/** @type {string} */ n) => page.locator('.nav').getByRole('button', { name: n, exact: true }).click(), sheet = page.locator('.cast-sheet .cast-head h3');
    await go('Cast');
    await expect(sheet).toHaveText('Ann');
    await page.locator('.cast-list').getByRole('button', { name: 'Bo' }).click();
    await expect(sheet).toHaveText('Bo');
    await go('Plan'); await go('Cast');
    await expect(sheet).toHaveText('Bo');
  } finally { await app.close(); }
});
import { fakeOllama } from '../fakes/ollama.mjs';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

test('cast: create a character, change the ancestry, see the stats update with their breakdown; the ledger sets them per chapter', async () => {
  const dir = tempNovel();   // three chapters written
  fs.mkdirSync(path.join(dir, '.margin'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.margin', 'ledger.json'), JSON.stringify({ current: { Mara: { Strength: 15 } }, items: [], perChapter: [{ chapter: 'Ch 3', changes: 'Mara Strength +5', note: '' }] }));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Cast', exact: true }).click();
    const view = page.locator('.cast');
    await expect(view).toContainText('No characters yet');
    await expect(view.locator('.empty-page').getByRole('button', { name: 'New character' })).toBeVisible();
    await view.getByRole('button', { name: 'New character' }).click();
    await view.getByLabel('Name of the new character').fill('Mara Vell');
    await view.getByLabel('Name of the new character').press('Enter');
    await expect(view.getByRole('tab', { name: 'Identity' })).toHaveAttribute('aria-selected', 'true');
    await view.getByLabel('Aliases').fill('Mara');
    await view.getByLabel('Age').fill('34');

    await view.getByRole('tab', { name: 'Stats' }).click();
    const str = view.locator('[data-stat="STR"]');
    await expect(view.locator('[data-stat="AGI"]')).toContainText('10');
    await expect(str).toContainText('15', { timeout: 5000 });   // now: the ledger (by the alias Mara)
    await view.getByRole('tab', { name: 'Ancestry' }).click();
    await view.getByLabel('Race 1', { exact: true }).selectOption('dragonkin');
    await view.getByRole('tab', { name: 'Stats' }).click();
    await expect(view.locator('[data-stat="VIT"]')).toContainText('13');
    await expect(view.locator('[data-stat="VIT"]')).toHaveAttribute('title', /Dragonkin \+3/);
    // the story's numbers: chapter 2 is before the +5, chapter 3 after it
    await view.getByLabel('Stats at chapter').fill('2');
    await expect(str).toContainText('10');
    await view.getByLabel('Stats at chapter').fill('3');
    await expect(str).toContainText('15');
    await expect(str).toHaveAttribute('title', /Set by the story \(ledger\)/);

    await view.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(view.locator('.cast-list')).toContainText('Mara Vell');
    await expect.poll(() => fs.existsSync(path.join(dir, '.margin', 'inkwright', 'cast', 'mara-vell.json'))).toBe(true);
    const sheet = JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'inkwright', 'cast', 'mara-vell.json'), 'utf8'));
    expect(sheet.ancestry[0].race).toBe('dragonkin');
    expect(sheet.age).toBe(34);
    const codex = JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'inkwright', 'codex.json'), 'utf8'));
    expect(codex.find(e => e.name === 'Mara Vell')?.age).toBe(34);

    // under 18: the picture rule is shown
    await view.getByRole('tab', { name: 'Identity' }).click();
    await view.getByLabel('Age').fill('16');
    await expect(view).toContainText('Under 18');
  } finally { await app.close(); }
});

test('cast: fill a sheet from a description, leave one change out, save (ADR 072)', async () => {
  const answer = { age: 38, sex: 'female', races: [{ race: 'human', share: 0.5 }, { race: 'high-elf', share: 0.5 }], heightCm: 183, hair: 'copper', overlays: ['vampire', 'moon-touched'] };
  const ollama = await fakeOllama({ plan: () => answer });
  const novel = tempNovel();
  const { app, page } = await launch({ novel, width: 1500, height: 950, settings: { backend: 'ollama', ollamaHost: ollama.host, ollamaModel: 'fake-writer:12b' } });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Cast', exact: true }).click();
    const view = page.locator('.cast');
    await view.getByRole('button', { name: 'New character' }).click();
    await view.getByLabel('Name of the new character').fill('Orla Finch');
    await view.getByLabel('Name of the new character').press('Enter');
    await view.getByRole('button', { name: 'Fill from a description…' }).click();
    const box = view.getByRole('region', { name: 'Fill from a description' });
    await box.getByRole('textbox').fill('A half-elf of 38, tall, with copper hair.');
    await box.getByLabel('Who reads the description').selectOption('fake-writer:12b');
    await box.getByRole('button', { name: 'Fill the sheet' }).click();
    const list = box.getByRole('group', { name: 'Proposed changes' });
    await expect(list).toContainText('Human 50%, High elf 50%', { timeout: 20000 });
    await expect(list).toContainText('Left out, because Inkwright doesn\'t know it: overlay “moon-touched”.');
    expect(JSON.stringify(ollama.calls.chat[0].messages)).toContain('A half-elf of 38');
    await page.evaluate(() => document.documentElement.classList.remove('mica'));
    await page.evaluate(AXE);
    expect(await page.evaluate(() => window.axe.run('.cast-describe', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } }).then(r => r.violations.map(v => `${v.id}: ${v.nodes[0]?.failureSummary}`)))).toEqual([]);
    await list.getByRole('checkbox', { name: /^Overlay/ }).uncheck();
    await page.screenshot({ path: 'test-results/cast-describe.png' });
    await list.getByRole('button', { name: 'Take these (5)' }).click();
    await expect(view.getByLabel('Age')).toHaveValue('38');
    const file = path.join(novel, '.margin', 'inkwright', 'cast', 'orla-finch.json');
    expect(fs.existsSync(file)).toBe(false);   // only Save writes
    await view.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => fs.existsSync(file)).toBe(true);
    const s = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect([s.age, s.sex, s.body.heightCm, s.look.hair, s.overlays, s.ancestry.map(a => a.race)]).toEqual([38, 'female', 183, 'copper', [], ['human', 'high-elf']]);
  } finally { await app.close(); await ollama.close(); }
});

test('cast: import known characters as drafts; only a saved one reaches the codex (ADR 073)', async () => {
  const novel = tempNovel();
  fs.mkdirSync(path.join(novel, '.margin'), { recursive: true });
  fs.writeFileSync(path.join(novel, 'Story Bible.md'), '# Bible\n\n## Characters\n- **Orla Finch** (38): a half-elf who keeps the bells.\n- **Bram Teal** (41): a diver.\n');
  const { app, page } = await launch({ novel, width: 1500, height: 950 });
  const read = f => JSON.parse(fs.readFileSync(path.join(novel, '.margin', 'inkwright', f), 'utf8'));
  try {
    await page.locator('.nav').getByRole('button', { name: 'Cast', exact: true }).click();
    const view = page.locator('.cast');
    await view.getByRole('button', { name: 'Import cast…' }).click();
    const box = view.getByRole('region', { name: 'Import cast' });
    await expect(box.getByLabel('Race of Orla Finch')).toContainText('Human / High elf (from “half-elf”)');
    await box.getByLabel('Race of Bram Teal').selectOption('dwarf');
    await page.evaluate(() => document.documentElement.classList.remove('mica'));
    await page.evaluate(AXE);
    expect(await page.evaluate(() => window.axe.run('.cast-import', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } }).then(r => r.violations.map(v => `${v.id}: ${v.nodes[0]?.failureSummary}`)))).toEqual([]);
    await page.screenshot({ path: 'test-results/cast-import.png' });
    await box.getByRole('button', { name: 'Make 2 draft sheets' }).click();
    await expect(view.locator('.cast-list .tag')).toHaveCount(2);
    expect(read('cast/bram-teal.json')).toMatchObject({ draft: true, age: 41, ancestry: [{ race: 'dwarf' }] });
    expect(fs.existsSync(path.join(novel, '.margin', 'inkwright', 'codex.json'))).toBe(false);
    await view.locator('.cast-list').getByRole('button', { name: /^Orla Finch/ }).click();
    await view.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(view.locator('.cast-list .tag')).toHaveCount(1);
    expect(read('codex.json').map(e => [e.name, e.age])).toEqual([['Orla Finch', 38]]);
  } finally { await app.close(); }
});
