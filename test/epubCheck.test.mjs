// Our own check of a finished e-book (ADR 157): a good one passes, and each kind of mistake is found in a file broken on purpose.
import { test, describe } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createNovel } = require('../electron/core/novel.cjs'), book = require('../electron/core/book.cjs'), { checkEpub, checkFile } = require('../electron/core/epubCheck.cjs');
const JSZip = require('jszip');

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), Buffer.alloc(200)]);
const TWO = 'Chapters/02 Two.md', two = 'OEBPS/ch002.xhtml', opf = 'OEBPS/content.opf';
/** An e-book with everything our export can put into one. */
async function make(settings = {}, second = '# Two\n\n“Go” & <b>stay</b>, [a link](https://example.com/a?b=1&c=2).\n\n* * *\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```stat-status\n[Mara]\nLevel: 5\n```\n') {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'ink-check-')), 'Tide & <Time>');
  for (const [f, t] of [['Chapters/01 One.md', '# One\n\nThe tide.\n'], [TWO, second]]) n.writeRaw(f, t);
  n.writeRaw('Art/a.png', PNG);
  book.saveBookSettings(n, { author: 'A. Writer', dedication: 'For *you*.', afterword: 'Thanks.\n\nBye.', pictures: [{ file: 'Art/a.png', chapter: 'Chapters/01 One.md', caption: 'The <storm>' }], ...settings });
  const out = n.abs('b.epub'), r = await book.epub(n, out);
  return { out, pages: r.pages, found: await checkFile(out, r.pages) };
}
/** The same e-book with one of its files changed; null takes it out. @param {(files: Record<string, string>) => Record<string, any>} change */
async function broken(change) {
  const { out, pages } = await make(), zip = await JSZip.loadAsync(fs.readFileSync(out)), text = {};
  for (const f of Object.values(zip.files)) if (!f.dir && !f.name.endsWith('.png')) text[f.name] = await f.async('string');
  for (const [name, v] of Object.entries(change(text))) if (v === null) zip.remove(name); else zip.file(name, v);
  return checkEpub(await zip.generateAsync({ type: 'nodebuffer' }), pages);
}
const texts = found => found.map(f => f.text).join('\n');

test('an e-book as Inkwright makes it has no mistakes and no hints', async () => {
  const { found, pages } = await make();
  assert.deepEqual(found, []);
  assert.deepEqual(pages, { 'OEBPS/ch001.xhtml': 'Chapters/01 One.md', [two]: TWO });
});

test('a chapter without text is found and says which chapter it is; a picture alone is enough', async () => {
  for (const text of ['# Two\n', '# Two\n\n* * *\n', '# Two\n\n<!-- later -->\n'])
    assert.deepEqual((await make({}, text)).found, [{ severity: 'mistake', text: 'This chapter has a title but no text.', where: 'Two', chapter: TWO }], text);
  assert.deepEqual((await make({ pictures: [{ file: 'Art/a.png', chapter: TWO }] }, '# Two\n')).found, []);
});

test('title and language come from the Book page, so the check says where to change them', async () => {
  assert.match(texts((await make({ title: ' ' })).found), /no title\. Fill it in under Details/);
  assert.match(texts((await make({ language: 'en_US!' })).found), /“en_US!” is not a language code/);
});

describe('a file broken on purpose', () => {
  const page = (from, to) => t => { assert.ok(t[two].includes(from), from); return { [two]: t[two].replace(from, to) }; };
  const list = (from, to) => t => { assert.match(t[opf], from); return { [opf]: t[opf].replace(from, to) }; };
  for (const [what, change, says, at] of /** @type {[string, any, RegExp, string?][]} */ ([
    ['a picture is gone', () => ({ 'OEBPS/pic1-1.jpg': null, 'OEBPS/pic1-1.png': null }), /The picture “pic1-1\.png” is missing/, 'Chapters/01 One.md'],
    ['a picture without a description', page('</body>', '<img src="pic1-1.png"/></body>'), /has no description/, TWO],
    ['a page is gone', () => ({ [two]: null }), /“ch002\.xhtml” is listed but missing[\s\S]*“Two” in the table of contents leads nowhere/],
    ['a link to no page', page('</body>', '<a href="ch009.xhtml">there</a></body>'), /The link “there” leads nowhere/, TWO],
    ['a link to no place on a page', page('</body>', '<a href="ch001.xhtml#x">there</a></body>'), /The link “there” leads nowhere/, TWO],
    ['a web link that can’t work', page('</body>', '<a href="http://">web</a></body>'), /“web” has an address that can’t work/, TWO],
    ['a tag left open', page('</body>', '<p>oh</body>'), /<p> is not closed before <\/body> \(line \d+\)/, TWO],
    ['a bare &', page('</body>', '<p>a & b</p></body>'), /“&” is not written/, TWO],
    ['the same id twice', page('</body>', '<p id="a">x</p><p id="a">y</p></body>'), /“a” is used twice/, TWO],
    ['an id with a space', page('</body>', '<p id="1 a">x</p></body>'), /“1 a” is not allowed/, TWO],
    ['an id twice in the list', list(/id="css"/, 'id="nav"'), /“nav” is used twice/],
    ['a page that is not there in the order', list(/<spine>/, '<spine><itemref idref="f99"/>'), /names a page that isn’t there \(“f99”\)/],
    ['no identifier', list(/<dc:identifier.*?<\/dc:identifier>/, ''), /no identifier/],
    ['no language', list(/<dc:language>.*?<\/dc:language>/, ''), /doesn’t say its language/],
    ['no table of contents', list(/ properties="nav"/, ''), /no table of contents/],
    ['no container', () => ({ 'META-INF/container.xml': null }), /no reader can open the book/],
    ['a damaged list', list(/<\/package>/, ''), /can’t be read: <package> is not closed/],
  ])) test(what, async () => {
    const found = await broken(change), hit = found.find(f => says.test(f.text)) ?? found[0];
    assert.match(texts(found), says);
    if (at) assert.equal(hit?.chapter, at);
    assert.ok(found.every(f => f.severity === 'mistake'));
  });

  test('a file nobody listed is a hint, not a mistake', async () => {
    assert.deepEqual((await broken(() => ({ 'OEBPS/left.txt': 'x' }))).map(f => [f.severity, /left\.txt/.test(f.text)]), [['hint', true]]);
  });
  test('a mimetype that is packed or not in front', async () => {
    const { out } = await make(), old = await JSZip.loadAsync(fs.readFileSync(out)), zip = new JSZip();
    for (const f of Object.values(old.files)) if (!f.dir) zip.file(f.name, await f.async('nodebuffer'));
    assert.match(texts(await checkEpub(await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }))), /mark that says it is an e-book/);
  });
  test('no zip at all, or no file: a sentence, never an error', async () => {
    assert.match(texts(await checkEpub(Buffer.from('nope'))), /damaged/);
    assert.match(texts(await checkFile('Z:/not/there.epub')), /could not finish/);
  });
});
