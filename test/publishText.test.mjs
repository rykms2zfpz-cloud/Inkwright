// Plan for the night of 24 December, block D: what the author wrote is what readers get, in every copy and export.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const JSZip = require('jszip');
const sax = require('sax');
const md = require('../electron/core/md.cjs'), book = require('../electron/core/book.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

/** A novel with these chapters. @param {...string} texts */
function novel(...texts) {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'ink-text-')), 'Tide');
  fs.mkdirSync(n.abs('Chapters'), { recursive: true });
  texts.forEach((t, i) => fs.writeFileSync(n.abs(`Chapters/0${i + 1} File.md`), t));
  return n;
}
/** What a strict XML reader finds wrong. @param {string} x */
function xmlErrors(x) {
  /** @type {string[]} */ const e = [];
  const p = sax.parser(true, { xmlns: true });
  p.onerror = er => { e.push(er.message.replace(/\n/g, ' ')); /** @type {any} */ (p).error = null; p.resume(); };
  p.write(x).close();
  if (/[^\P{Cc}\t\n\r]|[\ufffe\uffff\p{Cs}]/u.test(x)) e.push('a character XML forbids');
  return e;
}
/** The text files of the e-book, each checked as XML. @param {any} n */
async function epub(n) {
  const out = path.join(n.root, 't.epub');
  await book.epub(n, out);
  const zip = await JSZip.loadAsync(fs.readFileSync(out));
  /** @type {Record<string, string>} */ const files = {};
  for (const f of Object.keys(zip.files)) if (/\.(xhtml|opf|xml)$/.test(f)) { files[f.replace('OEBPS/', '')] = await zip.file(f).async('string'); assert.deepEqual(xmlErrors(files[f.replace('OEBPS/', '')]), [], f); }
  return files;
}
const p = (/** @type {string} */ t) => md.toHTML(t);

test('what the editor escapes is published as the author typed it', () => {
  assert.equal(p('\\[Level 5 reached\\]'), '<p>[Level 5 reached]</p>');
  assert.equal(p('HP &lt; 10 & falling &gt; 3'), '<p>HP &lt; 10 &amp; falling &gt; 3</p>');
  assert.equal(p('He paused \\~ then \\*grinned\\*\\_ \\`x\\` a\\\\b'), '<p>He paused ~ then *grinned*_ `x` a\\b</p>');
  assert.equal(p('A star\\* and *one\\* more*.'), '<p>A star* and <em>one* more</em>.</p>');
  assert.equal(p('1\\. Not a list'), '<p>1. Not a list</p>');
  assert.equal(p('`a\\*b`'), '<p><code>a\\*b</code></p>', 'code is kept as it is');
  assert.equal(p('To \\[\\[The Pier\\]\\] and [[Mara Vell|Mara]].'), '<p>To The Pier and Mara.</p>', 'links to story pages are for the author, also after the editor saved them');
});

test('typed HTML is shown as text and never becomes HTML', () => {
  for (const t of ['&lt;script&gt;alert(1)&lt;/script&gt;', '\\<script\\>alert(1)\\</script\\>', '<script>alert(1)</script>', '&amp;lt;script&amp;gt;', '`<script>`', '**<script>**'])
    for (const h of [p(t), md.inline(t), p(`# ${t}`), p(`- ${t}`), p(`> ${t}`)]) assert.ok(!/<\/?script/i.test(h) && h.includes('&lt;') === !t.startsWith('&amp;'), h);
  assert.equal(p('&amp;lt;b&amp;gt;'), '<p>&amp;lt;b&amp;gt;</p>', 'undone once, not twice');
});

test('titles are plain text, also in the contents of the e-book', async () => {
  assert.equal(md.titleOf('# \\[Quest\\] The *Red* Door &lt;3\n\nx', 'f'), '[Quest] The Red Door <3');
  assert.equal(md.titleOf('No title', 'f'), 'f');
  const f = await epub(novel('# \\[Quest\\] The *Red* Door\n\nx\n'));
  assert.match(f['ch001.xhtml'], /<h1>\[Quest\] The Red Door<\/h1>/);
  assert.match(f['nav.xhtml'], />\[Quest\] The Red Door<\/a>/);
});

test('bold, italics and strike that cross are nested properly', () => {
  assert.equal(p('**You are *mine***'), '<p><strong>You are <em>mine</em></strong></p>');
  assert.equal(p('***Mine* you are** now'), '<p><strong><em>Mine</em> you are</strong> now</p>');
  assert.equal(p('***Mine** you are* now'), '<p><em><strong>Mine</strong> you are</em> now</p>');
  assert.equal(p('*a **b* c**'), '<p><em>a <strong>b</strong></em><strong> c</strong></p>');
  assert.equal(p('~~a **b~~ c**'), '<p><del>a <strong>b</strong></del><strong> c</strong></p>');
  assert.equal(p('***both*** and __bold__ and _it_ and ~~gone~~ and `code`'), '<p><strong><em>both</em></strong> and <strong>bold</strong> and <em>it</em> and <del>gone</del> and <code>code</code></p>');
  assert.equal(p('2 * 3 * 4, 2*3*4, snake_case_name, a* b* and f**'), '<p>2 * 3 * 4, 2*3*4, snake_case_name, a* b* and f**</p>');
  assert.equal(p('*Un*believable'), '<p><em>Un</em>believable</p>');
});

test('italics over several lines leave no stars behind', () => {
  assert.equal(p('*Dear Tom,\nCome home.*'), '<p><em>Dear Tom,</em></p>\n<p><em>Come home.</em></p>');
  assert.equal(p('A line that is\nwrapped softly.\nA new one.'), '<p>A line that is wrapped softly.</p>\n<p>A new one.</p>');
});

test('the e-book is valid XML whatever stands in the chapter', async () => {
  const n = novel('# A & B <c> "q"\n\n**You are *mine***, *a **b* c**, ~~a **b~~ c**\n\nOne\u000btwo\u0001 and \ufffe.\n\n```stat-status\n[S]\nA: <1>\u0002\n---\nx\n```\n\n> *q*\n> - a\n\n┌─┐\n│ &\u0003│\n└─┘\n', '');
  book.saveBookSettings(n, { author: 'A \u0001& B', dedication: 'For *M* & "N"', afterword: 'Bye *now*.', subtitle: '<s>', language: 'en"' });
  const f = await epub(n);
  assert.match(f['ch001.xhtml'], /One two and \./);
});

test('smart quotes: after a dash what follows decides; marks around the text don’t count', () => {
  /** @type {[string, string][]} */
  const cases = [
    ['"I thought—" she stopped.', '“I thought—” she stopped.'], ['"But--"', '“But—”'], ['He said—"Go."', 'He said—“Go.”'], ['He said "no"--"never"--and left.', 'He said “no”—“never”—and left.'],
    ['"Wait—", he said', '“Wait—”, he said'], ['She read—"...and then"', 'She read—“…and then”'], ['*"Hello," she said.*', '<em>“Hello,” she said.</em>'], ['**"Stop!"**', '<strong>“Stop!”</strong>'],
    ['She said, *"Go."*', 'She said, <em>“Go.”</em>'], ["*'Go,'* he said", '<em>‘Go,’</em> he said'], ["'I thought—' she stopped, don't", '‘I thought—’ she stopped, don’t'], ["He said—'Go.'", 'He said—‘Go.’'],
    ['"\'Hello\' is all he said."', '“‘Hello’ is all he said.”'], ['"\'Tis he," she said', '“’Tis he,” she said'], ['""', '“”'], ['\\["Hi"\\]', '[“Hi”]'],
  ];
  for (const [from, to] of cases) assert.equal(md.inline(from), to, from);
  assert.equal(md.inline('"Hi"', false), '&quot;Hi&quot;');
});
