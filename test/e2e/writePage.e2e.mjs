// The Write page (author's list of 23 December 2026): reference files stay in sight next to a long book, and several chapters start from one button.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';
import { fakeOllama } from '../fakes/ollama.mjs';

const text = 'The lantern swung over the quiet harbour while Mara counted boats. '.repeat(300);

test('reference files are in sight with forty chapters and a long text, and stay open once opened', async () => {
  const novel = tempNovel();
  for (let i = 4; i <= 40; i++) fs.writeFileSync(path.join(novel, 'Chapters', `${String(i).padStart(2, '0')} C${i}.md`), `# C${i}\n\n${text}\n`);
  for (let i = 1; i <= 30; i++) fs.writeFileSync(path.join(novel, `Place ${i}.md`), `# Place ${i}\n\nA quiet bay.\n`);
  const one = await launch({ novel, width: 1500, height: 900 });
  const inView = async page => { const b = await page.locator('.refs > summary').boundingBox(); return !!b && b.y > 0 && b.y + b.height < 880; };
  try {
    const { page } = one;
    await page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    await expect(page.locator('.file-list .file')).toHaveCount(40);
    expect(await inView(page)).toBe(true);
    await page.locator('.refs > summary').click();
    await page.locator('.refs').getByText('Place 30', { exact: true }).click();
    await expect(page.locator('.prose')).toContainText('A quiet bay.');
    await page.locator('.file-list .file').nth(20).click();
    await expect(page.locator('.prose')).toContainText('The lantern swung');
    expect(await inView(page)).toBe(true);
    if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'refs.png') });
  } finally { await one.app.close(); }
  const two = await launch({ userData: one.userData, novel, width: 1500, height: 900 });
  try {
    await two.page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    await expect(two.page.locator('.refs')).toHaveAttribute('open', '');
  } finally { await two.app.close(); }
});

test('"Write 2 chapters" lets the local writer draft them one after the other', async () => {
  const plan = n => ({ title: `Night ${n}`, scenes: [{ summary: `Scene of night ${n}.`, cast: ['Mara'], mature: 'none', words: 2800, beats: [{ goal: 'one', words: 700 }, { goal: 'two', words: 700 }, { goal: 'three', words: 700 }, { goal: 'four', words: 700 }] }] });
  const ollama = await fakeOllama({ plan, beat: n => `Beat number ${n}. ${'The lamp burned on over the water. '.repeat(70)}`.trim(), beatMs: 10 });
  const novel = tempNovel();
  fs.writeFileSync(path.join(novel, 'Story Bible.md'), '# Story Bible\n\n## Mara\nAge: 30.\n');
  const { app, page } = await launch({ novel, width: 1500, height: 1000, settings: { backend: 'ollama', ollamaHost: ollama.host, ollamaModel: 'fake-writer:12b', helperModel: '' } });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    const side = page.locator('.side');
    await expect(side.getByRole('button', { name: 'Write 3 chapters' })).toBeVisible();
    await side.getByLabel('How many chapters to write').fill('2');
    await side.getByLabel('Note for this chapter (optional)').fill('Keep it calm.');
    await side.getByRole('button', { name: 'Write 2 chapters' }).click();
    await expect(side.locator('.local-draft .row', { hasText: 'Draft:' })).toHaveCount(2, { timeout: 30000 });
    expect(JSON.parse(fs.readFileSync(path.join(novel, '.margin', 'inkwright', 'overnight.json'), 'utf8'))).toMatchObject({ status: 'done', chapters: 2, note: 'Keep it calm.' });
  } finally { await app.close(); await ollama.close(); }
});

test('a chapter deleted right after typing stays deleted, with the last words in the deleted copy', async () => {
  const novel = tempNovel();
  const { app, page } = await launch({ novel, width: 1500, height: 900 });
  try {
    await page.locator('.files .file', { hasText: 'Arrival' }).first().click();
    await expect(page.locator('.tiptap')).toBeVisible();
    await page.locator('.tiptap').click(); await page.keyboard.press('Control+End'); await page.keyboard.type(' The last words.');
    await page.evaluate(() => { window.confirm = () => true; });
    const row = page.locator('.file-row', { hasText: 'Arrival' }); await row.hover();
    await row.getByTitle('Remove').click();
    await expect(row).toHaveCount(0);
    await page.waitForTimeout(1600);   // the save that used to bring the chapter back
    const list = (/** @type {string} */ d) => (fs.existsSync(path.join(novel, d)) ? fs.readdirSync(path.join(novel, d)) : []);
    expect(list('Chapters').filter(n => /Arrival/.test(n))).toEqual([]);
    const gone = list('Reference Material/Deleted');
    expect(gone).toHaveLength(1);
    expect(fs.readFileSync(path.join(novel, 'Reference Material/Deleted', gone[0]), 'utf8')).toContain('The last words.');
  } finally { await app.close(); }
});
