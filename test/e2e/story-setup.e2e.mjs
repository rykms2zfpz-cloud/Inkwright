// Story Setup Wizard (ADR 057, PR A7): open from the Planner of a new novel, pick genres and a size, close with Esc,
// and Resume lands on the same step with the same picks. Not the onboarding wizard (that is wizard.e2e.mjs).
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { emptyNovel, launch } from './app.mjs';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

test('story setup: LitRPG + Tower climbing, a long serial, Esc, then Resume on the same step with the same picks', async () => {
  const novel = emptyNovel();
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  const card = (/** @type {import('@playwright/test').Locator} */ where, /** @type {string} */ name) => where.locator('.setup-card', { has: page.locator('b', { hasText: new RegExp(`^${name}$`) }) });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Set up my story (recommended)' }).click();
    const sheet = page.getByRole('dialog', { name: 'Story setup' });
    await expect(sheet.getByRole('heading', { name: 'What do you already have?' })).toBeFocused();
    await sheet.getByRole('button', { name: 'A genre', exact: true }).click();
    await expect(sheet.getByRole('heading', { name: /What kind of story is it/ })).toBeFocused();

    const genres = sheet.getByRole('group', { name: /^Genres/ });
    await card(genres, 'LitRPG').click();
    await card(genres, 'Tower climbing').click();
    await expect(sheet).toContainText('Main genre: LitRPG, with Tower climbing');
    // the size follows the main genre (LitRPG: about 2M words), and the author can change it
    const size = sheet.getByRole('radiogroup', { name: /Story size/ });
    await expect(card(size, 'Long serial')).toHaveAttribute('aria-checked', 'true');
    await card(size, 'Mega-serial').click();
    await card(size, 'Long serial').click();

    await sheet.getByRole('navigation', { name: 'Setup steps' }).getByRole('button', { name: /Your System/ }).click();
    await expect(sheet.getByRole('heading', { name: 'What kind of System does your world have?' })).toBeFocused();
    await expect(sheet.locator('.setup-card[aria-checked="true"]')).toHaveCount(1);          // the best card is pre-selected
    await expect(sheet.locator('.setup-card[aria-checked="true"] .badge.rec')).toHaveText('Recommended');
    await expect(sheet.getByRole('button', { name: 'Back to The promise' })).toBeVisible();

    // axe on the open sheet: no serious or critical issues
    await page.evaluate(() => document.documentElement.classList.remove('mica'));
    await page.evaluate(AXE);
    const found = await page.evaluate(() => window.axe.run('.setup-sheet', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
      .then(r => r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]?.target}`)));
    expect(found).toEqual([]);
    await page.screenshot({ path: 'test-results/story-setup-system.png' });

    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    const file = path.join(novel, '.margin', 'inkwright', 'blueprint.json');
    await expect.poll(() => fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8')).step).toBe('step.system');
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(saved.genres.map((/** @type {any} */ g) => g.fromTemplate.id)).toEqual(['genre.litrpg', 'genre.tower']);
    expect(saved.length.tier).toBe('length.serial');
    expect(fs.existsSync(path.join(novel, '.margin', 'setup.json')) && JSON.parse(fs.readFileSync(path.join(novel, '.margin', 'setup.json'), 'utf8')).genres).toBeFalsy();

    await page.getByRole('button', { name: 'Resume story setup' }).click();
    await expect(sheet.getByRole('heading', { name: 'What kind of System does your world have?' })).toBeVisible();
    await sheet.getByRole('navigation', { name: 'Setup steps' }).getByRole('button', { name: /Genre and size/ }).click();
    await expect(card(genres, 'LitRPG')).toHaveAttribute('aria-checked', 'true');
    await expect(card(genres, 'Tower climbing')).toHaveAttribute('aria-checked', 'true');
    await expect(card(size, 'Long serial')).toHaveAttribute('aria-checked', 'true');
  } finally { await app.close(); }
});

test('story setup: keyboard only, number keys pick and Enter continues; Quick start goes straight to the review', async () => {
  const { app, page } = await launch({ novel: emptyNovel(), width: 1600, height: 1000 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Set up my story (recommended)' }).click();
    const sheet = page.getByRole('dialog', { name: 'Story setup' });
    await sheet.getByRole('button', { name: 'Quick start: genre and size only' }).click();
    await expect(sheet).toContainText('Step 2 of 3');
    await page.keyboard.press('Tab');                                   // from the heading to the choice of a genre group (new in 1.8)
    await page.keyboard.press('Tab');                                   // and into the genre cards
    await page.keyboard.press('1');
    await expect(sheet.locator('.setup-cards').first().locator('.setup-card[aria-checked="true"]')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(sheet.getByRole('heading', { name: 'Ready to start planning?' })).toBeFocused();
    await expect(sheet.locator('.setup-review dl')).toContainText('Genres');
    await expect(sheet.getByRole('button', { name: 'Start planning' })).toBeVisible();
  } finally { await app.close(); }
});

test('story setup: the rail follows the genres; the System dial and the ladder tiers are edited and saved', async () => {
  const novel = emptyNovel();
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  const card = (/** @type {import('@playwright/test').Locator} */ where, /** @type {string} */ name) => where.locator('.setup-card', { has: page.locator('b', { hasText: new RegExp(`^${name}$`) }) });
  const file = path.join(novel, '.margin', 'inkwright', 'blueprint.json');
  const saved = () => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Set up my story (recommended)' }).click();
    const sheet = page.getByRole('dialog', { name: 'Story setup' });
    const rail = sheet.getByRole('navigation', { name: 'Setup steps' });
    await sheet.getByRole('button', { name: 'A genre', exact: true }).click();
    const genres = sheet.getByRole('group', { name: /^Genres/ });

    await card(genres, 'GameLit').click();                                        // a System, but no power ladder
    await expect(rail.getByRole('button', { name: /Your System/ })).toBeVisible();
    await expect(rail.getByRole('button', { name: /Power ladder/ })).toHaveCount(0);
    await expect(rail).toContainText('Step 2 of 19');
    await card(genres, 'GameLit').click();
    await card(genres, 'LitRPG').click();
    await expect(rail.getByRole('button', { name: /Power ladder/ })).toBeVisible();
    await expect(rail).toContainText('Step 2 of 19');
    // the automatic size followed the main genre from GameLit (a novel) to LitRPG (a long serial)
    await expect(card(sheet.getByRole('radiogroup', { name: /Story size/ }), 'Long serial')).toHaveAttribute('aria-checked', 'true');

    await sheet.getByRole('navigation', { name: 'Setup steps' }).getByRole('button', { name: /Your System/ }).click();
    await card(sheet, 'VRMMO game world').click();
    await sheet.getByLabel('How visible are the numbers?').selectOption('light');
    await sheet.getByRole('checkbox', { name: 'quest window' }).check();
    await expect.poll(() => saved()?.picks?.find((/** @type {any} */ p) => p.step === 'step.system')?.items[0]).toMatchObject({
      fromTemplate: { id: 'system.vrmmo' }, values: expect.arrayContaining([{ key: 'crunch', value: 'light' }]),
    });
    expect(saved().picks.find((/** @type {any} */ p) => p.step === 'step.system').items[0].values.find((/** @type {any} */ v) => v.key === 'modules').value).toContain('quest window');

    await sheet.getByRole('button', { name: 'Continue to Power ladder' }).click();
    await expect(sheet.getByRole('textbox', { name: 'Tier 1 name' })).toBeVisible();              // a ladder that fits stands there at once
    await expect(sheet.getByText('Nothing said about this step yet.')).toHaveCount(0);
    await sheet.getByText(/^Start from a known ladder instead/).click();
    await card(sheet, 'Simple metal ranks').click();
    const first = sheet.getByRole('textbox', { name: 'Tier 1 name' });
    await expect(first).toHaveValue('Iron');
    await first.fill('Tin');
    await first.press('Enter');
    await sheet.getByRole('button', { name: 'Move Tin up' }).focus();
    await page.keyboard.press('Enter');
    await expect(sheet.getByText('Tin moved to position 2 of 6')).toBeAttached();
    await expect(sheet.getByRole('button', { name: 'Move Tin up' })).toBeFocused();   // the focus follows the tier
    await sheet.getByRole('button', { name: 'Remove Transcendent' }).click();
    await sheet.getByRole('combobox', { name: 'Between two steps' }).selectOption('soft');
    await expect.poll(() => saved()?.ladder?.tiers?.map((/** @type {any} */ t) => t.name)).toEqual(['Bronze', 'Tin', 'Silver', 'Gold', 'Diamond']);
    expect(saved().ladder).toMatchObject({ fromTemplate: { id: 'ladder.metal', version: 1 }, cap: 'soft', customized: true });
    await page.screenshot({ path: 'test-results/story-setup-ladder.png' });
  } finally { await app.close(); }
});

test('story setup arcs: structure follows the size; keyboard-only reorder, Move to…, and a mouse drag', async () => {
  const novel = emptyNovel();
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  const card = (/** @type {import('@playwright/test').Locator} */ where, /** @type {string} */ name) => where.locator('.setup-card', { has: page.locator('b', { hasText: new RegExp(`^${name}$`) }) });
  const file = path.join(novel, '.margin', 'inkwright', 'blueprint.json');
  const names = () => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).arcs.map((/** @type {any} */ a) => a.name) : [];
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Set up my story (recommended)' }).click();
    const sheet = page.getByRole('dialog', { name: 'Story setup' });
    await sheet.getByRole('button', { name: 'A genre', exact: true }).click();
    await card(sheet.getByRole('group', { name: /^Genres/ }), 'LitRPG').click();
    await sheet.getByRole('navigation', { name: 'Setup steps' }).getByRole('button', { name: /Arcs$/ }).click();
    await expect(card(sheet, 'Serial Arc Engine')).toHaveAttribute('aria-checked', 'true');   // 2M words: the serial default

    await expect.poll(() => names().length).toBeGreaterThan(3);                                 // a whole story of arcs is suggested at once
    await sheet.getByRole('button', { name: 'Clear this page' }).click();
    await expect.poll(names).toEqual([]);
    await sheet.getByRole('button', { name: '+ Add an arc' }).click();
    for (const a of ['Tutorial', 'Tournament', 'World boss / raid']) {
      await sheet.getByLabel('Search arcs').fill(a);
      await sheet.locator('.idea-card', { has: page.locator('b', { hasText: new RegExp(`^${a}$`) }) }).click();
    }
    await sheet.getByRole('button', { name: 'Done', exact: true }).click();
    await expect.poll(names).toEqual(['Tutorial', 'Tournament', 'World boss / raid']);

    // keyboard only: Alt+↓ on the first row's name moves Tutorial down; the focus stays on it
    await sheet.getByRole('textbox', { name: 'Arc 1 name' }).focus();
    await page.keyboard.press('Alt+ArrowDown');
    await expect(sheet.getByText('Tutorial moved to position 2 of 3')).toBeAttached();
    await expect(sheet.getByRole('textbox', { name: 'Arc 2 name' })).toBeFocused();
    await expect(sheet.getByRole('textbox', { name: 'Arc 2 name' })).toHaveValue('Tutorial');
    await expect(sheet.locator('.arc-item').nth(1).locator('.badge.unusual')).toHaveText(/Usually near 2%/);
    await sheet.getByLabel('Move World boss / raid to position').selectOption({ label: 'Position 1' });
    await expect.poll(names).toEqual(['World boss / raid', 'Tournament', 'Tutorial']);
    await expect(sheet.getByText('World boss / raid moved to position 1 of 3')).toBeAttached();

    // a mouse drag on the handle: Tutorial from the bottom to the top
    const handle = sheet.getByRole('button', { name: 'Drag Tutorial' });
    const top = await sheet.locator('.arc-row').first().boundingBox();
    const h = await handle.boundingBox();
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2 - ((h.y - top.y + 8) * i) / 12);
    await page.mouse.up();
    await expect.poll(names).toEqual(['Tutorial', 'World boss / raid', 'Tournament']);
    await expect(sheet.getByRole('textbox', { name: 'Arc 1 name' })).toHaveValue('Tutorial');
    await expect(sheet.getByRole('img', { name: /Arcs add up to 400k of 2M words \(20%\)/ })).toBeVisible();
    await page.screenshot({ path: 'test-results/story-setup-arcs.png' });
  } finally { await app.close(); }
});

test('story setup advice: 10M+ in a single city warns (R1); dismissing persists; a fix card from the advice clears it', async () => {
  const novel = emptyNovel();
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  const card = (/** @type {import('@playwright/test').Locator} */ where, /** @type {string} */ name) => where.locator('.setup-card', { has: page.locator('b', { hasText: new RegExp(`^${name}$`) }) });
  const file = path.join(novel, '.margin', 'inkwright', 'blueprint.json');
  const saved = () => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Set up my story (recommended)' }).click();
    const sheet = page.getByRole('dialog', { name: 'Story setup' });
    const rail = sheet.getByRole('navigation', { name: 'Setup steps' });
    const advice = sheet.getByRole('region', { name: 'Advice' });
    const r1 = advice.locator('.setup-warning', { hasText: /rarely stay in one world/ });
    await sheet.getByRole('button', { name: 'A genre', exact: true }).click();
    await card(sheet.getByRole('group', { name: /^Genres/ }), 'LitRPG').click();
    await card(sheet.getByRole('radiogroup', { name: /Story size/ }), '10M\\+').click();
    await rail.getByRole('button', { name: /Universe$/ }).click();
    const more = sheet.getByRole('button', { name: /^Show all/ }).first();                       // the ten that fit best come first
    if (!await card(sheet, 'Single city / district').isVisible()) await more.click();
    await card(sheet, 'Single city / district').click();
    await expect(r1).toBeVisible();

    await r1.getByRole('button', { name: 'Dismiss' }).click();
    await expect(r1).toHaveCount(0);
    // seen empty once on GitHub: if it happens again, this says what was on the disk and on the page
    await expect.poll(async () => saved().dismissed || [`no setup; in the folder: ${fs.existsSync(path.dirname(file)) ? fs.readdirSync(path.dirname(file)) : 'nothing'}; messages: ${await page.locator('.toast').allInnerTexts()}`]).toContain('rule.r1-10m-one-world');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Resume story setup' }).click();
    await expect(sheet.getByRole('heading', { name: /How big is the world/ })).toBeVisible();
    await expect(r1).toHaveCount(0);                                              // still dismissed after reopening

    await rail.getByRole('button', { name: /Review/ }).click();
    await sheet.getByRole('button', { name: 'Bring it back' }).click();
    await expect(r1).toBeVisible();
    await r1.getByRole('button', { name: 'Show fixes' }).click();
    await r1.getByRole('group', { name: /Fixes for/ }).getByRole('button', { name: /^Layered realms/ }).click();
    await expect(r1).toHaveCount(0);
    await expect.poll(() => saved().universe?.fromTemplate?.id).toBe('universe.realms');

    // the length step: exact words pick the tier; the suggestions follow
    await rail.getByRole('button', { name: /Length$/ }).click();
    const words = sheet.getByLabel('Target words');
    await words.fill('4000000');
    await words.press('Enter');
    await expect(card(sheet, 'Mega-serial')).toHaveAttribute('aria-checked', 'true');
    await expect(sheet.locator('.setup-length')).toContainText('Suggested: 2–4 major settings, 30–50 arcs');
    await expect(sheet.getByLabel(/Plan the complete series up front/)).toBeChecked();
    await page.screenshot({ path: 'test-results/story-setup-length.png' });
  } finally { await app.close(); }
});

test('story setup apply (A11): What the AI sees, then Start planning seeds the empty Story Bible fields and marks it applied', async () => {
  const novel = emptyNovel();
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Set up my story (recommended)' }).click();
    const sheet = page.getByRole('dialog', { name: 'Story setup' });
    await sheet.getByRole('button', { name: 'Quick start: genre and size only' }).click();
    await sheet.getByRole('group', { name: /^Genres/ }).locator('.setup-card', { has: page.locator('b', { hasText: /^LitRPG$/ }) }).click();
    await sheet.getByRole('button', { name: /^Continue to / }).click();
    await sheet.getByText('What the AI sees').click();
    await expect(sheet.locator('.ai-sees pre').first()).toContainText('STORY BLUEPRINT (the author chose this in the setup wizard');
    await expect(sheet.locator('.ai-sees')).toContainText(/about \d+ tokens for Claude \(limit 2,500\)/);
    await page.evaluate(() => document.documentElement.classList.remove('mica'));
    await page.evaluate(AXE);
    const found = await page.evaluate(() => window.axe.run('.ai-sees', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } }).then(r => r.violations.map(v => `${v.id}: ${v.nodes[0]?.target}`)));
    expect(found).toEqual([]);
    await sheet.getByRole('button', { name: 'Start planning' }).click();
    await expect(sheet).toBeHidden();
    const setup = JSON.parse(fs.readFileSync(path.join(novel, '.margin', 'setup.json'), 'utf8'));
    expect(setup.values['core.genre']).toMatch(/^LitRPG/);
    expect(setup.values['plan.length']).toBeTruthy();
    expect(setup.genres).toBeUndefined();
    const bp = JSON.parse(fs.readFileSync(path.join(novel, '.margin', 'inkwright', 'blueprint.json'), 'utf8'));
    expect(bp.status).toBe('applied');
    expect(bp.filled).toContain('Genre');
    expect(fs.readFileSync(path.join(novel, 'Story Bible.md'), 'utf8')).toContain('LitRPG');
  } finally { await app.close(); }
});

test('story setup people (A15): hero, villain, wanted and avoided tropes; Show all; saved and in the review', async () => {
  const novel = emptyNovel();
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  const card = (/** @type {import('@playwright/test').Locator} */ where, /** @type {string} */ name) => where.locator('.setup-card', { has: page.locator('b', { hasText: new RegExp(`^${name.replace(/[/()]/g, '\\$&')}$`) }) });
  const file = path.join(novel, '.margin', 'inkwright', 'blueprint.json');
  const saved = () => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Set up my story (recommended)' }).click();
    const sheet = page.getByRole('dialog', { name: 'Story setup' });
    await sheet.getByRole('button', { name: 'A genre', exact: true }).click();
    await card(sheet.getByRole('group', { name: /^Genres/ }), 'Cultivation (xianxia, wuxia, xuanhuan)').click();
    await sheet.getByRole('navigation', { name: 'Setup steps' }).getByRole('button', { name: /Types and tropes/ }).click();
    const hero = sheet.getByRole('group', { name: /^Your hero/ });
    // the page opens with suggestions; this test starts from an empty one
    await expect.poll(() => saved()?.people?.length).toBeGreaterThan(3);
    await sheet.getByRole('button', { name: 'Clear this page' }).click();
    await expect.poll(() => saved()?.people).toEqual([]);
    await card(hero, 'Underdog / Trash-to-Genius').click();
    await card(sheet.getByRole('group', { name: /^The opposition/ }), 'Arrogant Young Master').click();
    // cast psychology (B4): the chosen types show their typical psychology as a starting point
    const typical = sheet.getByRole('region', { name: 'Typical psychology' });
    await expect(typical).toContainText('Underdog / Trash-to-Genius: Resilience and grit, Perfectionism (self-oriented)');
    await expect(typical).toContainText('Arrogant young master');
    const want = sheet.getByRole('group', { name: /^Tropes you want/ });
    const avoid = sheet.getByRole('group', { name: /^Tropes to avoid/ });
    await card(want, 'Face-slapping').click();
    await expect(card(want, 'Face-slapping')).toHaveAttribute('aria-checked', 'true');
    // a trope that doesn't fit cultivation is behind "Show all"; avoiding it there
    await expect(card(avoid, 'Harem')).toHaveCount(0);
    await sheet.getByRole('button', { name: /^Show all 113$/ }).nth(1).click();
    await card(avoid, 'Harem').click();
    // the same trope in the other list moves it
    await card(avoid, 'Face-slapping').click();
    await expect(card(want, 'Face-slapping')).toHaveAttribute('aria-checked', 'false');
    await expect.poll(() => saved()?.tropes?.map((/** @type {any} */ t) => `${t.fromTemplate.id}:${t.stance}`).sort()).toEqual(['trope.face-slapping:avoid', 'trope.harem:avoid']);
    expect(saved().people.map((/** @type {any} */ p) => p.fromTemplate.id)).toEqual(['protagonist.underdog', 'antagonist.young-master']);
    await page.evaluate(() => document.documentElement.classList.remove('mica'));
    await page.evaluate(AXE);
    const found = await page.evaluate(() => window.axe.run('.setup-sheet', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
      .then(r => r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]?.target}`)));
    expect(found).toEqual([]);
    await sheet.getByRole('navigation', { name: 'Setup steps' }).getByRole('button', { name: /Review/ }).click();
    await expect(sheet.locator('.setup-review dl')).toContainText('Underdog / Trash-to-Genius, Arrogant Young Master');
    await expect(sheet.locator('.setup-review dl')).toContainText('Tropes to avoidHarem, Face-slapping');   // in the order they were picked
  } finally { await app.close(); }
});

test('templates (A16): a System saved as my template is offered in a second novel made with "Create and set up my story"', async () => {
  const card = (/** @type {import('@playwright/test').Locator} */ where, /** @type {string} */ name) => where.locator('.setup-card', { has: where.page().locator('b', { hasText: new RegExp(`^${name}$`) }) });
  const novel = emptyNovel();
  const first = await launch({ novel, width: 1600, height: 1000 });
  const ud = first.userData;
  try {
    const page = first.page;
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Set up my story (recommended)' }).click();
    const sheet = page.getByRole('dialog', { name: 'Story setup' });
    await sheet.getByRole('button', { name: 'A genre', exact: true }).click();
    await card(sheet.getByRole('group', { name: /^Genres/ }), 'LitRPG').click();
    await sheet.getByRole('navigation', { name: 'Setup steps' }).getByRole('button', { name: /Your System/ }).click();
    await card(sheet, 'VRMMO game world').click();
    await sheet.getByLabel('How visible are the numbers?').selectOption('light');
    await sheet.getByLabel('Template name').fill('My light VRMMO');
    await sheet.getByRole('button', { name: 'Save as my template' }).click();
    const mine = card(sheet, 'My light VRMMO');
    await expect(mine).toHaveAttribute('aria-checked', 'true');
    await expect(mine.locator('.badge.mine')).toHaveText('Mine');
    const tpl = JSON.parse(fs.readFileSync(path.join(ud, 'story-setup', 'templates.json'), 'utf8'));
    expect(tpl.items.map((/** @type {any} */ x) => [x.id, x.slots.find((/** @type {any} */ s) => s.key === 'crunch').default])).toEqual([['mine.system.my-light-vrmmo', 'light']]);
    expect(fs.existsSync(path.join(novel, '.margin', 'inkwright', 'templates.json'))).toBe(false);   // templates are not novel data
  } finally { await first.app.close(); }

  // the same profile, a new novel from the Library: the setup opens at once and offers the template
  const second = await launch({ userData: ud, width: 1600, height: 1000 });
  try {
    const page = second.page;
    await page.locator('.nav').getByRole('button', { name: 'Library', exact: true }).click();
    await page.getByRole('button', { name: /^(New novel|Start a new novel)$/ }).first().click();
    await page.getByLabel(/Working title/).fill('Second book');
    await page.getByLabel(/Your idea, if you have one/).fill('A tower that eats its climbers.');
    await page.getByRole('button', { name: 'Create and set up my story' }).click();
    const sheet = page.getByRole('dialog', { name: 'Story setup' });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: 'A genre', exact: true }).click();
    await card(sheet.getByRole('group', { name: /^Genres/ }), 'LitRPG').click();
    await sheet.getByRole('navigation', { name: 'Setup steps' }).getByRole('button', { name: /Your System/ }).click();
    await expect(card(sheet, 'My light VRMMO').locator('.badge.mine')).toHaveText('Mine');
    await sheet.getByRole('navigation', { name: 'Setup steps' }).getByRole('button', { name: /Review/ }).click();
    await expect(sheet.getByRole('textbox').last()).toHaveValue('A tower that eats its climbers.');   // the idea came along
  } finally { await second.app.close(); }
});

test('story setup: genres by group with the size question in view; Grimdark ends ambiguous until the author decides', async () => {
  const novel = emptyNovel();
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  const file = path.join(novel, '.margin', 'inkwright', 'blueprint.json');
  const saved = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {});
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Set up my story (recommended)' }).click();
    const sheet = page.getByRole('dialog', { name: 'Story setup' });
    await sheet.getByRole('button', { name: 'Quick start: genre and size only' }).click();
    const genres = sheet.getByRole('group', { name: /^Genres/ });
    const size = sheet.getByRole('heading', { name: 'How big is this story?' });
    await expect(genres.locator('.setup-card')).toHaveCount(38);
    await expect(size).not.toBeInViewport();
    await sheet.getByLabel('Show genres').selectOption('fantasy');
    await expect(genres.locator('.setup-card')).toHaveCount(12);
    await expect(size).toBeInViewport();
    await page.screenshot({ path: 'test-results/story-setup-groups.png' });
    await genres.getByRole('checkbox', { name: /Grimdark/ }).click();
    await sheet.getByLabel('Show genres').selectOption('romance');
    await expect(genres.getByRole('checkbox', { name: /Grimdark/ })).toHaveAttribute('aria-checked', 'true');   // the chosen one stays
    await expect(genres.locator('.setup-card')).toHaveCount(3);

    await sheet.getByRole('button', { name: 'Continue to Review' }).click();
    const ending = sheet.getByLabel('How should it end?');
    await expect(ending).toHaveValue('ambiguous');
    await ending.selectOption('tragic');
    await expect(sheet.locator('.setup-review dl')).toContainText('Tragic');
    await sheet.getByText('What the AI sees').click();
    await expect(sheet.locator('.ai-sees')).toContainText('Ending tone: tragic.');
    await expect.poll(() => [saved().endingTone, saved().endingBy]).toEqual(['tragic', 'author']);
  } finally { await app.close(); }
});

// ADR 070, with the invented LitRPG of the plan's D8: a whole Blueprint from the review to the Story Bible, then edited.
const LITRPG = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'test/fixtures/litrpg-blueprint.json'), 'utf8'));
function litrpgNovel() {
  const dir = emptyNovel();
  fs.mkdirSync(path.join(dir, '.margin', 'inkwright'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.margin', 'inkwright', 'blueprint.json'), JSON.stringify(LITRPG));
  return dir;
}

test('an invented LitRPG: start planning from its setup, edit the setup, approve some changes and leave one', async () => {
  const novel = litrpgNovel();
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  const read = (/** @type {string} */ f) => JSON.parse(fs.readFileSync(path.join(novel, '.margin', f), 'utf8'));
  const sheet = page.getByRole('dialog', { name: 'Story setup' });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Resume story setup' }).click();
    await expect(sheet.locator('.setup-review dl')).toContainText('The First Wick → Lamplighter Row → The Brass Tournament → Three Lit Worlds');
    await expect(sheet.locator('.setup-warnings')).not.toContainText('Must fix');
    await sheet.getByRole('button', { name: 'Start planning' }).click();
    await expect(sheet).toBeHidden();
    const setup = read('setup.json');
    expect(setup.lists.arcs.map((/** @type {any} */ a) => a.name)).toEqual(LITRPG.arcs.map((/** @type {any} */ a) => a.name));
    expect(setup.lists.tiers).toHaveLength(8);
    expect(setup.spark).toContain('Wren keeps the lamps');

    await page.getByRole('button', { name: 'Edit story setup' }).click();
    await expect(sheet.getByText('No field of your plan changes.')).toBeVisible();
    await sheet.getByRole('navigation', { name: 'Setup steps' }).getByRole('button', { name: /Genre and size/ }).click();
    await sheet.getByRole('checkbox', { name: /^\d? ?Tower climbing/ }).click();
    await sheet.getByRole('radio', { name: /Mega-serial/ }).click();
    // closed halfway: the plan and the setup in use are as before, and the edit waits
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect.poll(() => read('inkwright/blueprint-draft.json').genres.length).toBe(1);
    expect(read('inkwright/blueprint.json').genres).toHaveLength(2);
    expect(read('setup.json').values['core.genre']).toBe('LitRPG, with Tower climbing');

    await page.getByRole('button', { name: 'Edit story setup' }).click();
    await sheet.getByRole('navigation', { name: 'Setup steps' }).getByRole('button', { name: /Review/ }).click();
    const changes = sheet.getByRole('region', { name: 'Changes to your plan' });
    await expect(changes).toContainText('LitRPG, Tower climbing → LitRPG');
    await expect(changes.getByRole('checkbox', { name: /^Genre/ })).toBeChecked();
    await changes.getByRole('checkbox', { name: /^Planned volumes|^Volumes/ }).uncheck();
    await page.evaluate(() => document.documentElement.classList.remove('mica'));
    await page.evaluate(AXE);
    expect(await page.evaluate(() => window.axe.run('.setup-changes', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } }).then(r => r.violations.map(v => `${v.id}: ${v.nodes[0]?.target} ${v.nodes[0]?.failureSummary}`)))).toEqual([]);
    await page.screenshot({ path: 'test-results/story-setup-changes.png' });
    await changes.getByRole('button', { name: /^Apply/ }).click();
    await expect(sheet).toBeHidden();
    const after = read('setup.json');
    expect(after.values['core.genre']).toBe('LitRPG');
    expect(after.values['plan.volumes']).toBe('9');
    expect(after.values['plan.length']).toMatch(/^Mega-serial/);
    expect(read('inkwright/blueprint.json')).toMatchObject({ status: 'applied', length: { tier: 'length.mega' } });
    expect(fs.readFileSync(path.join(novel, 'Story Bible.md'), 'utf8')).not.toContain('Tower climbing');
  } finally { await app.close(); }
});

test('a novel with chapters can choose the setup first; its own documents stay as they are', async () => {
  const novel = litrpgNovel();
  fs.writeFileSync(path.join(novel, 'Chapters', 'Chapter 001 - Wick.md'), '# Wick\n\nWren trimmed the lamp.');
  fs.writeFileSync(path.join(novel, 'Story Bible.md'), '# My own bible\n');
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Read my novel and start planning' })).toBeVisible();
    await page.getByRole('button', { name: 'Resume story setup' }).click();
    await page.getByRole('dialog', { name: 'Story setup' }).getByRole('button', { name: 'Start planning' }).click();
    const file = path.join(novel, '.margin', 'setup.json');
    await expect.poll(() => fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8')).lastMessage || '').toContain('STORY BLUEPRINT');
    const s = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(s.lastMessage).toMatch(/^\[ADOPT\][\s\S]*they win: correct the field and flag it/);
    expect(s.values['core.genre']).toBe('LitRPG, with Tower climbing');
    expect(fs.readFileSync(path.join(novel, 'Story Bible.md'), 'utf8')).toBe('# My own bible\n');
  } finally { await app.close(); }
});

// ADR 112: a story from cards only: keys, an own card, undo, "Fill the rest", the Story Bible, and more cards later.
test('story cards: keep, deal, write my own, fill the rest; the cards become the plan and can be changed later', async () => {
  const novel = emptyNovel();
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  const file = path.join(novel, '.margin', 'inkwright', 'blueprint.json');
  const cards = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).cards || [] : []);
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Set up my story (recommended)' }).click();
    const sheet = page.getByRole('dialog', { name: 'Story setup' });
    await sheet.getByRole('button', { name: 'Genre and story cards' }).click();
    await sheet.getByRole('group', { name: /^Genres/ }).getByRole('checkbox', { name: /Epic fantasy/ }).click();
    await sheet.getByRole('button', { name: 'Continue to Story cards' }).click();
    const hand = sheet.locator('.story-card'), sofar = sheet.getByRole('region', { name: 'Your story so far' });
    await expect(hand).toHaveCount(6);
    const first = await hand.first().locator('b').textContent();
    await page.keyboard.press('1');
    await expect(hand.first()).toHaveAttribute('aria-checked', 'true');
    await expect(sofar).toContainText(String(first));
    await page.keyboard.press('d');                                                   // another hand: the kept card moves above it
    await expect(hand.first().locator('b')).not.toHaveText(String(first));
    await expect(sheet.getByRole('list', { name: 'Kept cards' })).toContainText(String(first));

    await page.evaluate(() => document.documentElement.classList.remove('mica'));
    await page.evaluate(AXE);
    const found = await page.evaluate(() => window.axe.run('.setup-sheet', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
      .then(r => r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]?.target}`)));
    expect(found).toEqual([]);

    await sheet.getByRole('button', { name: /Your hero/ }).click();
    await sheet.getByRole('button', { name: 'Write my own…' }).click();
    await sheet.getByLabel('The hero\'s name.').fill('Mara Venn');
    await sheet.getByRole('button', { name: 'Keep it' }).click();
    await expect(sofar.getByRole('heading', { name: 'Mara Venn’s story so far' })).toBeVisible();
    await sofar.getByRole('button', { name: 'Fill the rest for me' }).click();
    await expect(sofar).toContainText('53 of 53 questions answered');
    await page.keyboard.press('Control+z');
    await expect(sofar).toContainText('2 of 53 questions answered');
    await sofar.getByRole('button', { name: 'Fill the rest for me' }).click();
    await page.screenshot({ path: 'test-results/story-cards.png' });
    await expect.poll(() => cards().length).toBe(53);
    expect(cards().find((/** @type {any} */ c) => c.deck === 'hero-name').items).toEqual([{ title: 'Mara Venn', text: '' }]);

    await sheet.getByRole('button', { name: 'Continue to Review' }).click();
    await expect(sheet.locator('.setup-review dl')).toContainText('53 questions answered');
    await sheet.getByRole('button', { name: 'Start planning' }).click();
    await expect(page.getByText('Is this your story?')).toBeVisible();
    const s = () => JSON.parse(fs.readFileSync(path.join(novel, '.margin', 'setup.json'), 'utf8'));
    expect(s().values['core.premise']).toContain('Mara Venn');
    expect(s().lists.characters.map((/** @type {any} */ c) => c.name)[0]).toBe('Mara Venn');
    expect(s().lists.factions.length).toBeGreaterThan(0);

    // one field of the plan from cards, without the setup
    const tone = s().values['core.tone'];
    await page.locator('.topics .topic', { hasText: 'Heart of the story' }).click();
    await page.getByRole('button', { name: 'Pick cards for Tone' }).click();
    const box = page.getByRole('dialog', { name: 'Cards for Tone' });
    await box.locator('.story-card').nth(1).click();
    await page.screenshot({ path: 'test-results/plan-cards.png' });
    await box.getByRole('button', { name: 'Add to what is there' }).click();
    await expect(box).toBeHidden();
    expect(s().values['core.tone'].startsWith(tone + ' ')).toBe(true);

    // later: another feeling for the reader, and only that line of the plan changes
    const before = s().values;
    await page.getByRole('button', { name: 'Story cards…' }).click();
    await expect(hand.first()).toBeVisible();
    await sheet.getByRole('button', { name: /The road/ }).click();
    await sheet.getByRole('button', { name: 'Show all' }).click();
    await sheet.locator('.story-card[aria-checked="false"]').first().click();
    await sheet.getByRole('button', { name: 'Continue to Review' }).click();
    await expect(sheet).toContainText('Story');
    await page.screenshot({ path: 'test-results/story-cards-edit.png' });
    expect(s().values).toEqual(before);                                                // nothing changes before the author says so
  } finally { await app.close(); }
});

// ADR 122: every page opens with suggestions; the author keeps, swaps, changes and adds; the whole story can be suggested.
test('suggestions: a page is filled at once, what the author touched stays, a person and an arc are changed, and it all reaches the plan', async () => {
  const novel = emptyNovel();
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  const file = path.join(novel, '.margin', 'inkwright', 'blueprint.json');
  const saved = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {});
  const kept = (/** @type {string} */ deck) => (saved().cards || []).find((/** @type {any} */ c) => c.deck === deck)?.items || [];
  const axe = async () => {
    await page.evaluate(() => document.documentElement.classList.remove('mica'));
    await page.evaluate(AXE);
    expect(await page.evaluate(() => window.axe.run('.setup-sheet', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
      .then(r => r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]?.target}`)))).toEqual([]);
  };
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Set up my story (recommended)' }).click();
    const sheet = page.getByRole('dialog', { name: 'Story setup' }), rail = sheet.getByRole('navigation', { name: 'Setup steps' });
    await sheet.getByRole('button', { name: 'A genre', exact: true }).click();
    const genres = sheet.getByRole('group', { name: /^Genres/ });
    for (const g of [/LitRPG/, /Academy/, /Tower climbing/, /Epic fantasy/]) await genres.getByRole('checkbox', { name: g }).first().click();   // no limit of three
    await expect.poll(() => saved().genres?.length).toBe(4);

    await rail.getByRole('button', { name: /World and rules/ }).click();
    const law = sheet.getByRole('region', { name: 'Which law surprises every stranger?' });
    await expect(law.locator('.idea.auto')).toHaveCount(2);
    await law.getByRole('button', { name: /^Keep/ }).first().click();
    await expect(law.locator('.idea.auto')).toHaveCount(1);
    const mine = (await law.locator('.idea').first().locator('b').textContent()) || '', other = await law.locator('.idea').nth(1).locator('b').textContent();
    await sheet.getByRole('button', { name: 'Suggest again' }).click();
    await expect(law.locator('.idea').first()).toContainText(mine);
    await expect(law.locator('.idea').nth(1)).not.toContainText(String(other));
    await law.getByRole('button', { name: '+ Add' }).click();
    await law.getByLabel(/^Your own/).fill('Nobody whistles after dark');
    await page.keyboard.press('Enter');
    await expect.poll(() => kept('wr-law').map((/** @type {any} */ c) => c.title)).toContain('Nobody whistles after dark');
    await law.getByLabel(/^Search ideas/).fill('street');
    await expect(law.locator('.idea-card').first()).toBeVisible();
    await axe();
    await law.getByRole('button', { name: 'Done' }).click();
    await law.getByRole('button', { name: /^Change/ }).first().click();
    await law.getByLabel(/: idea$/).fill('A changed law');
    await page.keyboard.press('Enter');
    await expect.poll(() => kept('wr-law')[0]?.title).toBe('A changed law');
    await page.screenshot({ path: 'test-results/story-setup-world.png' });

    await rail.getByRole('button', { name: /The cast$/ }).click();
    await expect.poll(() => saved().company?.length).toBeGreaterThan(5);
    const first = sheet.locator('.setup-person').first();
    await first.getByLabel(/^Name of/).fill('Ada Quill');
    await page.keyboard.press('Enter');
    await expect.poll(() => saved().company?.some((/** @type {any} */ m) => m.name === 'Ada Quill' && !m.auto)).toBe(true);
    await sheet.getByRole('button', { name: 'Suggest again' }).click();
    await expect(first.getByLabel(/^Name of/)).toHaveValue('Ada Quill');
    await first.getByRole('button', { name: 'Details of Ada Quill' }).click();
    await axe();
    await page.screenshot({ path: 'test-results/story-setup-cast.png' });

    await rail.getByRole('button', { name: /Arcs$/ }).click();
    await expect.poll(() => saved().arcs?.length).toBeGreaterThan(3);
    await sheet.getByRole('button', { name: /^What happens… in/ }).first().click();
    const events = sheet.getByRole('region', { name: 'What happens, in order' });
    await expect(events.locator('.idea')).toHaveCount(6);
    const second = await events.locator('.idea').nth(1).locator('b').textContent();
    await events.getByRole('button', { name: /^Move .* up$/ }).nth(1).click();
    await expect(events.locator('.idea').first().locator('b')).toHaveText(String(second));
    await axe();
    await page.screenshot({ path: 'test-results/story-setup-arc-details.png' });

    // the rest of the story from the libraries; what was decided stays; then it is all in the plan
    await rail.getByRole('button', { name: /Genre and size/ }).click();
    await sheet.getByRole('button', { name: 'Suggest the whole story' }).click();
    await expect(sheet.getByRole('heading', { name: 'Ready to start planning?' })).toBeVisible({ timeout: 20000 });
    await expect(sheet.locator('.setup-review dl')).toContainText('Ada Quill');
    await sheet.getByRole('button', { name: 'Start planning' }).click();
    await expect(sheet).toBeHidden();
    const setup = JSON.parse(fs.readFileSync(path.join(novel, '.margin', 'setup.json'), 'utf8'));
    expect(JSON.stringify(setup.lists)).toContain('A changed law');
    expect([...setup.lists.characters, ...setup.lists.cast].map((/** @type {any} */ c) => c.name)).toContain('Ada Quill');
    expect(setup.lists.arcs[0].fields.goal).toContain(`What happens: 1. ${second}`);
  } finally { await app.close(); }
});

test('story setup: start with the hero, skip the genre, go out of order, move a page, close, reopen: all as it was (F2)', async () => {
  const novel = emptyNovel();
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  const file = path.join(novel, '.margin', 'inkwright', 'blueprint.json');
  const saved = () => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Set up my story (recommended)' }).click();
    const sheet = page.getByRole('dialog', { name: 'Story setup' });
    const rail = sheet.getByRole('navigation', { name: 'Setup steps' });
    const titles = () => rail.locator('li .link').evaluateAll(l => l.map(b => (b.textContent || '').replace(/^(✓|•|\d+\.) (Answered: |Suggested: )?/, '')));
    await expect(sheet.getByRole('button', { name: 'Nothing yet', exact: true })).toBeVisible();
    await page.screenshot({ path: 'test-results/story-setup-begin.png' });
    await sheet.getByRole('button', { name: 'A character', exact: true }).click();
    await expect(sheet.getByRole('heading', { name: 'Who is your hero?' })).toBeFocused();
    expect((await titles()).slice(0, 2)).toEqual(['Story setup', 'Your hero']);
    await expect(rail.getByRole('button', { name: 'Suggested: Your hero' })).toBeVisible();      // suggestions are no answer
    await sheet.getByRole('button', { name: 'Keep all' }).click();
    await expect(rail.getByRole('button', { name: 'Answered: Your hero' })).toBeVisible();

    // the genre can wait: Continue works without one, and it gets no tick; the pages that need one stay away
    await rail.getByRole('button', { name: /Genre and size/ }).click();
    await expect(sheet.locator('.setup-card', { hasText: 'Fits: ' }).first()).toBeVisible();     // what was kept speaks for some genres
    await page.screenshot({ path: 'test-results/story-setup-genre-fits.png' });
    await sheet.getByRole('button', { name: /^Continue to / }).click();
    await expect(sheet.getByRole('heading', { name: /What kind of story is it/ })).toHaveCount(0);
    await expect(rail.getByRole('button', { name: 'Answered: Genre and size' })).toHaveCount(0);
    await expect(rail.getByRole('button', { name: /Your System/ })).toHaveCount(0);

    // out of order, and in an order of one's own, by keyboard
    await rail.getByRole('button', { name: /Turns and ending/ }).click();
    await sheet.getByRole('button', { name: 'Keep all' }).click();
    await rail.getByRole('button', { name: 'Change the order' }).click();
    const before = await titles();
    await rail.getByRole('button', { name: 'Move Turns and ending up' }).focus();
    await page.keyboard.press('Enter');
    await expect(rail.getByRole('button', { name: 'Move Turns and ending up' })).toBeFocused();
    const order = await titles();
    expect(order.indexOf('Turns and ending')).toBe(before.indexOf('Turns and ending') - 1);
    await rail.getByRole('button', { name: 'Done moving' }).click();

    await page.evaluate(() => document.documentElement.classList.remove('mica'));
    await page.evaluate(AXE);
    const found = await page.evaluate(() => window.axe.run('.setup-rail', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
      .then(r => r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]?.target}`)));
    expect(found).toEqual([]);

    await expect.poll(() => saved().step).toBe('step.road');
    await expect.poll(() => (saved().order || []).length).toBeGreaterThan(20);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    const then = saved();
    expect(then.genres).toEqual([]);

    await page.getByRole('button', { name: 'Resume story setup' }).click();
    await expect(sheet.getByRole('heading', { name: 'What will readers talk about?' })).toBeVisible();
    expect(await titles()).toEqual(order);
    await expect(rail.getByRole('button', { name: 'Answered: Your hero' })).toBeVisible();
    await expect(rail.getByRole('button', { name: 'Answered: Turns and ending' })).toBeVisible();
    expect(saved().cards).toEqual(then.cards);

    // a genre chosen later brings its pages, and nobody is moved
    await rail.getByRole('button', { name: /Genre and size/ }).click();
    await sheet.locator('.setup-card', { has: page.locator('b', { hasText: /^LitRPG$/ }) }).click();
    await expect(rail.getByRole('button', { name: /Your System/ })).toBeVisible();
    await expect(sheet.getByRole('heading', { name: /What kind of story is it/ })).toBeVisible();
  } finally { await app.close(); }
});

test('story setup: a friendly heroine and a villain\'s story: the wizard sees the gap, and the arcs bring the early turn with the reason (F3)', async () => {
  const novel = emptyNovel();
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  const saved = () => JSON.parse(fs.readFileSync(path.join(novel, '.margin', 'inkwright', 'blueprint.json'), 'utf8'));
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Set up my story (recommended)' }).click();
    const sheet = page.getByRole('dialog', { name: 'Story setup' }), rail = sheet.getByRole('navigation', { name: 'Setup steps' });
    await sheet.getByRole('button', { name: 'A character', exact: true }).click();
    const change = sheet.locator('.person-change'), slot = (/** @type {string} */ name) => change.getByRole('region', { name, exact: true });

    // the start, from the library
    await slot('At the start').getByRole('button', { name: '+ Add' }).click();
    await slot('At the start').getByRole('button', { name: /^Friendly and bubbly/ }).click();
    await expect(change.getByRole('status')).toHaveCount(0);

    // a villain's story, chosen afterwards: the page sees what lies between
    await rail.getByRole('button', { name: /Genre and size/ }).click();
    await sheet.locator('.setup-card', { has: page.locator('b', { hasText: /^Villain or antihero lead$/ }) }).click();
    await rail.getByRole('button', { name: /Your hero/ }).click();
    await expect(change.getByRole('status')).toContainText('Friendly and bubbly at the start, but a villain’s story: a hard turn early on?');
    await change.scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'test-results/story-setup-change-gap.png' });
    await change.getByRole('button', { name: 'Yes', exact: true }).click();
    await expect(slot('At the end')).toContainText('Ruthless');
    await expect(change.getByRole('button', { name: 'Early' })).toHaveAttribute('aria-pressed', 'true');

    // the end in the author's own words, with the closest traits
    await slot('At the end').getByRole('button', { name: 'Choose' }).click();
    await slot('At the end').getByLabel('Your own: At the end').fill('The queen of ash');
    await slot('At the end').getByRole('button', { name: 'Add mine' }).click();
    await change.getByLabel('At the end: cruel to kind').fill('-2');
    await change.getByLabel('At the end: cold to warm').fill('-2');
    await expect(change).toContainText('That is a big change.');
    await page.screenshot({ path: 'test-results/story-setup-change.png' });

    await page.evaluate(() => document.documentElement.classList.remove('mica'));
    await page.evaluate(AXE);
    expect(await page.evaluate(() => window.axe.run('.person-change', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
      .then(r => r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]?.target}`)))).toEqual([]);

    await rail.getByRole('button', { name: /arcs/i }).click();
    const why = sheet.locator('.arc-item', { hasText: 'Suggested because the hero goes from friendly and bubbly to the queen of ash.' });
    await expect(why).toHaveCount(1);
    await why.getByRole('button', { name: /What happens/ }).click();
    await expect(why.getByRole('region', { name: /^How they change/ })).toContainText('Turns from friendly and bubbly to the queen of ash');
    await page.screenshot({ path: 'test-results/story-setup-change-arc.png' });
    await expect.poll(() => fs.existsSync(path.join(novel, '.margin', 'inkwright', 'blueprint.json')) && (saved().arcs || []).filter(a => a.why).length).toBe(1);
    expect(saved().changes.hero).toMatchObject({ when: 'early', end: [{ title: 'The queen of ash' }], taps: { end: { kind: -2, warm: -2 } } });

    // a hero who does not change is fine too
    await rail.getByRole('button', { name: /Your hero/ }).click();
    await change.getByRole('button', { name: 'They do not change' }).click();
    await expect(slot('At the end')).toHaveCount(0);
    await rail.getByRole('button', { name: /arcs/i }).click();
    await sheet.getByRole('button', { name: 'Suggest again' }).first().click();
    await expect(sheet.locator('.arc-item', { hasText: 'Suggested because' })).toHaveCount(0);
  } finally { await app.close(); }
});

test('story setup: cozy becomes grimdark: filled pages say that the story changed, and new suggestions leave the author\'s things alone (F4)', async () => {
  const novel = emptyNovel();
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Set up my story (recommended)' }).click();
    const sheet = page.getByRole('dialog', { name: 'Story setup' }), rail = sheet.getByRole('navigation', { name: 'Setup steps' });
    const genre = (/** @type {RegExp} */ name) => sheet.locator('.setup-card', { has: page.locator('b', { hasText: name }) }).first();
    await sheet.getByRole('button', { name: 'A genre', exact: true }).click();
    await genre(/^Cozy fantasy/).click();
    await rail.getByRole('button', { name: /World and rules/ }).click();
    await expect(sheet.locator('.idea.auto').first()).toBeVisible();
    // the author keeps one idea
    const mine = await sheet.locator('.idea.auto b').first().textContent();
    await sheet.getByRole('button', { name: `Keep “${mine}”` }).click();
    await rail.getByRole('button', { name: /Arcs/ }).click();
    await expect(sheet.locator('.arc-item').first()).toBeVisible();
    await expect(sheet.locator('.story-changed')).toHaveCount(0);

    await rail.getByRole('button', { name: /Genre and size/ }).click();
    await genre(/^Cozy fantasy/).click();
    await genre(/^Grimdark/).click();
    await expect(rail.getByRole('button', { name: 'Your story changed: World and rules' })).toBeVisible();
    await expect(rail.getByRole('button', { name: 'Your story changed: Arcs' })).toBeVisible();

    await rail.getByRole('button', { name: /World and rules/ }).click();
    const bar = sheet.locator('.story-changed');
    await expect(bar).toContainText('Your story changed. New suggestions? Grimdark is new, Cozy fantasy is gone.');
    await page.screenshot({ path: 'test-results/story-setup-changed.png' });
    const before = await sheet.locator('.idea.auto b').allTextContents();
    await bar.getByRole('button', { name: 'New suggestions' }).click();
    await expect(bar).toHaveCount(0);
    await expect(sheet.locator('.idea:not(.auto) b', { hasText: mine || '' })).toBeVisible();
    const after = await sheet.locator('.idea.auto b').allTextContents();
    expect(after.filter(t => before.includes(t))).toEqual([]);

    await rail.getByRole('button', { name: /Arcs/ }).click();
    const names = () => sheet.locator('.arc-item [data-focus="name"]').evaluateAll(l => l.map(i => /** @type {HTMLInputElement} */ (i).value));
    const [first] = await names();
    await sheet.getByRole('button', { name: `Keep ${first}`, exact: true }).click();
    await bar.getByRole('button', { name: 'New suggestions' }).click();
    await expect(bar).toHaveCount(0);
    expect(await names()).toContain(first);
    await expect(rail.getByRole('button', { name: /Your story changed/ })).toHaveCount(0);
  } finally { await app.close(); }
});

test('story setup: in a romantasy every arc moves the two people, and one is about them (F4)', async () => {
  const novel = emptyNovel();
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Set up my story (recommended)' }).click();
    const sheet = page.getByRole('dialog', { name: 'Story setup' }), rail = sheet.getByRole('navigation', { name: 'Setup steps' });
    await sheet.getByRole('button', { name: 'A genre', exact: true }).click();
    await sheet.locator('.setup-card', { has: page.locator('b', { hasText: /^Romantasy/ }) }).first().click();
    await rail.getByRole('button', { name: /Arcs/ }).click();
    await expect(sheet.locator('.arc-item').first()).toBeVisible();
    await expect(sheet.locator('.arc-item').last()).toBeVisible();
    await page.screenshot({ path: 'test-results/story-setup-romantasy.png' });
    const n = await sheet.locator('.arc-item').count();
    expect(n).toBeGreaterThanOrEqual(3);
    // swapping the step between the two gives another one of the same kind, and "Suggest again" keeps it
    await sheet.getByRole('button', { name: /^What happens… in/ }).first().click();
    const slot = sheet.getByRole('region', { name: 'What shifts between people' });
    await expect(slot.locator('.idea')).toHaveCount(1);
    const first = await slot.locator('.idea b').textContent();
    await sheet.locator('.arc-details').getByRole('button', { name: 'Suggest again' }).first().click();
    await expect(slot.locator('.idea b')).toHaveText(first || '');
    const file = path.join(novel, '.margin', 'inkwright', 'blueprint.json');
    await expect.poll(() => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).arcs.filter((/** @type {any} */ a) => a.parts?.bonds?.some((/** @type {any} */ b) => b.id?.startsWith('beats.'))).length : 0)).toBe(n);
  } finally { await app.close(); }
});

test('story setup: power may be free: open asks for no price, an answer brings the question and the steps along, and goes back (F5)', async () => {
  const novel = emptyNovel();
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  const file = path.join(novel, '.margin', 'inkwright', 'blueprint.json');
  const saved = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {});
  const paid = () => (saved().ladder?.tiers || []).filter((/** @type {any} */ t) => t.cost).length;
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Set up my story (recommended)' }).click();
    const sheet = page.getByRole('dialog', { name: 'Story setup' }), rail = sheet.getByRole('navigation', { name: 'Setup steps' });
    await sheet.getByRole('button', { name: 'A genre', exact: true }).click();
    await sheet.locator('.setup-card', { has: page.locator('b', { hasText: /^Progression fantasy/ }) }).first().click();
    await rail.getByRole('button', { name: /[Ll]adder/ }).click();
    const ask = sheet.getByRole('group', { name: 'Does power cost something here?' }), answer = (/** @type {string} */ name) => ask.getByRole('button', { name: new RegExp(`^${name}`) });
    await expect(ask.locator('[aria-pressed="true"]')).toHaveCount(0);
    await expect(sheet.getByText('What does using it cost?')).toHaveCount(0);
    await sheet.locator('.ladder-steps').getByRole('button', { name: /^Details of/ }).first().click();
    await expect(sheet.locator('.tier-more')).toBeVisible();
    await expect(sheet.locator('.tier-more').getByText(/cost/i)).toHaveCount(0);
    await expect.poll(() => (saved().ladder?.tiers || []).length).toBeGreaterThan(2);
    expect(paid()).toBe(0);

    await answer('Yes, always').click();
    await expect(answer('Yes, always')).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.getByText('What does using it cost?')).toBeVisible();
    await expect.poll(() => paid()).toBe(saved().ladder.tiers.length - 1);
    await page.screenshot({ path: 'test-results/story-setup-price.png' });

    await answer('No, power is simply good').click();
    await expect(sheet.getByText('What does using it cost?')).toHaveCount(0);
    await expect.poll(() => [saved().powerCost, paid()]).toEqual(['no', 0]);
    await page.evaluate(() => document.documentElement.classList.remove('mica'));
    await page.evaluate(AXE);
    expect(await page.evaluate(() => window.axe.run('.power-price', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
      .then(r => r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]?.target}`)))).toEqual([]);
    await page.screenshot({ path: 'test-results/story-setup-price-no.png' });
    await answer('No, power is simply good').click();       // a second click leaves it open again
    await expect.poll(() => 'powerCost' in saved()).toBe(false);
  } finally { await app.close(); }
});

test('story setup: the feel: one tap for a feel, bars that follow it, a bar of my own, and it is saved (F6)', async () => {
  const novel = emptyNovel();
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  const file = path.join(novel, '.margin', 'inkwright', 'blueprint.json');
  const saved = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {});
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Set up my story (recommended)' }).click();
    const sheet = page.getByRole('dialog', { name: 'Story setup' });
    await sheet.getByRole('button', { name: 'A feel', exact: true }).click();
    const slot = sheet.getByRole('region', { name: 'How should this story feel?' }), bars = sheet.getByRole('group', { name: 'Fine-tune the feel' });
    await expect(slot.locator('.idea')).toHaveCount(2);
    await expect(sheet.getByText('How does it feel to be in this story?')).toHaveCount(0);
    for (let i = 0; i < 2; i++) await slot.getByRole('button', { name: /^Take out/ }).first().click();
    await expect(slot.locator('.idea')).toHaveCount(0);
    await slot.getByRole('button', { name: /^(\+ Add|Choose|Add)/ }).first().click();
    await page.screenshot({ path: 'test-results/story-setup-feel-list.png' });
    await page.getByRole('button', { name: /Cozy slow burn/ }).first().click();
    await expect(slot.getByText('Cozy slow burn', { exact: true })).toBeVisible();
    await expect(bars.getByRole('slider', { name: 'Slow to Fast' })).toHaveValue('-2');
    await expect(bars.getByRole('button', { name: 'The characters' })).toHaveAttribute('aria-pressed', 'true');
    await bars.getByRole('slider', { name: 'Safe to Dangerous' }).focus();
    await page.keyboard.press('End');
    await expect(bars).toContainText('Very dangerous: anybody may die.');
    await expect.poll(() => saved().mood).toEqual({ danger: 2 });
    await page.evaluate(() => document.documentElement.classList.remove('mica'));
    await page.evaluate(AXE);
    expect(await page.evaluate(() => window.axe.run('.feel-bars', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
      .then(r => r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]?.target}`)))).toEqual([]);
    await bars.scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'test-results/story-setup-feel.png' });
  } finally { await app.close(); }
});
