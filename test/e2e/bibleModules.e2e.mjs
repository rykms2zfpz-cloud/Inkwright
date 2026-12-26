// Story Bible sections that follow the genre (ADR 171).
import { test, expect } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'node:module';
import { launch } from './app.mjs';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const axe = async (/** @type {any} */ page, /** @type {string} */ where) => {
  await page.evaluate(() => document.documentElement.classList.remove('mica'));
  await page.evaluate(AXE);
  const r = await page.evaluate((/** @type {string} */ w) => /** @type {any} */ (window).axe.run(w, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }), where);
  expect(r.violations.map((/** @type {any} */ v) => `${v.id}: ${v.nodes.map((/** @type {any} */ n) => n.target).join(', ')}`)).toEqual([]);
};
/** A new novel whose story setup is a cultivation story inside a novel the hero knows. */
async function setUp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-e2e-modules-'));
  fs.mkdirSync(path.join(dir, 'Chapters'), { recursive: true });
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950, reducedMotion: 'reduce' });
  const ask = (/** @type {string} */ name, /** @type {any[]} */ ...args) => page.evaluate(([n, a]) => /** @type {any} */ (window).inkwright.invoke(n, a), [name, args]);
  const fresh = (await ask('blueprint.get')).value.fresh;
  const saved = await ask('blueprint.save', { ...fresh, step: 'step.review', genres: [{ fromTemplate: { id: 'genre.cultivation', version: 1 }, role: 'primary' }],
    picks: [{ step: 'step.crossover', items: [{ fromTemplate: null, values: [{ key: 'crossover', value: 'story-world' }, { key: 'knowledge', value: 'canon' }] }] }] });
  expect(saved.ok).toBe(true);
  await page.reload();   // an empty novel opens on Plan, which has already looked for a setup
  return { app, page, dir, ask, stored: () => JSON.parse(fs.readFileSync(path.join(dir, '.margin/inkwright/bible-modules.json'), 'utf8')).modules };
}

test('the setup says what the Story Bible will contain; nothing is on before the author ticks it', async () => {
  const { app, page, dir, stored } = await setUp();
  try {
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.getByRole('button', { name: /^Resume/ }).click();
    const box = page.getByRole('dialog', { name: 'Story setup' }).getByRole('group', { name: 'Your Story Bible will contain' });
    const known = box.getByRole('checkbox', { name: /^Inside a story the hero knows/ }), cult = box.getByRole('checkbox', { name: /^Cultivation/ });
    await expect(known).not.toBeChecked();
    await expect(cult).not.toBeChecked();
    await expect(box.getByText('fits your story', { exact: true })).toHaveCount(2);
    expect(fs.existsSync(path.join(dir, '.margin/inkwright/bible-modules.json'))).toBe(false);
    await cult.click();
    await expect(cult).toBeChecked();
    await expect(box).toContainText('Pills, treasures and money (World rules)');
    await expect(box).not.toContainText('Dao, karma and face (World rules)');
    await box.getByRole('checkbox', { name: /^Ask for everything/ }).click();
    await expect(box).toContainText('Dao, karma and face (World rules)');
    await axe(page, '.bible-modules');
    await page.screenshot({ path: 'test-results/bible-modules-setup.png' });
    expect(stored()).toEqual([expect.objectContaining({ id: 'bible.cultivation', status: 'active', full: true })]);
    expect(fs.existsSync(path.join(dir, 'Story Bible.md'))).toBe(false);
  } finally { await app.close(); }
});

test('export: the ticked sections come as questions, are answered on the Plan page, and secrets are marked', async () => {
  const { app, page, dir, ask } = await setUp();
  const read = () => fs.readFileSync(path.join(dir, 'Story Bible.md'), 'utf8');
  try {
    for (const [id, role] of [['wren', 'protagonist'], ['tamsin', 'rival']]) expect((await ask('cast.save', { id, name: id === 'wren' ? 'Wren' : 'Tamsin', role, ancestry: [{ race: 'human', share: 1 }] })).ok).toBe(true);
    await page.locator('.nav').getByRole('button', { name: 'Cast', exact: true }).click();
    await page.locator('.cast').getByRole('button', { name: 'Export to Story Bible…' }).click();
    const box = page.getByRole('dialog', { name: 'Export to Story Bible' });
    await box.getByText('2 more fit your story').click();
    await box.getByRole('checkbox', { name: /^Inside a story the hero knows/ }).click();
    await expect(box.getByRole('group', { name: /^Death flags and bad ends/ })).toContainText('Secret: Bad end');
    await expect(box.getByRole('group', { name: /^Tamsin/ })).toContainText('Fate in the original');
    await expect(box.getByRole('group', { name: /^Wren/ })).not.toContainText('Fate in the original');
    await axe(page, '.bible-export');
    await page.screenshot({ path: 'test-results/bible-modules-export.png' });
    expect(fs.existsSync(path.join(dir, 'Story Bible.md'))).toBe(false);
    await box.getByRole('button', { name: /^Export \d+ parts/ }).click();
    await box.getByRole('button', { name: 'Show the list' }).click();
    const list = page.locator('.bible-gaps'), flag = list.getByRole('button', { name: 'Write it: Death flags and bad ends: Bad end' }), field = list.getByLabel('Your answer: Death flags and bad ends: Bad end');
    await flag.click();
    await field.fill('The ball: she is accused.');
    await list.getByRole('button', { name: 'Put it in and write another' }).click();
    await expect(field).toHaveValue('');
    await field.fill('The ferry sinks.');
    await axe(page, '.bible-gaps');
    await page.screenshot({ path: 'test-results/bible-modules-gaps.png' });
    await list.getByRole('button', { name: 'Put it in the Story Bible' }).click();
    await expect(flag).toHaveCount(0);
    expect(read()).toContain('- **Secret:** Bad end: The ball: she is accused.\n- **Secret:** Bad end: The ferry sinks.');

    // off: it rests, nothing is lost; on: it is awake again (ADR 171, step 5)
    await page.locator('.nav').getByRole('button', { name: 'Cast', exact: true }).click();
    await page.locator('.cast').getByRole('button', { name: 'Export to Story Bible…' }).click();
    await box.getByText('Sections for your genre').click();
    const known = box.getByRole('checkbox', { name: /^Inside a story the hero knows/ }), before = read();
    await known.click();
    await expect(box).toContainText('What you wrote is still in your Story Bible, but no AI reads it.');
    expect(read()).toMatch(/### Death flags and bad ends \(resting\)\n- \*\*Secret:\*\* Bad end: The ball/);
    await axe(page, '.bible-export');
    await page.screenshot({ path: 'test-results/bible-modules-rest.png' });
    await known.click();
    await expect(known).toBeChecked();
    expect(read()).toBe(before);
  } finally { await app.close(); }
});

test('the Plan page reminds of sections that are chosen but not in the Story Bible yet', async () => {
  const { app, page, ask } = await setUp();
  try {
    await ask('bible.module', 'bible.cultivation', { on: true });
    expect((await ask('plan.start', { spark: 'A lamplighter climbs to heaven.', blueprint: true })).ok).toBe(true);
    await page.reload();
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    const note = page.locator('.planner .card', { hasText: 'You chose extra sections' });
    await expect(note).toContainText('Cultivation');
    await axe(page, '.planner .conversation');
    await note.getByRole('button', { name: 'Add them…' }).click();
    const box = page.getByRole('dialog', { name: 'Export to Story Bible' });
    await expect(box.getByRole('group', { name: /^Breakthroughs and tribulations/ })).toBeVisible();
    await box.getByRole('button', { name: /^Export/ }).last().click();
    await box.getByRole('button', { name: 'Close', exact: true }).last().click();
    await expect(note).toHaveCount(0);
  } finally { await app.close(); }
});

test('a section of the author’s own, made and exported', async () => {
  const { app, page, dir } = await setUp();
  try {
    await page.locator('.nav').getByRole('button', { name: 'Cast', exact: true }).click();
    await page.locator('.cast').getByRole('button', { name: 'Export to Story Bible…' }).click();
    const box = page.getByRole('dialog', { name: 'Export to Story Bible' });
    await box.getByText('2 more fit your story').click();
    await box.getByRole('button', { name: 'Make your own section…' }).click();
    const form = box.getByRole('group', { name: 'Your own section' });
    await form.getByRole('button', { name: 'Save the section' }).click();
    await expect(form.getByRole('alert')).toContainText('Give your section a name.');
    await form.getByLabel('Name of the section').fill('The city’s moods');
    await form.getByLabel('What is it called?').fill('Mood');
    await form.getByLabel('What should it say?').fill('how does the city feel?');
    await axe(page, '.bible-export');
    await page.screenshot({ path: 'test-results/bible-modules-own.png' });
    await form.getByRole('button', { name: 'Save the section' }).click();
    await box.getByRole('checkbox', { name: /^The city’s moods/ }).click();
    await box.getByRole('button', { name: 'Export one part' }).click();
    await expect(box).toContainText('up to date');
    expect(fs.readFileSync(path.join(dir, 'Story Bible.md'), 'utf8')).toMatch(/## 17\. Genre and trope notes\n\n### The city’s moods\n- \*\*To fill:\*\* Mood: how does the city feel\?/);
  } finally { await app.close(); }
});

test('after a chapter: what changed waits, a mistake is shown, and the author’s own word counts from its chapter on', async () => {
  const { app, page, dir, ask } = await setUp();
  const file = path.join(dir, '.margin/inkwright/continuity.json'), diffs = () => JSON.parse(fs.readFileSync(file, 'utf8')).diffs;
  try {
    for (const i of [1, 2, 3]) fs.writeFileSync(path.join(dir, 'Chapters', `00${i} - C${i}.md`), `# C${i}\n\nTamsin put down her cup. The pill cost four hundred stones.\n`);
    fs.writeFileSync(path.join(dir, 'Story Bible.md'), '# Bible\n\n## 3. Characters\n\n### Wren\n- **Role:** protagonist\n\n### Tamsin\n- **Role:** knight\n\n## 17. Genre and trope notes\n\n### Death flags and bad ends\n- **Secret:** Bad end: The ball: she is accused\n');
    for (const id of ['bible.known-world', 'bible.cultivation']) expect((await ask('bible.module', id, { on: true })).ok).toBe(true);
    // what the AI's answer leaves behind (test/moduleCheck.test.mjs covers the call itself)
    const base = { field: 'x', entityId: null, chapter: 3, change: null, evidenceQuote: 'Tamsin put down her cup.', evidenceFound: true, status: 'pending' };
    const rows = (await ask('sections.state')).value.rows, id = (/** @type {string} */ label) => rows.find((/** @type {any} */ r) => r.label.startsWith(label)).key.split('|')[0];
    fs.writeFileSync(file, JSON.stringify({ version: 2, main: null, entities: {}, rules: { stats: {} }, days: {}, snapshots: {},
      diffs: [{ ...base, id: 'a', fieldId: id('Tamsin: Knows'), newEntity: 'Tamsin', from: 'no', to: 'suspects' }, { ...base, id: 'b', fieldId: id('Bad end'), about: 'The ball', secret: true, from: 'still possible', to: 'avoided' }],
      sections: { 3: [{ id: 'p', check: 'cult.check-price', message: 'A pill cost thirty before.', quote: 'The pill cost four hundred stones.' }] } }));
    await page.reload();
    await page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    await page.getByRole('button', { name: 'Write next' }).click();
    const box = page.locator('[data-tour="continuity"]');
    await expect(box).toContainText('3 to check');
    await expect(box).toContainText('A pill cost thirty before.');
    await box.getByLabel('Correct value for Tamsin: Knows who the hero really is').selectOption('yes');
    await box.getByText(/^Your genre sections/).click();
    await axe(page, '[data-tour="continuity"]');
    await page.screenshot({ path: 'test-results/bible-modules-continuity.png' });
    await box.locator('.cont-diff', { hasText: 'Tamsin: Knows' }).getByRole('button', { name: 'Approve' }).click();
    await expect(box).toContainText('2 to check');
    await box.getByRole('button', { name: /^Fine as it is/ }).click();
    await expect(box).toContainText('1 to check');
    const state = box.locator('.section-state'), knows = state.getByRole('row', { name: /Tamsin: Knows/ });
    await expect(knows).toContainText('yes since ch 3');
    await state.getByLabel('How things stand after chapter').fill('2');
    await expect(knows).toContainText('no');
    await expect(knows).not.toContainText('since');
    await knows.getByRole('button', { name: /^Change/ }).click();
    await state.getByLabel('Now').selectOption('suspects');
    await axe(page, '.section-state');
    await state.getByRole('button', { name: 'Save' }).click();
    await expect(knows).toContainText('suspects since ch 2');
    expect(diffs().map((/** @type {any} */ d) => [d.chapter, d.to, d.status])).toEqual([[3, 'yes', 'approved'], [3, 'avoided', 'pending'], [2, 'suspects', 'approved']]);
  } finally { await app.close(); }
});
