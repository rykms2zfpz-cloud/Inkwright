// Chapters from dropped files (ADR 092).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { read, split, fromWord, add } = require('../electron/core/importChapters.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-import-'));
const p = (inner, style) => `<w:p w:rsidR="1">${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${inner}</w:p>`;
const r = (t, props = '') => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`;

test('Word: headings, bold, italic, breaks and entities come over; deleted text does not', () => {
  const xml = `<w:document><w:body>${p(r('Dawn'), 'Heading1')}${p(r('She said ') + r('no', '<w:i/>') + r('t', '<w:i/>') + r(' &amp; ran', '<w:b w:val="0"/>') + '<w:del w:id="1"><w:r><w:delText>GONE</w:delText></w:r></w:del>')}${p('')}${p(r('***'))}${p(r('Loud ', '<w:b/>') + r('2*3_x') + '<w:r><w:br/><w:t>next line</w:t></w:r>')}${p(r('1. not a list'))}</w:body></w:document>`;
  assert.equal(fromWord(xml), '# Dawn\n\nShe said *not* & ran\n\n* * *\n\n**Loud** 2\\*3\\_x\nnext line\n\n1\\. not a list');
});

test('a manuscript is cut at its headings, or at lines like "Chapter 2"; a lone text is one chapter', () => {
  assert.deepEqual(split('intro\n\n# One\n\na\n\n## Part\n\nb\n\n# Two\n\nc', 'x.md'), [{ title: 'One', text: 'intro\n\na\n\n## Part\n\nb' }, { title: 'Two', text: 'c' }]);
  assert.deepEqual(split('Prologue\n\na\n\nChapter 1: The Ledger\n\nChapter 9 was her favourite, she said.\n\nCHAPTER TWO\n\nc', 'x.txt').map(c => c.title), ['Prologue', 'Chapter 1: The Ledger', 'CHAPTER TWO']);
  assert.deepEqual(split('Just text.\r\n\r\nMore.', 'Low Tide.txt'), [{ title: 'Low Tide', text: 'Just text.\n\nMore.' }]);
  assert.deepEqual(split('# Only\n\ntext', 'x.md'), [{ title: 'Only', text: 'text' }]);
  assert.deepEqual(split('  \n', 'x.txt'), []);
});

test('files: a real .docx, an old Notepad file, and a file that is no Word file', async () => {
  const d = tmp(), JSZip = require('jszip'), z = new JSZip();
  z.file('word/document.xml', `<w:document>${p(r('One'), 'Heading1')}${p(r('Hé.'))}${p(r('Two'), 'Heading1')}${p(r('Ho.'))}</w:document>`);
  fs.writeFileSync(path.join(d, 'a.docx'), await z.generateAsync({ type: 'nodebuffer' }));
  assert.deepEqual(await read(path.join(d, 'a.docx')), [{ title: 'One', text: 'Hé.' }, { title: 'Two', text: 'Ho.' }]);
  fs.writeFileSync(path.join(d, 'old.txt'), Buffer.from([0x43, 0x61, 0x66, 0xe9]));
  assert.equal((await read(path.join(d, 'old.txt')))[0].text, 'Café');
  fs.writeFileSync(path.join(d, 'b.docx'), 'nope');
  await assert.rejects(read(path.join(d, 'b.docx')), /can’t be read as a Word file/);
});

test('chapters go after the last one, keep what is there, and lose a doubled number', () => {
  const n = createNovel(tmp(), 'Book');
  n.write(n.nextChapterPath('Dawn'), '# Dawn\n\nold\n');
  const [first] = n.chapterPaths(), made = add(n, [{ title: 'Chapter 12: The Ledger', text: 'new' }, { title: 'Chapter 13', text: 'x' }, { title: 'Chapter Civil War', text: 'y' }, { title: 'Chapter IV: Rain', text: 'z' }]);
  assert.deepEqual(n.chapterPaths(), [first, ...made]);
  assert.equal(n.read(first), '# Dawn\n\nold\n');
  assert.equal(n.read(made[0]), '# The Ledger\n\nnew\n');
  assert.match(made[0], /002 - The Ledger\.md$/);
  assert.deepEqual(made.map(m => n.read(m).split('\n')[0]), ['# The Ledger', '# Chapter 13', '# Chapter Civil War', '# Rain']);
});
