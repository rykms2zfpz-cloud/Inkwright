// The Skills tab of a character sheet (Builders M14 item 10, ADR 075).
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'node:module';
import { launch, tempNovel } from './app.mjs';
import { fakeOllama } from '../fakes/ollama.mjs';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

test('skills: from the power system to a sheet with a chapter range, plus one of the author’s own', async () => {
  const dir = tempNovel();
  fs.mkdirSync(path.join(dir, '.margin', 'inkwright'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.margin', 'inkwright', 'outline.json'), JSON.stringify({ version: 2, story: { summary: 'A lamplighter.' }, arcs: [{ name: 'The first lamp', from: 1, to: 1, summary: '' }, { name: 'The long night', from: 2, to: 12, summary: '' }], chapters: [] }));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950 });
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });   // else the accessibility check can catch a button half way through its colour change
    const nav = page.locator('.nav');
    await nav.getByRole('button', { name: 'Cast', exact: true }).click();
    const view = page.locator('.cast');
    await view.getByRole('button', { name: 'New character' }).click();
    await view.getByLabel('Name of the new character').fill('Wren');
    await view.getByLabel('Name of the new character').press('Enter');
    await view.getByRole('button', { name: 'Save', exact: true }).click();
    await view.getByRole('tab', { name: 'Skills' }).click();
    await view.getByRole('button', { name: 'Choose one' }).click();   // no power system yet: this leads there
    await page.locator('.powers').getByRole('button', { name: /^Cultivation/ }).click();
    await page.locator('.powers').getByRole('button', { name: 'Start with Cultivation' }).click();
    await expect(page.locator('.powers').getByRole('tab', { name: /^Ranks/ })).toBeVisible();

    await nav.getByRole('button', { name: 'Cast', exact: true }).click();
    await view.locator('.cast-list').getByRole('button', { name: 'Wren' }).click();
    await view.getByRole('tab', { name: 'Skills' }).click();
    await view.getByLabel('Search skills').fill('qi blade');
    await view.getByRole('button', { name: 'Add Qi Blade' }).click();
    const qi = view.getByRole('group', { name: 'Qi Blade', exact: true });
    await qi.getByLabel('Status').selectOption('planned');
    await qi.getByLabel('From chapter').fill('2');
    await expect(qi).toContainText('Chapter 2 is written');
    await qi.getByLabel('Until chapter').fill('1');
    await expect(qi).toContainText('ends before it begins');
    await qi.getByLabel('Until chapter').fill('9');

    await view.getByRole('button', { name: 'New skill of your own…' }).click();
    await view.getByLabel('Skill name').fill('Lamplight Step');
    await view.getByLabel('Needs rank').selectOption('body-tempering');
    await view.getByLabel('Skills it needs first: add').selectOption('qi-blade');
    await page.screenshot({ path: 'test-results/skills.png' });
    await page.evaluate(AXE);
    const r = await page.evaluate(() => /** @type {any} */ (window).axe.run('.cast', { runOnly: ['wcag2a', 'wcag2aa'] }));
    expect(r.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(', ')}`)).toEqual([]);
    await view.getByRole('button', { name: 'Save skill' }).click();
    await expect(view.getByRole('group', { name: 'Lamplight Step' })).toBeVisible();
    const check = async () => { const x = await page.evaluate(() => /** @type {any} */ (window).axe.run('.cast', { runOnly: ['wcag2a', 'wcag2aa'] })); expect(x.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(', ')}`)).toEqual([]); };
    await view.getByRole('button', { name: 'Tree', exact: true }).click();
    const tree = view.locator('.skill-flow');
    await expect(tree.getByRole('button', { name: 'Lamplight Step · Known' })).toBeInViewport();
    await tree.getByRole('button', { name: 'Sword Intent' }).click();
    await page.screenshot({ path: 'test-results/skill-tree.png' });
    await check();
    // what if (ADR 160): tried in a copy, then one of the changes goes into the sheet
    await view.getByRole('button', { name: 'What if…' }).click();
    const trial = view.getByRole('region', { name: 'What if' });
    await expect(trial).toContainText('Knows now: 1');
    await view.getByRole('button', { name: 'Try it', exact: true }).click();
    await expect(trial).toContainText('Knows now: 2 (+1)');
    await tree.getByRole('button', { name: 'Lamplight Step · Known' }).click();
    await view.getByRole('button', { name: 'Try without it' }).click();
    await expect(trial).toContainText('Knows now: 1');
    await trial.getByRole('button', { name: 'Suggest as change…' }).click();
    await trial.getByRole('checkbox', { name: /Lamplight Step/ }).uncheck();
    await view.getByLabel('Colour by use').check();
    await expect(tree.getByRole('button', { name: /Qi Blade.*never named/ })).toBeVisible();
    await page.screenshot({ path: 'test-results/skill-what-if.png' });
    await check();
    await trial.getByRole('button', { name: 'Stop trying' }).click();
    await expect(tree.getByRole('button', { name: /^Lamplight Step · Known/ })).toBeVisible();
    await view.getByLabel('Colour by use').uncheck();
    await tree.getByRole('button', { name: 'Sword Intent' }).click();
    await view.getByRole('button', { name: 'Plan it' }).click();
    await expect(tree.getByRole('button', { name: 'Sword Intent · Planned' })).toBeVisible();
    await view.getByRole('button', { name: 'Timeline', exact: true }).click();
    await expect(view.locator('li.strip').filter({ hasText: 'Qi Blade' })).toContainText('Planned, chapters 2 to 9');
    await expect(view.locator('li.strip').filter({ hasText: 'Sword Intent' })).toContainText('Planned, no chapter yet');
    await expect(view.getByRole('region', { name: 'Growth by arc' })).toContainText('The long night (chapters 2 to 12): Qi Blade');
    await page.screenshot({ path: 'test-results/skill-timeline.png' });
    await check();
    await view.getByRole('button', { name: 'List', exact: true }).click();
    await view.getByRole('button', { name: 'Remove Sword Intent' }).click();
    await view.getByRole('button', { name: 'Save', exact: true }).click();
    const sheet = path.join(dir, '.margin', 'inkwright', 'cast', 'wren.json');
    await expect.poll(() => JSON.parse(fs.readFileSync(sheet, 'utf8')).skills).toEqual([
      { skill: 'qi-blade', status: 'planned', fromChapter: 2, untilChapter: 9 }, { skill: 'own-lamplight-step', status: 'known' }]);
    const own = JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'inkwright', 'powers', 'skills.json'), 'utf8'));
    expect(own.skills).toMatchObject([{ id: 'own-lamplight-step', rank: 'body-tempering', prerequisites: { skills: ['qi-blade'] } }]);
  } finally { await app.close(); }
});

test('skills: a suggestion is planned for a chapter; the Continuity box notices when it is used before', async () => {
  const ollama = await fakeOllama({ plan: () => ({ cards: [{ skill: 'qi-blade', why: 'It turns her lamp hook into a weapon.', chapter: 6, risk: 'Fights could get too easy.' }, { skill: 'sword-domain', why: 'Far above her.', risk: '' }] }) });
  const dir = tempNovel(), cast = path.join(dir, '.margin', 'inkwright', 'cast');
  fs.mkdirSync(cast, { recursive: true });
  fs.writeFileSync(path.join(cast, 'wren.json'), JSON.stringify({ schemaVersion: 1, id: 'wren', name: 'Wren', ancestry: [{ race: 'human', share: 1 }] }));
  const chapter = fs.readdirSync(path.join(dir, 'Chapters')).filter(f => f.endsWith('.md')).sort()[0];
  fs.appendFileSync(path.join(dir, 'Chapters', chapter), '\n\nWren raised the lamp hook and let Qi Blade run along the iron.\n');
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950, settings: { backend: 'ollama', ollamaHost: ollama.host, ollamaModel: 'fake-writer:12b' } });
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const nav = page.locator('.nav'), view = page.locator('.cast');
    await nav.getByRole('button', { name: 'Power system', exact: true }).click();
    await page.locator('.powers').getByRole('button', { name: /^Cultivation/ }).click();
    await page.locator('.powers').getByRole('button', { name: 'Start with Cultivation' }).click();
    await expect(page.locator('.powers').getByRole('tab', { name: /^Ranks/ })).toBeVisible();
    await nav.getByRole('button', { name: 'Cast', exact: true }).click();
    await view.locator('.cast-list').getByRole('button', { name: 'Wren' }).click();
    await view.getByRole('tab', { name: 'Skills' }).click();
    await view.getByRole('button', { name: 'Suggest skills…' }).click();
    const box = view.getByRole('region', { name: 'Suggest skills' });
    await expect(box).toContainText('Choose Wren\'s rank above first');
    await view.getByLabel('Rank now').selectOption('qi-condensation');
    await box.getByLabel('Who chooses').selectOption('fake-writer:12b');
    await box.getByRole('button', { name: 'Suggest', exact: true }).click();
    const cards = box.getByRole('listitem');
    await expect(page.locator('body')).toContainText('Choosing skills');
    await expect(cards).toHaveCount(1, { timeout: 20000 });   // the one above her rank is not shown
    await page.screenshot({ path: 'test-results/skill-advice.png' });
    await page.evaluate(AXE);
    const r = await page.evaluate(() => /** @type {any} */ (window).axe.run('.cast', { runOnly: ['wcag2a', 'wcag2aa'] }));
    expect(r.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(', ')}`)).toEqual([]);
    await cards.getByRole('button', { name: 'Plan it for chapter 6' }).click();
    await expect(cards).toContainText('on the sheet');
    await view.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(cast, 'wren.json'), 'utf8')).skills).toEqual([{ skill: 'qi-blade', status: 'planned', fromChapter: 6 }]);

    const issues = await page.evaluate(rel => /** @type {any} */ (window).inkwright.invoke('continuity.check', [rel, false]), `Chapters/${chapter}`);
    expect(issues.value.issues.map(i => i.message)).toContain('Wren seems to use Qi Blade here, but gets it in chapter 6 (Cast, Skills).');
  } finally { await app.close(); await ollama.close(); }
});

test('skills: resting on a skill says what is missing and what it opens; two chapters and two people side by side', async () => {
  const dir = tempNovel(), data = path.join(dir, '.margin', 'inkwright'), sheet = (/** @type {string} */ name, more = {}) => ({ schemaVersion: 1, id: name.toLowerCase(), name, ancestry: [{ race: 'human', share: 1 }], ...more });
  fs.mkdirSync(path.join(data, 'cast'), { recursive: true }); fs.mkdirSync(path.join(data, 'powers'), { recursive: true });
  const skill = (/** @type {string} */ id, /** @type {string} */ name, /** @type {string[]} */ skills = [], stats = {}) => ({ id, name, effect: `${name} does something.`, limits: [], evolvesInto: [], prerequisites: { stats, traits: [], skills } });
  fs.writeFileSync(path.join(data, 'powers', 'skills.json'), JSON.stringify({ schemaVersion: 1, skills: [skill('own-lamp-hook', 'Lamp Hook'), skill('own-tide-step', 'Tide Step', ['own-lamp-hook']), skill('own-deep-light', 'Deep Light', ['own-tide-step'], { INT: 30 })] }));
  fs.writeFileSync(path.join(data, 'cast', 'wren.json'), JSON.stringify(sheet('Wren', { skills: [{ skill: 'own-lamp-hook', status: 'known', fromChapter: 2 }] })));
  fs.writeFileSync(path.join(data, 'cast', 'tom.json'), JSON.stringify(sheet('Tom', { statsBase: { STR: 5 } })));
  fs.writeFileSync(path.join(dir, '.margin', 'ledger.json'), JSON.stringify({ current: { Wren: { Strength: 18 } }, perChapter: [{ chapter: 'Chapter 2', changes: 'Wren Strength +8' }] }));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950 });
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('.nav').getByRole('button', { name: 'Cast', exact: true }).click();
    const view = page.locator('.cast');
    await view.locator('.cast-list').getByRole('button', { name: 'Wren' }).click();
    await view.getByRole('tab', { name: 'Skills' }).click();
    await view.getByRole('button', { name: 'Tree', exact: true }).click();
    const node = (/** @type {string} */ name) => view.locator('.skill-flow').getByRole('button', { name }), card = view.locator('.skill-card');
    await node('Tide Step').hover();
    await expect(card).toContainText('Wren could learn it now.');
    await expect(card).toContainText('Opens the way to: Deep Light');
    await expect(view.locator('.skill-node.leads')).toHaveText('Deep Light');
    await page.screenshot({ path: 'test-results/skill-card.png' });
    await view.getByRole('tab', { name: 'Skills' }).hover();
    await expect(card).toBeHidden();
    await node('Deep Light').focus();   // the same with the keyboard
    await expect(card).toContainText('Too early for Wren.');
    await expect(card).toContainText('Needs INT 30; Wren has 10. Needs Tide Step first.');
    await node('Deep Light').click();
    await expect(view.getByRole('region', { name: 'Deep Light' })).toContainText('Too early for Wren.');
    await expect(card).toBeHidden();
    await view.getByRole('region', { name: 'Deep Light' }).getByRole('button', { name: 'Tide Step' }).last().click();   // a skill named on a card is a door (ADR 152)
    await expect(view.getByRole('region', { name: 'Tide Step' })).toContainText('Opens the way to: Deep Light');

    await view.getByRole('tab', { name: 'Stats' }).click();
    await view.getByRole('button', { name: 'Compare…' }).click();
    const box = view.getByRole('region', { name: 'Compare' });
    await expect(box.locator('[data-stat="STR"]')).toHaveText('Strength1018+8');
    await expect(box).toContainText('Skills only Wren, nowLamp Hook');
    await box.getByLabel('Right side: who').selectOption('Tom');
    await box.getByLabel('Left side: chapter').fill('3');
    await expect(box.locator('[data-stat="STR"]')).toHaveText('Strength1815−3');
    await expect(box).toContainText('Skills only Wren, chapter 3Lamp Hook');
    await page.screenshot({ path: 'test-results/cast-compare.png' });
    await page.evaluate(AXE);
    const r = await page.evaluate(() => /** @type {any} */ (window).axe.run('.cast', { runOnly: ['wcag2a', 'wcag2aa'] }));
    expect(r.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(', ')}`)).toEqual([]);
    await box.getByRole('button', { name: 'Close the comparison' }).click();
    await expect(box).toHaveCount(0);
  } finally { await app.close(); }
});
