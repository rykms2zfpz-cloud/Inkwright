// Plan for the night of 24 December, block D: what the author wrote is what readers get, in every copy and export.
import { test } from 'vitest';
import { createRequire } from 'node:module';
import fc from 'fast-check';
import { mainSource } from './mainSource.mjs';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const JSZip = require('jszip');
const sax = require('sax');
const md = require('../electron/core/md.cjs'), book = require('../electron/core/book.cjs'), publish = require('../electron/core/publish.cjs');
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

test('comments for the author reach no reader, in no copy and no export', async () => {
  const n = novel('# One <!-- secret title -->\n\nMara waited. <!-- secret: she is the killer -->\n\n<!--\nsecret\n\nsecret, still\n-->\n\nTom <!-- secret --> left.\n&lt;!-- secret, saved by the editor --&gt;\nThe end.\n\n```system\n<!-- shown -->\n```\n');
  const rel = 'Chapters/01 File.md';
  for (const platform of Object.keys(publish.PLATFORMS)) {
    const f = publish.format(n, rel, platform);
    for (const t of [f.html || '', f.text, f.title]) assert.ok(!t.includes('secret') && !t.includes('--&gt;\n'), `${platform}: ${t}`);
    if (platform !== 'ao3') assert.equal(f.words, 7, 'and are not counted');
  }
  for (const as of ['md', 'txt', 'narration']) { const t = book.manuscript(n, as); assert.ok(!t.includes('secret') && t.includes('Tom left.') && t.includes('<!-- shown -->'), t); }
  assert.ok(!book.printHTML(n).html.includes('secret'));
  assert.ok(!Object.values(await epub(n)).some(t => t.includes('secret')));
  assert.equal(p('Mara waited. <!-- x -->\n\nTom <!-- y --> left.\n\n<!-- z -->'), '<p>Mara waited.</p>\n<p>Tom left.</p>');
  assert.ok(p('One <!-- never closed\n\nThe rest of the chapter.').includes('The rest of the chapter.'), 'a comment without an end takes nothing away');
  const two = book.manuscript(novel('# A\n\nOne <!-- never closed\n', '# B\n\nTwo.\n\nThree. <!-- x -->\n'), 'txt');
  assert.ok(two.includes('Two.'), 'nor from the next chapter');
});

test('plain text keeps the words and loses the marks', () => {
  assert.equal(md.toText('# The *Red* Door\n\nShe _ran_ and ***fell*** and `sat` and ~~stood~~.\n\n> *Dear Tom,\n> come.*\n\n- one\n\n* * *\n\n\\[Level 5\\] HP &lt; 10, \\*star\\*'),
    'The Red Door\n\nShe ran and fell and sat and stood.\n\nDear Tom,\ncome.\n\n- one\n\n* * *\n\n[Level 5] HP < 10, *star*');
  assert.equal(md.toText('A.\n\n```stat-status\n[Status]\nHP: 3 *\n---\nx_y_\n```\n\n┌────┐\n│ *HP* │\n└────┘\n\nB.'), 'A.\n\n[Status]\nHP: 3 *\n---\nx_y_\n\n┌────┐\n│ *HP* │\n└────┘\n\nB.', 'windows stay as they are, without the fence');
  const n = novel('# A\n\nShe _ran_.\n\n```stat-status\n[Status]\nHP: 3\n```\n\n```system\nLevel up\n```\n');
  assert.equal(book.manuscript(n, 'narration'), 'Tide\n\nA\n\nShe ran.\n\nStatus window. HP: 3.\n\nLevel up');
  assert.equal(publish.format(n, 'Chapters/01 File.md', 'royalroad').text, 'She ran.\n\n[Status]\nHP: 3\n\nLevel up');
});

test('front matter is no text, with any line ending and in every chapter of a manuscript', () => {
  assert.equal(md.toText('---\r\nstatus: draft\r\n---\r\n# A\r\n\r\nText.\r\n'), 'A\n\nText.');
  assert.equal(p('---\nstatus: draft\n---\nText.'), '<p>Text.</p>');
  assert.equal(md.titleOf('---\n# a remark\n---\n# A\n\nText.', 'f'), 'A');
  const n = novel('# One\n\nText.\n', '---\nstatus: draft\n---\n# Two\n\nText.\n');
  for (const as of ['md', 'txt', 'narration']) assert.ok(!book.manuscript(n, as).includes('draft'), as);
  assert.equal(publish.format(n, 'Chapters/02 File.md', 'royalroad').text, 'Text.');
  assert.equal(p('> ---\n> A letter.\n> ---'), '<blockquote><p class="scene-break">* * *</p>\n<p>A letter.</p>\n<p class="scene-break">* * *</p></blockquote>', 'two lines in a quote are no front matter');
  assert.match(p('---\n\nThe first scene.\n\n---\n\nThe second.'), /The first scene/, 'a chapter may begin with a scene break');
});

test('boxes with heavy and double lines are windows like the light ones', () => {
  for (const box of ['┏━━━━━━┓\n┃ HP 3 ┃\n┣━━┳━━━┫\n┃ Luck ┃\n┗━━━━━━┛', '╔══════╗\n║ HP 3 ║\n╠══╦═══╣\n║ Luck ║\n╚══════╝', '┌──────┐\n│ HP 3 │\n├──┬───┤\n│ Luck │\n└──────┘']) {
    const html = p(`A.\n\n${box}\n\nB.`);
    assert.equal(html, `<p>A.</p>\n<pre class="system">${box}</pre>\n<p>B.</p>`);
    assert.equal(publish.boxAs(html, 'plain'), '<p>A.</p>\n<p><strong>HP 3</strong></p>\n<p><strong>Luck</strong></p>\n<p>B.</p>');
    assert.deepEqual(publish.boxAs(html, 'table').match(/<td[^>]*>.*?<\/td>/g).map(c => c.replace(/<[^>]*>/g, '')), ['HP 3', 'Luck']);
  }
});

const TABLE = 'Before.\n| Name | *Rank* |\n|:--|--:|\n| Mara \\| Vell | 4 &lt; 5 |\n| Tom | <b> |\nAfter.';
test('a table is a table, in the form each place can show', async () => {
  assert.equal(p(TABLE), '<p>Before.</p>\n<table class="grid"><thead><tr><th>Name</th><th><em>Rank</em></th></tr></thead><tbody><tr><td>Mara | Vell</td><td>4 &lt; 5</td></tr><tr><td>Tom</td><td>&lt;b&gt;</td></tr></tbody></table>\n<p>After.</p>');
  const n = novel(`# T\n\n${TABLE}\n`), copy = (/** @type {string} */ to) => { const f = publish.format(n, 'Chapters/01 File.md', to); return f.html ?? f.text; };
  await epub(n);
  for (const to of ['royalroad', 'scribblehub']) assert.match(copy(to), /<table style="border:1px solid[^>]*><tbody><tr><td style="[^"]*"><strong>Name<\/strong><\/td>/);
  for (const to of ['wattpad', 'patreon']) assert.ok(copy(to).includes('<p><strong>Name | <em>Rank</em></strong></p>\n<p>Mara | Vell | 4 &lt; 5</p>') && !copy(to).includes('<table'), copy(to));
  assert.ok(copy('ao3').includes('<pre>Name        | Rank\nMara | Vell | 4 &lt; 5\nTom         | &lt;b&gt;</pre>'), copy('ao3'));
  assert.equal(md.toText(TABLE), 'Before.\nName | Rank\nMara | Vell | 4 < 5\nTom | <b>\nAfter.');
  assert.equal(p('A | B\n\n---\n\nC'), '<p>A | B</p>\n<p class="scene-break">* * *</p>\n<p>C</p>', 'a line between words is no table');
});

test('links: the label, and the address only when it leads to the web', async () => {
  assert.equal(p('[a](https://example.com/"onclick="x)'), '<p>[a](https://example.com/”onclick=”x)</p>', 'an address has no quotes in it');
  assert.equal(p('Read [my *other* book](https://example.com/a_b_c?x=1&y=2 "Title") now.'), '<p>Read <a href="https://example.com/a_b_c?x=1&amp;y=2">my <em>other</em> book</a> now.</p>');
  assert.equal(p('*See <https://example.com/x>*'), '<p><em>See <a href="https://example.com/x">https://example.com/x</a></em></p>');
  for (const to of ['../Story%20Bible.md', 'javascript:alert(1)', 'mailto:a@b.c', 'data:text/html,x']) assert.equal(p(`See [this](${to}).`), '<p>See this.</p>', to);
  assert.equal(p('[See <https://a.example>, [b](https://b.example)](https://c.example)'), '<p><a href="https://c.example">See https://a.example, b</a></p>', 'no link inside a link');
  assert.equal(p('\\[Level 5\\](x) and [Level 5] (x)'), '<p>[Level 5](x) and [Level 5] (x)</p>');
  assert.equal(md.toText('Read [my *other* book](https://example.com) now.'), 'Read my other book now.');
  assert.equal(md.titleOf('# The [Pier](https://example.com)', 'f'), 'The Pier');
  await epub(novel('# A\n\n**See [a *b](https://example.com/?a=1&b=2) c* d**\n'));
});

test('pictures written into the text are left out, and the copy says so', () => {
  assert.equal(p('Look: ![the map](Art/my map (1).png) there.\n\n![x](y.png)\n\nEnd.'), '<p>Look: there.</p>\n<p>End.</p>');
  assert.equal(p('![[map.png]] A. !\\[\\[Maps/the\\_map.jpg|300\\]\\] Go![[The Pier]]'), '<p>A. Go!The Pier</p>');
  assert.equal(md.toText('A ![x](y.png) b.'), 'A b.');
  const n = novel('# A\n\n![x](y.png) Text. ![z](https://example.com/z.png)\n\n```\n![x](y.png)\n```\n', '# B\n\nText.\n');
  assert.match(publish.format(n, 'Chapters/01 File.md', 'royalroad').tip, /2 pictures in the text were left out/);
  assert.equal(publish.format(n, 'Chapters/02 File.md', 'royalroad').tip, publish.PLATFORMS.royalroad.tip);
});

test('a cover file that is gone stops the e-book with a message, like a missing map', async () => {
  const n = novel('# A\n\nx\n'), cover = path.join(n.root, 'gone.jpg'), out = path.join(n.root, 't.epub');
  book.saveBookSettings(n, { cover });
  await assert.rejects(book.epub(n, out), e => e.message.includes(cover) && /missing/.test(e.message) && /Book page/.test(e.message));
  assert.ok(!fs.existsSync(out));
  fs.writeFileSync(cover, Buffer.alloc(200));
  await book.epub(n, out);
  assert.ok((await JSZip.loadAsync(fs.readFileSync(out))).file('OEBPS/cover.jpg'));
});

test('author’s notes are proper, escaped HTML, and plain text stays plain', () => {
  const n = novel('# A\n\nText & more.\n'), rel = 'Chapters/01 File.md';
  publish.saveAuthorNotes(n, { defaultBefore: 'I <3 you & HP<b>x\nLine 2\n\nBye\n', defaultAfter: 'After', chapters: {} });
  const html = '<p>I &lt;3 you &amp; HP&lt;b&gt;x<br />Line 2</p>\n<p>Bye</p>\n<hr />\n<p>Text &amp; more.</p>\n<hr />\n<p>After</p>';
  assert.equal(publish.withNotes(publish.format(n, rel, 'royalroad')).html, html);
  assert.equal(publish.withNotes(publish.format(n, rel, 'royalroad')).text, 'I <3 you & HP<b>x\nLine 2\n\nBye\n\n---\n\nText & more.\n\n---\n\nAfter');
  assert.deepEqual(publish.withNotes(publish.format(n, rel, 'ao3')), { html: undefined, text: html }, 'AO3 takes the HTML as text');
  assert.equal(publish.withNotes(publish.format(n, rel, 'royalroad', { includeNotes: false })).html, '<p>Text &amp; more.</p>');
  assert.match(mainSource(), /'publish\.copy'[\s\S]{0,300}publish\.withNotes\(f\)/);
});

test('any mix of marks gives well-formed text for the e-book, and no tag the author typed', () => {
  const bits = ['*', '**', '***', '_', '__', '~~', '`', '``', '[', ']', '](', '(https://a.b/?x=1&y=2)', ')', '![', '[[', ']]', '|', '\n', '\n\n', '| a | b |\n|---|---|\n', '> ', '- ', '# ', '\\', '<script>', '&lt;script&gt;', '<!--', '-->', '```\n', '"', "'", '—', '...', ' ', 'a', 'B', '1', '┏━┓\n', '\u0001', '\ud83d', '---\n'];
  fc.assert(fc.property(fc.array(fc.constantFrom(...bits), { maxLength: 30 }), fc.constantFrom('aside', 'table', 'plain', 'pre'), (parts, statBlocks) => {
    const html = md.toHTML(parts.join(''), { statBlocks });
    assert.deepEqual(xmlErrors(`<body>${html}</body>`), []);
    assert.ok(!html.includes('<script'));
    md.toText(parts.join(''));
  }), { numRuns: 1500 });
});

test('the title and the number of words of a chapter are those readers get', () => {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-facts-')), 'Facts');
  n.write('Chapters/1.md', '# \\[Quest\\] A *start*\n\nOne two three. <!-- not these four words -->\n');
  assert.deepEqual(n.facts('Chapters/1.md'), { title: '[Quest] A start', words: 3, allWords: 6 });
});

test('the e-book and the PDF say how many pictures in the text they left out', async () => {
  const n = novel('# A\n\nOne. ![map](a.png)\n\nTwo.', '# B\n\n![[b.jpg]]\n\nThree.');
  assert.equal(book.printHTML(n, {}).pictures, 2);
  assert.equal((await book.epub(n, path.join(n.root, 'a.epub'))).pictures, 2);
});
