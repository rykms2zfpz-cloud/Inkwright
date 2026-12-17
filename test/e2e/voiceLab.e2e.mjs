// Voice Lab C3 (ADR 060): import an EPUB (built here from invented text; the file dialog is answered by the test),
// see it listed, compare the novel's chapters with it, remove it. Books go to the temp profile, never the novel.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import JSZip from 'jszip';
import { launch, tempNovel } from './app.mjs';

async function makeEpub(file) {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip');
  zip.file('META-INF/container.xml', '<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>');
  const para = i => `<p>The keeper walked the long stair for the ${i}th time, and the sea below said nothing at all to her.</p>`;
  zip.file('OEBPS/ch1.xhtml', `<html><body><h1>Chapter 1</h1>${Array.from({ length: 40 }, (_, i) => para(i)).join('')}</body></html>`);
  zip.file('OEBPS/toc.xhtml', '<html><head><title>Contents</title></head><body><p>x</p></body></html>');
  zip.file('OEBPS/content.opf', '<package><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>The Quiet Keeper</dc:title><dc:creator>Test Author</dc:creator></metadata><manifest><item id="t" href="toc.xhtml"/><item id="c" href="ch1.xhtml"/></manifest><spine><itemref idref="t"/><itemref idref="c"/></spine></package>');
  fs.writeFileSync(file, await zip.generateAsync({ type: 'nodebuffer' }));
}

test('Voice Lab: add an EPUB, compare my chapters with it, remove it', async () => {
  const novel = tempNovel();
  const { app, page } = await launch({ novel, width: 1400, height: 1000 });
  try {
    const file = path.join(os.tmpdir(), `inkwright-voicelab-${Date.now()}.epub`);
    await makeEpub(file);
    await page.locator('.nav').getByRole('button', { name: 'Style & voice', exact: true }).click();
    const lab = page.getByRole('region', { name: 'Learn a voice from books' });
    await expect(lab).toContainText('No books yet.');
    await expect(lab).toContainText('never sent to Claude');
    await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, file);
    await lab.getByRole('button', { name: 'Add EPUB books…' }).click();
    await expect(lab).toContainText('The Quiet Keeper');
    await expect(lab).toContainText('Test Author');
    await expect(lab).toContainText('1 pages skipped');
    await expect(lab.getByRole('button', { name: 'Label scenes' })).toBeEnabled();

    await lab.getByRole('button', { name: 'Compare' }).click();
    const report = lab.getByLabel('Voice comparison');
    await expect(report).toBeVisible();
    await expect(report.getByRole('table')).toContainText('Average sentence');
    await expect(report.getByLabel('Sentence lengths (words)')).toBeVisible();

    await lab.getByRole('radio', { name: 'Pasted text' }).check();
    await lab.getByLabel('Text to compare').fill('The keeper walked the long stair for the 3th time, and the sea below said nothing at all to her.');
    await lab.getByRole('button', { name: 'Compare' }).click();
    await expect(report).toContainText('repeats the book word for word');

    // C4: training data needs labelled scenes first; the tools check never runs anything without a folder
    const train = lab.getByLabel('Training');
    await expect(train.getByRole('button', { name: 'Build training data from the chosen books' })).toBeDisabled();
    await expect(train).toContainText('Label the scenes of “The Quiet Keeper” first.');
    await train.getByRole('button', { name: 'Check training tools' }).click();
    const check = lab.getByLabel('Training tools check');
    await expect(check).toContainText('Training tools folder: Not chosen yet.');
    await expect(check).toContainText('Not ready to train yet. Inkwright never installs anything on its own.');

    page.once('dialog', d => d.accept());
    await lab.getByRole('button', { name: 'Remove The Quiet Keeper' }).click();
    await expect(lab).toContainText('No books yet.');
    expect(fs.readdirSync(novel).some(f => /voice-lab/i.test(f))).toBe(false);
  } finally {
    await app.close();
  }
});

// C6: a finished, tested run (seeded into the temp profile) shows its verdict, a suggestion, and the side-by-side review
test('Voice Lab: a tested voice shows its verdict; review side by side, mark scenes, accept the voice', async () => {
  const novel = tempNovel();
  const { app, page, userData } = await launch({ novel, width: 1400, height: 1000 });
  try {
    const vl = path.join(userData, 'voice-lab');
    const ds = path.join(vl, 'datasets', 'ds1');
    fs.mkdirSync(ds, { recursive: true });
    const msg = (o) => JSON.stringify({ messages: [{ role: 'system', content: 'rules' }, { role: 'user', content: '## This scene\nScene 1 of 1: The keeper climbs.\n\nWrite the scene. Write only prose.' }, { role: 'assistant', content: o }] });
    fs.writeFileSync(path.join(ds, 'eval.jsonl'), `${msg('The book climbs the stair.')}\n`);
    fs.writeFileSync(path.join(ds, 'train.jsonl'), `${msg('x')}\n`);
    fs.writeFileSync(path.join(ds, 'eval.meta.json'), JSON.stringify([{ id: 's1', type: 'action-fight', book: 'a' }]));
    fs.writeFileSync(path.join(ds, 'meta.json'), JSON.stringify({ schemaVersion: 1, id: 'ds1', createdAt: '2026-12-17T10:00:00Z', books: [], train: 1, eval: 1, kinds: { 'action-fight': { train: 1, eval: 1 } }, skipped: [], tooFew: [] }));
    fs.writeFileSync(path.join(ds, 'baseline.json'), JSON.stringify({ scenes: [{ id: 's1', type: 'action-fight', text: 'The plain writer climbs.', overlap: { fail: false } }] }));
    const run = path.join(vl, 'runs', 'r1');
    fs.mkdirSync(run, { recursive: true });
    fs.writeFileSync(path.join(run, 'run.json'), JSON.stringify({ schemaVersion: 1, id: 'r1', createdAt: '2026-12-17T11:00:00Z', dataset: { id: 'ds1', dir: ds, train: 1 }, base: { name: 'Rocinante-X-12B-v1', dir: 'B' }, settings: { rank: 16, epochs: 2, lr: 0.0002, seqLen: 4096 }, status: 'done', step: 6, total: 6, loss: [[6, 1.2]], evalLoss: [], retries: 0, adapter: path.join(run, 'adapter'), error: '' }));
    fs.writeFileSync(path.join(run, 'eval.json'), JSON.stringify({ voice: { scenes: [{ id: 's1', type: 'action-fight', text: 'The voice climbs the stair.', overlap: { fail: false } }] },
      verdict: { success: false, checks: [{ id: 'delta', ok: false, text: 'Word habits 12 % closer to the book than before (needs 30 %).' }, { id: 'copy', ok: true, text: 'No scene copied the book word for word.' }], summary: 'The voice did not reach the bar yet. It is stronger in Action / fight scenes.' },
      suggestions: [{ rank: 32, epochs: 2, lr: 0.0002, why: 'a stronger adapter (higher rank)' }] }));

    // C7: a saved preset voice for another writer model (needs retraining), its adapter missing on this PC
    fs.mkdirSync(path.join(vl, 'voices'), { recursive: true });
    fs.writeFileSync(path.join(vl, 'voices', 'old-voice.json'), JSON.stringify({ schemaVersion: 1, id: 'old-voice', name: 'Old Voice — Cydonia-24B', books: [{ title: 'Old Book', author: 'A', sha256: 'c'.repeat(64) }], baseModel: 'Cydonia-24B-v4.3',
      adapter: { path: path.join(vl, 'voices', 'old-voice', 'adapter.gguf'), sha256: 'd'.repeat(64), rank: 32, epochs: 2 }, ollamaModel: null, koboldModel: null, sceneTypes: [], metrics: { baseline: { delta: 1.5 }, final: { delta: 0.9, judge: 0.45 } }, runId: 'old', createdAt: '2026-12-01T00:00:00Z', accepted: true }));

    await page.locator('.nav').getByRole('button', { name: 'Style & voice', exact: true }).click();
    const lab = page.getByRole('region', { name: 'Learn a voice from books' });
    // no books yet, so the training section is hidden: add one so it shows
    const file = path.join(os.tmpdir(), `inkwright-voicelab-c6-${Date.now()}.epub`);
    await makeEpub(file);
    await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, file);
    await lab.getByRole('button', { name: 'Add EPUB books…' }).click();
    const test1 = lab.getByLabel('Test of run r1');
    await expect(test1).toContainText('The voice did not reach the bar yet. It is stronger in Action / fight scenes.');
    await expect(test1).toContainText('Word habits 12 % closer to the book');
    await expect(test1.getByRole('button', { name: /a stronger adapter \(higher rank\)/ })).toBeVisible();

    await test1.getByRole('button', { name: 'Review side by side' }).click();
    const review = lab.getByLabel('Side-by-side review');
    await expect(review).toContainText('The book climbs the stair.');
    await expect(review).toContainText('The voice climbs the stair.');
    await review.getByRole('radio', { name: 'Without the voice' }).check();
    await expect(review).toContainText('The plain writer climbs.');
    await review.getByRole('radio', { name: 'With the voice' }).check();
    await review.getByRole('button', { name: 'Good' }).click();
    await expect(review).toContainText('1 good, 0 not yet, of 1.');
    await review.getByRole('button', { name: 'Accept this voice' }).click();
    await expect(review).toContainText('You accepted this voice.');
    expect(JSON.parse(fs.readFileSync(path.join(run, 'review.json'), 'utf8'))).toMatchObject({ marks: { s1: 'good' }, accepted: true });
    await review.getByRole('button', { name: 'Close' }).click();
    await expect(test1.getByRole('button', { name: 'Save as preset voice' })).toBeVisible();
    await expect(test1.getByLabel('Preset voice name')).toBeVisible();

    const presets = lab.getByLabel('Preset voices');
    await expect(presets).toContainText('Old Voice — Cydonia-24B');
    await expect(presets).toContainText('Ollama: not saved there');
    await expect(presets).toContainText('KoboldCpp: its model is a different one');
    await expect(presets).toContainText('The adapter file is missing on this PC.');
    await expect(presets).toContainText('Word-habit distance 1.5 → 0.9 · judge 45 %');
    page.once('dialog', d => d.accept());
    await presets.getByRole('button', { name: 'Remove preset Old Voice — Cydonia-24B' }).click();
    await expect(lab.getByLabel('Preset voices')).toHaveCount(0);
    expect(fs.existsSync(path.join(vl, 'voices', 'old-voice.json'))).toBe(false);
  } finally {
    await app.close();
  }
});
