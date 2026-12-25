// M7 in the real app: the continuity checks catch the planted errors in an open chapter, a pending change is
// approved with a corrected number, a codex entry is edited, and the Context Inspector shows a recorded call.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

function continuityNovel() {
  const dir = tempNovel();
  fs.writeFileSync(path.join(dir, 'Chapters', '03 Low Tide.md'), '# Low Tide\n\nDay 5 of the flood. Mara climbed to the tower.\n\nShe cast Firebolt at the shutter.\n\n"Too quick with fire," Teo said from the doorway.\n\n[Status]\nStrength: 15\n');
  const inkw = path.join(dir, '.margin', 'inkwright');
  fs.mkdirSync(inkw, { recursive: true });
  fs.writeFileSync(path.join(inkw, 'continuity.json'), JSON.stringify({
    version: 2, main: 'mara', rules: { stats: {} }, days: { 2: 7 }, snapshots: {},
    entities: {
      mara: { id: 'mara', name: 'Mara', kind: 'character', aliases: [], status: 'alive', fields: { Strength: 12 } },
      teo: { id: 'teo', name: 'Teo', kind: 'character', aliases: [], status: 'dead', since: 1, fields: {} },
      firebolt: { id: 'firebolt', name: 'Fire Bolt', kind: 'skill', aliases: [], status: 'alive', fields: {} },
    },
    diffs: [{ id: 'd1', entityId: 'mara', field: 'Strength', from: 12, to: 15, change: 2, evidenceQuote: 'Strength: 15', evidenceFound: true, chapter: 3, status: 'pending' }],
  }));
  fs.writeFileSync(path.join(inkw, 'context-log.json'), JSON.stringify([{ call: 'Scene 1, beat 1', model: 'nemo:12b', tokens: 3200, generate: 1500, numCtx: 16384, at: '2026-12-06T10:00:00Z',
    sections: { rules: 300, card: 120, codex: 80, summary: 50, exemplars: 900, recent: 1700 }, dropped: [],
    codex: [{ id: 'mara', name: 'Mara', kind: 'character', tokens: 40, reason: 'mentioned 3× (“Mara”)', included: true }, { id: 'tower', name: 'The Tower', kind: 'place', tokens: 30, reason: 'not mentioned', included: false }] }]));
  fs.writeFileSync(path.join(dir, 'ledger.json'), '{}');   // ignored: the v1 ledger lives in .margin
  return dir;
}

test('continuity, codex and Context Inspector in Write', async () => {
  const dir = continuityNovel();
  const { app, page } = await launch({ novel: dir, width: 1600, height: 1000 });
  try {
    await page.locator('.files .file', { hasText: 'Low Tide' }).first().click();
    await page.getByRole('button', { name: 'Write next' }).click();
    const box = page.locator('[data-tour="continuity"]');
    await expect(box).toContainText('1 to check');
    await box.getByRole('button', { name: 'Check the open chapter' }).click();
    for (const t of ['12 + 2 = 14', 'Firebolt', 'day 5', 'Teo died in chapter 1', 'Strength 15']) await expect(box).toContainText(t);

    await box.getByLabel('Correct value for Mara Strength').fill('14');
    await box.getByRole('button', { name: 'Approve' }).click();
    await expect(box).not.toContainText('1 to check');
    const state = JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'inkwright', 'continuity.json'), 'utf8'));
    expect(state.entities.mara.fields.Strength).toBe(14);

    await page.getByRole('button', { name: 'Codex', exact: true }).click();
    const codex = page.locator('[data-tour="codex"]');
    await codex.getByRole('button', { name: 'New entry' }).click();
    await codex.getByLabel('Name', { exact: true }).fill('Tide Law');
    await codex.getByLabel('Use it').selectOption('always');
    await codex.getByLabel('What the writer should know').fill('The sea takes one street a year.');
    await codex.getByLabel(/Changes over the story/).fill('4: The sea takes two streets now.');
    await codex.getByRole('button', { name: 'Save' }).click();
    await expect(codex.locator('.codex-row', { hasText: 'Tide Law' })).toContainText('always');
    const stored = JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'inkwright', 'codex.json'), 'utf8'));
    expect(stored.find(e => e.name === 'Tide Law').progressions).toEqual([{ fromChapter: 4, text: 'The sea takes two streets now.' }]);

    await page.getByRole('button', { name: 'Context', exact: true }).click();
    const insp = page.locator('[data-tour="context-inspector"]');
    await expect(insp).toContainText(/prompt 3.?200 \+ answer 1.?500 of 16.?384 tokens/);
    await expect(insp).toContainText('mentioned 3× (“Mara”)');
    await insp.getByText('Preview: the codex for the open chapter').click();
    await insp.getByRole('button', { name: 'Show what would be included' }).click();
    await expect(insp.locator('.ctx-list').last()).toContainText('Tide Law');
  } finally { await app.close(); }
});
