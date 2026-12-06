// M4 step 4: the author reviews a staged local-writer draft and puts the accepted parts into a new chapter.
// The draft is placed in the throwaway novel before start (no AI runs here).
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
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
    await page.waitForTimeout(200);
    await page.screenshot({ path: 'test-results/ai-disclosure.png' });
  } finally { await app.close(); }
});
