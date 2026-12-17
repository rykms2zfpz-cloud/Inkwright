// Cast psychology (ADR 059, B4): the Psychology tab picks types, sets sliders, starts from a story type, and shows the
// realism checks live (on by default); a supernatural cause turns warnings into notes; everything saves on the sheet.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { launch, tempNovel } from './app.mjs';
const require = createRequire(import.meta.url);
const planner = require('../../electron/core/planner.cjs');

test('cast psychology: pick types, see live realism checks, keep one anyway, explain one by a curse, save', async () => {
  const dir = tempNovel();
  // planning has started: the Story Bible has Kael with a voice the author wrote
  const s = planner.fresh('Test', { spark: '' });
  planner.upsert(s, 'characters', 'Kael', undefined, { role: 'protagonist', voice: 'Written by the author.' });
  fs.mkdirSync(path.join(dir, '.margin'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.margin', 'setup.json'), JSON.stringify(s));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 1000 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Cast', exact: true }).click();
    const view = page.locator('.cast');
    await view.getByRole('button', { name: 'New character' }).click();
    await view.getByLabel('Name of the new character').fill('Kael');
    await view.getByLabel('Name of the new character').press('Enter');
    await view.getByLabel('Age').fill('16');
    await view.getByRole('tab', { name: 'Psychology' }).click();
    const tab = view.locator('.cast-psych');
    await expect(tab).toContainText('1 of 10 parts filled');
    await expect(tab).toContainText('Nothing unusual');

    // a clinical condition shows the "not a diagnosis" badge; antisocial PD at 16 warns
    await tab.getByRole('tab', { name: 'Clinical conditions' }).click();
    await expect(tab).toContainText('not a diagnosis');
    await tab.getByLabel('Search psychology types').fill('antisocial');
    await tab.getByRole('button', { name: 'Antisocial personality disorder', exact: true }).click();
    const aspd = tab.locator('[data-check="antisocial-pd#1"]');
    await expect(aspd).toContainText('Unlikely in reality');
    await expect(aspd).toContainText('conduct disorder');

    // start from a story type: the regressor preset adds PTSD and grit and fills sliders
    await tab.getByLabel('Start from a story type').selectOption('protagonist.regressor');
    await expect(tab.locator('.psych-chosen')).toContainText('Post-traumatic stress disorder');
    await expect(tab.locator('[data-dim="need-for-control"]')).toContainText('75');

    // keep the warning anyway, then bring it back
    await aspd.getByRole('button', { name: /Dismiss/ }).click();
    await expect(aspd).toHaveCount(0);
    await tab.getByRole('button', { name: /Show 1 kept combination again/ }).click();
    await expect(aspd).toBeVisible();

    // a supernatural cause: the warning becomes a note, explained by the author's words
    await tab.getByLabel(/A supernatural cause explains/).check();
    await tab.getByLabel('What causes it').fill('a regression curse');
    await expect(aspd).toContainText('Note');
    await expect(aspd).toContainText('Explained by: a regression curse');

    await tab.getByLabel('Snapshot').fill('A boy who has already lived this life once.');
    // B5: brainstorm offered only for empty parts; the writer's card follows the picks
    await expect(tab.locator('.psych-part').filter({ hasText: 'Snapshot' }).getByRole('button', { name: 'Brainstorm this' })).toHaveCount(0);
    await expect(tab.locator('.psych-part').filter({ hasText: 'Speech' }).getByRole('button', { name: 'Brainstorm this' })).toBeVisible();
    await tab.getByLabel('Core').fill('Want: to undo the first life\nNever: abandons a child');
    await expect(tab.locator('.psych-card')).toContainText('Antisocial personality disorder');
    await expect(tab.locator('.psych-card')).toContainText('Never: abandons a child');
    await expect(tab.getByRole('button', { name: 'Fill empty Story Bible fields' })).toBeDisabled();
    await expect(tab).toContainText(/[3-9] of 10 parts filled/);
    await view.getByRole('button', { name: 'Save', exact: true }).click();
    const file = path.join(dir, '.margin', 'inkwright', 'cast', 'kael.json');
    await expect.poll(() => fs.existsSync(file)).toBe(true);
    const sheet = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(sheet.psych.ids).toEqual(expect.arrayContaining(['antisocial-pd', 'ptsd', 'grit']));
    expect(sheet.psych.dims['need-for-control']).toBe(75);
    expect(sheet.psych.cause).toEqual({ kind: 'supernatural', note: 'a regression curse' });
    expect(sheet.psych.text.snapshot).toMatch(/lived this life once/);
    const entry = JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'inkwright', 'codex.json'), 'utf8')).find(e => e.name === 'Kael');
    expect(entry.portrayal).toMatch(/^Portrayal: /);
    expect(entry.psychology).toMatch(/#### Snapshot/);

    // fill the empty Story Bible fields: want and never come from Core, the author's voice stays
    await tab.getByRole('button', { name: 'Fill empty Story Bible fields' }).click();
    await expect(page.getByText(/Filled in the Story Bible: .*Want/)).toBeVisible();
    const bible = JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'setup.json'), 'utf8')).lists.characters.find(e => e.name === 'Kael');
    expect(bible.fields.voice).toBe('Written by the author.');
    expect(bible.fields.want).toBe('to undo the first life');
    expect(bible.fields.never).toBe('abandons a child');
  } finally { await app.close(); }
});
