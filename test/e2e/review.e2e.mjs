// M4 step 4: the author reviews a staged local-writer draft and puts the accepted parts into a new chapter.
// The draft is placed in the throwaway novel before start (no AI runs here).
import { test, expect } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'node:module';
import { launch, tempNovel } from './app.mjs';

function stagedNovel() {
  const dir = tempNovel();
  const staging = path.join(dir, '.margin', 'inkwright', 'staging');
  fs.mkdirSync(staging, { recursive: true });
  const beat = (id, text, mature) => ({ id, goal: `goal ${id}`, text, words: text.split(' ').length, model: 'nemo:12b', provenance: 'ai-generated', decision: 'pending', mature });
  fs.writeFileSync(path.join(staging, '2026-12-06-abcd1234.json'), JSON.stringify({
    version: 1, id: '2026-12-06-abcd1234', status: 'open', created: '2026-12-06T10:00:00Z', title: 'Lamp Room', model: 'nemo:12b', swaps: [{ role: 'writer', model: 'nemo:12b', ms: 4200 }],
    scenes: [
      { summary: 'Mara questions Teo.', mature: 'none', cast: ['Mara'], beats: [beat('s1b1', 'Mara found the wound under his sleeve.'), beat('s1b2', ' Teo lied about the knife.')] },
      { summary: 'The cutter arrives.', mature: 'violence', cast: ['Mara'], beats: [beat('s2b1', 'Lights moved on the black water.')] },
    ],
  }));
  return dir;
}

test('review a draft: decide every part, then only accepted parts land in a new chapter', async () => {
  const dir = stagedNovel();
  const { app, page } = await launch({ novel: dir, width: 1600, height: 1000 });
  try {
    await page.locator('.files .file', { hasText: 'Arrival' }).first().click();
    await page.getByRole('button', { name: 'Write next' }).click();
    await expect(page.locator('[data-tour="local-draft"]')).toContainText('Lamp Room');
    await page.locator('[data-tour="local-draft"]').getByRole('button', { name: 'Review' }).click();

    const dlg = page.getByRole('dialog', { name: /Review draft Lamp Room/ });
    await expect(dlg).toContainText('writer 4.2 s');
    const land = dlg.getByRole('button', { name: 'Put into a new chapter' });
    await expect(land).toBeDisabled();                       // nothing decided yet

    await dlg.getByRole('button', { name: 'Accept all' }).click();
    await dlg.locator('.draft-beat', { hasText: 'Teo lied' }).getByRole('button', { name: 'Reject' }).click();
    await expect(dlg.locator('.draft-beat.rejected')).toHaveCount(1);
    await expect(land).toBeEnabled();
    expect(fs.readdirSync(path.join(dir, 'Chapters'))).toHaveLength(3);   // still nothing written
    await page.waitForTimeout(300);   // let the button colour transition finish before the screenshot
    await page.screenshot({ path: 'test-results/draft-review.png' });

    await land.click();
    await expect(dlg).toHaveCount(0);
    const files = fs.readdirSync(path.join(dir, 'Chapters'));
    expect(files).toHaveLength(4);
    const added = files.find(f => /Lamp Room/.test(f));
    expect(fs.readFileSync(path.join(dir, 'Chapters', added), 'utf8')).toBe('# Lamp Room\n\nMara found the wound under his sleeve.\n\n* * *\n\nLights moved on the black water.\n');
    await expect(page.locator('[data-tour="local-draft"]')).not.toContainText('Lamp Room');

    // Provenance: the landed chapter is AI text, the three old chapters are the author's.
    await page.locator('.nav button', { hasText: 'Publish' }).first().click();
    await page.getByRole('button', { name: 'AI disclosure' }).click();
    const card = page.locator('[data-tour="ai-disclosure"]');
    await expect(card.locator('tr', { hasText: 'Lamp Room' })).toContainText('100%');
    await expect(card.locator('tr', { hasText: 'Arrival' })).toContainText('0%');
    await expect(card).toContainText('KDP:');
    await expect(card).toContainText('3 of 4 chapters are estimates');   // written before Inkwright saw them (ADR 131)
    await page.waitForTimeout(200);
    await page.screenshot({ path: 'test-results/ai-disclosure.png' });
  } finally { await app.close(); }
});

test('Why this example? shows what the writer saw for a scene, and hides a passage for later scenes', async () => {
  const require = createRequire(import.meta.url);
  const sv = require('../../electron/library/service.cjs');
  const dir = stagedNovel();
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-e2e-profile-'));
  fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ onboarded: true, autoUpdate: false, tourHint: false, startPage: 'write', novelsFolder: path.join(userData, 'Novels'), recent: [dir] }));
  sv.using(userData, s => s.addBook({ sha256: 'a'.repeat(64), title: 'The Sand Bell', author: 'Test Author', words: 900, chapters: 1 },
    [{ chapter: 1, position: 'whole', words: 900, dialogue: 0, adult: false, prose: 0.9, text: Array.from({ length: 40 }, (_, i) => `She found the wound by lamplight and asked him about the knife, and bell ${i} rang over the sand.`).join('\n\n') }]));
  const [{ text: _t, ...ref }] = sv.forDraft(userData, { writerBackend: 'ollama', ollamaHost: 'http://127.0.0.1:11434', ollamaModel: 'nemo:12b', referenceTokens: 700 })
    .forScene({ text: 'Mara finds the wound and asks about the knife.', names: ['Mara'], adult: false });
  const file = path.join(dir, '.margin', 'inkwright', 'staging', '2026-12-06-abcd1234.json');
  const draft = JSON.parse(fs.readFileSync(file, 'utf8'));
  draft.scenes[0].references = [ref, { ...ref, id: 999, title: 'A Lost Book' }];
  fs.writeFileSync(file, JSON.stringify(draft));

  const { app, page } = await launch({ novel: dir, userData, width: 1600, height: 1000 });
  try {
    await page.locator('.files .file', { hasText: 'Arrival' }).first().click();
    await page.getByRole('button', { name: 'Write next' }).click();
    await page.locator('[data-tour="local-draft"]').getByRole('button', { name: 'Review' }).click();
    const dlg = page.getByRole('dialog', { name: /Review draft Lamp Room/ });
    await expect(dlg.getByText('Why this example?')).toHaveCount(1);   // scene 2 was written without any
    await dlg.getByText('Why this example? The writer saw 2 passages from your books').click();
    const one = dlg.getByRole('article', { name: 'Example from The Sand Bell' });
    await expect(one).toContainText('matches: ');
    await expect(one).toContainText('She found the wound by lamplight');
    const lost = dlg.getByRole('article', { name: 'Example from A Lost Book' });
    await expect(lost).toContainText('no longer in your reference books');
    await expect(lost.getByRole('button')).toHaveCount(0);
    if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'why-example.png') });
    await one.getByRole('button', { name: 'Never use this passage' }).click();
    await expect(one).toContainText('Hidden: later scenes won’t get it.');
    expect(sv.using(userData, s => s.search(['wound']))).toHaveLength(0);
    await one.getByRole('button', { name: 'Use it again' }).click();
    await expect(one).not.toContainText('Hidden:');
    expect(sv.using(userData, s => s.search(['wound']))).toHaveLength(1);
  } finally { await app.close(); }
});

test('a draft lands while another task is running; its private summary waits for that task', async () => {
  const dir = stagedNovel();
  const { app, page } = await launch({ novel: dir, width: 1600, height: 1000 });
  try {
    await app.evaluate(() => { globalThis.inkwrightTest.jobs.start('write', () => new Promise(r => { globalThis.inkwrightTest.end = r; })); });
    const r = await page.evaluate(async () => {
      const call = (name, ...args) => window.inkwright.invoke(name, args), id = '2026-12-06-abcd1234';
      await call('draft.decideAll', id, 'accepted');
      return (await call('draft.land', id)).value;
    });
    expect(r).toMatchObject({ accepted: 3, summaryJob: null });
    expect(fs.readdirSync(path.join(dir, 'Chapters'))).toHaveLength(4);
    const kind = () => app.evaluate(() => globalThis.inkwrightTest.jobs.current.kind);
    expect(await kind()).toBe('write');
    await app.evaluate(() => globalThis.inkwrightTest.end());
    await expect.poll(kind, { timeout: 10000 }).toBe('summary');
  } finally { await app.close(); }
});
