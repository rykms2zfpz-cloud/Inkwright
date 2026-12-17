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
