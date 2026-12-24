// S10 (ADR 140): one chapter as the book shows it. The preview takes its rules and its text from the export, so the two can't drift apart.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createNovel } = require('../electron/core/novel.cjs'), book = require('../electron/core/book.cjs');
const JSZip = require('jszip');

function novel() {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'ink-page-')), 'Tide');
  fs.mkdirSync(n.abs('Chapters'), { recursive: true });
  for (const [f, t] of [['01 One.md', '# One\n\nThe tide.\n'], ['02 Two.md', '# Two\n\n<b>Go</b> now.\n\n* * *\n\n```stat-status\n[Mara]\nLevel: 5\n```\n']]) fs.writeFileSync(n.abs(`Chapters/${f}`), t);
  return n;
}
const style = h => h.match(/<style>([\s\S]*?)<\/style>/)[1], section = (h, k) => h.match(/<section class="chapter">[\s\S]*?<\/section>/g)[k];

test('the printed page is the chapter of the PDF, with the same rules and the size from the Book page', () => {
  const n = novel();
  book.saveBookSettings(n, { trim: '5x8', fontSize: 12 });
  const p = book.page(n, 'Chapters/02 Two.md', 'print'), pdf = book.printHTML(n).html;
  assert.equal(style(p.html), style(pdf));
  assert.equal(section(p.html, 0), section(pdf, 1));
  assert.deepEqual([p.width, p.height, p.html.match(/<section/g).length], [5, 8, 1]);
  assert.ok(p.margin.inner > p.margin.outer && style(pdf).includes(`margin:${p.margin.top}in ${p.margin.outer}in ${p.margin.bottom}in ${p.margin.inner}in`));
  assert.ok(p.html.includes('&lt;b&gt;Go&lt;/b&gt;') && !p.html.includes('<b>Go'));
});

test('the e-reader shows the chapter of the EPUB, with its style sheet', async () => {
  const n = novel(), out = n.abs('t.epub');
  await book.epub(n, out);
  const zip = await JSZip.loadAsync(fs.readFileSync(out)), css = await zip.file('OEBPS/style.css').async('string'), ch = await zip.file('OEBPS/ch002.xhtml').async('string');
  const p = book.page(n, 'Chapters/02 Two.md', 'reader');
  assert.equal(style(p.html), css);
  assert.equal(p.html.match(/<body>\n([\s\S]*)\n<\/body>/)[1], ch.match(/<body>\n([\s\S]*)\n<\/body>/)[1]);
});

test('a chapter that is not in the book can be looked at too; anything else is refused', () => {
  const n = novel();
  book.saveBookSettings(n, { chapters: ['Chapters/02 Two.md'] });
  assert.ok(book.page(n, 'Chapters/01 One.md', 'print').html.includes('The tide.'));
  assert.ok(book.page(n, 'Chapters/02 Two.md', 'print').html.includes('Chapter 1<'), 'the number it has in the book');
  assert.throws(() => book.page(n, 'Story Bible.md', 'print'), /chapter/);
  assert.throws(() => book.page(n, 'Chapters/01 One.md', 'watch'), /preview/);
});
