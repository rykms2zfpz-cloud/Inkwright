// Voice Lab C8 (ADR 060): the author picks a preset voice in Plan › Voice; the writer drafts with it (fake Ollama:
// the preset's own Ollama model writes the beats); the Book page then reminds the author before export.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';
import { fakeOllama } from '../fakes/ollama.mjs';
import { createRequire } from 'node:module';
const planner = createRequire(import.meta.url)('../../electron/core/planner.cjs');

const PLAN = n => ({ title: `Voiced ${n}`, scenes: [
  { summary: 'Mara keeps the light.', pov: 'Mara', place: 'lamp room', goal: 'g', conflict: 'c', turn: 't', cast: ['Mara Venn'], mature: 'none', words: 1400, beats: [{ goal: 'one', words: 700 }, { goal: 'two', words: 700 }] },
  { summary: 'A letter, read aloud. Preset voice: no', pov: 'Mara', place: 'cliff', goal: 'g', conflict: 'c', turn: 't', cast: ['Mara Venn'], mature: 'none', words: 1400, beats: [{ goal: 'three', words: 700 }, { goal: 'four', words: 700 }] },
] });

test('a preset voice is picked in the Story Bible, writes the chapter, and the Book page reminds before export', async () => {
  test.setTimeout(120000);
  const ollama = await fakeOllama({ plan: PLAN, beat: n => `Beat ${n}. ${'The lamp burned on over the water. '.repeat(70)}`.trim() });
  const novel = tempNovel();
  fs.writeFileSync(path.join(novel, 'Story Bible.md'), '# Story Bible\n\n## Mara Venn\nAge: 30. Keeper of the light.\n');
  // planning has started (the Plan page shows its topics)
  fs.mkdirSync(path.join(novel, '.margin'), { recursive: true });
  fs.writeFileSync(path.join(novel, '.margin', 'setup.json'), JSON.stringify({ ...planner.fresh('Test'), started: true }));
  const settings = { backend: 'ollama', ollamaHost: ollama.host, ollamaModel: 'fake-writer:12b', helperModel: '' };
  const { app, page, userData } = await launch({ novel, width: 1500, height: 1000, settings });
  try {
    // a preset made in the Voice Lab: an Ollama voice model for the writer's base
    const voices = path.join(userData, 'voice-lab', 'voices');
    fs.mkdirSync(path.join(voices, 'keeper'), { recursive: true });
    fs.writeFileSync(path.join(voices, 'keeper', 'adapter.gguf'), 'GGUF');
    fs.writeFileSync(path.join(voices, 'keeper.json'), JSON.stringify({ schemaVersion: 1, id: 'keeper', name: 'The Keeper voice', books: [{ title: 'The Quiet Keeper', author: 'A. Writer', sha256: 'a'.repeat(64) }],
      baseModel: 'fake-writer', adapter: { path: path.join(voices, 'keeper', 'adapter.gguf'), sha256: 'b'.repeat(64), rank: 16, epochs: 2 }, ollamaModel: 'inkwright-voice-keeper', koboldModel: null,
      sceneTypes: [], metrics: { baseline: null, final: null }, runId: 'r', createdAt: '2026-12-17T00:00:00Z', accepted: true }));

    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.locator('.topics .topic', { hasText: 'Voice' }).first().click();
    const picker = page.getByRole('region', { name: 'Preset voice' });
    await picker.getByLabel('Writes this novel').selectOption('keeper');
    await expect(picker.getByRole('status')).toContainText('The writer drafts with “The Keeper voice”');
    await picker.getByLabel('Voice strength').fill('0.7');
    await expect(picker).toContainText('70 %');
    const vj = JSON.parse(fs.readFileSync(path.join(novel, '.margin', 'inkwright', 'voice.json'), 'utf8'));
    expect(vj).toMatchObject({ schemaVersion: 1, preset: 'keeper', strength: 0.7 });
    expect(JSON.parse(fs.readFileSync(path.join(novel, '.margin', 'setup.json'), 'utf8')).values['style.voice']).toBe('Preset voice: The Keeper voice');

    // draft one chapter overnight: the voice model writes scene 1; scene 2 says "preset voice: no"
    await page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    const box = page.locator('[data-tour="overnight"]');
    await box.getByText('Write several chapters (overnight)', { exact: true }).click();
    await box.getByLabel('Chapters to draft overnight').fill('1');
    await box.getByRole('button', { name: 'Start overnight run' }).click();
    const stateFile = path.join(novel, '.margin', 'inkwright', 'overnight.json');
    await expect.poll(() => (fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')).status : ''), { timeout: 60000 }).toBe('done');
    // the Ollama voice is its own model: with no adapter switch per scene there, every beat used the voice model
    expect([...new Set(ollama.calls.generate.map(b => b.model))]).toEqual(['inkwright-voice-keeper']);
    expect(JSON.parse(fs.readFileSync(path.join(novel, '.margin', 'inkwright', 'voice.json'), 'utf8')).used.map(u => u.chapter)).toEqual(['Voiced 1']);

    await page.locator('.nav').getByRole('button', { name: 'Book', exact: true }).click();
    const note = page.getByRole('note', { name: 'Preset voice reminder' });
    await expect(note).toContainText('“The Keeper voice”, learned from The Quiet Keeper (A. Writer)');
    await expect(note).toContainText('Drafts: Voiced 1.');

    // the adapter's preset is gone (another PC): the picker says so and the writer falls back
    fs.rmSync(path.join(voices, 'keeper.json'));
    await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
    await page.locator('.topics .topic', { hasText: 'Voice' }).first().click();
    await expect(page.getByRole('region', { name: 'Preset voice' })).toContainText('not in the Voice Lab on this PC. This chapter is written with the plain writer.');
  } finally { await app.close(); await ollama.close(); }
});
