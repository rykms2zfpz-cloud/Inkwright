// T10 (ADR 158): the sign between scenes, large first letters and page ends; the same in the preview, the e-book and the PDF.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createNovel } = require('../electron/core/novel.cjs'), book = require('../electron/core/book.cjs'), { checkFile } = require('../electron/core/epubCheck.cjs');
const JSZip = require('jszip');

const ONE = 'Chapters/01 One.md';
/** One chapter in all four places. */
async function made(text, settings = {}) {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'ink-looks-')), 'Tide');
  n.writeRaw(ONE, `# One\n\n${text}\n`);
  if (Object.keys(settings).length) book.saveBookSettings(n, settings);
  const out = n.abs('b.epub'), r = await book.epub(n, out), zip = await JSZip.loadAsync(fs.readFileSync(out));
  return { check: await checkFile(out, r.pages), css: await zip.file('OEBPS/style.css').async('string'), epub: await zip.file('OEBPS/ch001.xhtml').async('string'), after: await zip.file('OEBPS/afterword.xhtml')?.async('string'),
    pdf: book.printHTML(n).html, print: book.page(n, ONE, 'print').html, reader: book.page(n, ONE, 'reader').html };
}
const first = h => h.match(/<\/h1>\s*(<p[\s\S]*?<\/p>)/)?.[1];

test('a book nobody changed has three stars, no large letters and two lines kept together', async () => {
  const m = await made('“Go,” she said.\n\n* * *\n\nHe went.');
  for (const h of [m.epub, m.pdf, m.print, m.reader]) { assert.equal(first(h), '<p>“Go,” she said.</p>'); assert.ok(h.includes('<p class="scene-break">* * *</p>')); }
  for (const css of [m.css, m.pdf]) assert.ok(!css.includes('.cap'));
  assert.ok(m.pdf.includes('orphans:2;widows:2'));
});

test('the chosen sign stands between scenes everywhere, also in the afterword', async () => {
  const m = await made('A.\n\n---\n\nB.', { sceneBreak: '◊ & <x>', afterword: 'C.\n\n***\n\nD.' });
  for (const h of [m.epub, m.after, m.pdf, m.print, m.reader]) assert.ok(h.includes('<p class="scene-break">◊ &amp; &lt;x&gt;</p>') && !h.includes('* * *'));
  assert.deepEqual(m.check, []);
});

test('the first letter is large everywhere, and a quotation mark goes along', async () => {
  for (const [text, html] of [
    ['The tide.', '<p class="first-cap"><span class="cap">T</span>he tide.</p>'],
    ['"We go."', '<p class="first-cap"><span class="cap"><span class="cap-q">“</span>W</span>e go.”</p>'],
    ["'Tis late.", '<p class="first-cap"><span class="cap"><span class="cap-q">’</span>T</span>is late.</p>'],
    ['*"Ägir* came."', '<p class="first-cap"><em><span class="cap"><span class="cap-q">“</span>Ä</span>gir</em> came.”</p>'],
    ['E\u0301tienne.', '<p class="first-cap"><span class="cap">E\u0301</span>tienne.</p>'],
  ]) {
    const m = await made(`${text}\n\nThe next one.`, { dropCaps: true });
    for (const h of [m.epub, m.pdf, m.print, m.reader]) { assert.equal(first(h), html); assert.equal(h.split('class="cap"').length, 2, 'only the first paragraph'); }
    for (const css of [m.css, m.pdf, m.reader]) assert.match(css, /\.cap\{float:left/);
    assert.deepEqual(m.check, []);
  }
});

test('no large letter in front of a box, a number, a scene break or a bracket', async () => {
  for (const text of ['```\nLevel 5\n```\n\nThe tide.', '1999 was wet.', '* * *\n\nThe tide.', '[Level up]', '> The letter.', '- The list'])
    assert.ok(!(await made(text, { dropCaps: true })).epub.includes('class="cap"'), text);
});

test('even page ends let single lines stand alone, in the PDF only', async () => {
  const m = await made('The tide.', { pageEnds: 'even' });
  for (const h of [m.pdf, m.print]) assert.ok(h.includes('orphans:1;widows:1'));
  assert.ok(!m.css.includes('orphans'));
});
