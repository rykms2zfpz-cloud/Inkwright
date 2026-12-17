// Voice Lab C1 (ADR 060): EPUB import and cleaning. Fixtures are built here from invented text (no copyrighted text in
// the repo). Fuzzing (HANDOFF Part 11): random and damaged archives only ever fail with a plain EPUB_* error.
import { test } from 'vitest';
import { createRequire } from 'node:module';
import fc from 'fast-check';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const JSZip = require('jszip');

const epub = require('../electron/voice/epub.cjs');
const books = require('../electron/voice/books.cjs');
const { Firewall } = require('../electron/ai/guard.cjs');

const xhtml = (/** @type {string} */ body, title = '') => `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${title}</title></head><body>${body}</body></html>`;

/** A small EPUB. @param {{ author?: string, title?: string, files?: Record<string, string | Uint8Array>, spine?: string[], extraOpf?: string }} [o] */
async function makeEpub(o = {}) {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip');
  zip.file('META-INF/container.xml', '<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  const files = o.files ?? {
    'cover.xhtml': xhtml('<img src="c.jpg"/>', 'Cover'),
    'toc.xhtml': xhtml('<nav epub:type="toc"><ol><li><a href="ch1.xhtml">One</a></li><li><a href="ch2.xhtml">Two</a></li><li><a href="ch3.xhtml">Three</a></li></ol></nav>', 'Contents'),
    'copyright.xhtml': xhtml('<p>Copyright 2026 Test Author. All rights reserved.</p>', 'Copyright'),
    'ch1.xhtml': xhtml('<h1>Chapter 1: The Lighthouse</h1><p>The lamp had not been lit in years.</p><p>Mara climbed the stairs &amp; counted them: &#8220;one hundred&#8221;.</p><hr/><p>Morning came grey&mdash;and cold.</p><p>A/N: Thanks for reading! Join my Patreon for advance chapters.</p>', 'Chapter 1'),
    'ch2.xhtml': xhtml('<h2>Chapter 2</h2><p>She found the logbook&hellip; its pages were salt-stiff.</p><p>* * *</p><p>Night again.</p>', 'Chapter 2'),
    'afterword.xhtml': xhtml('<h1>Afterword</h1><p>Thank you all so much.</p>', 'Afterword'),
    'bonus.xhtml': xhtml('<p>A bonus map.</p>', 'Map'),
  };
  for (const [n, v] of Object.entries(files)) zip.file(`OEBPS/${n}`, v);
  const names = Object.keys(files);
  const spine = o.spine ?? names.map(n => (n === 'bonus.xhtml' ? `<itemref idref="${n}" linear="no"/>` : `<itemref idref="${n}"/>`));
  zip.file('OEBPS/content.opf', `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${o.title ?? 'The Keeper'}</dc:title><dc:creator>${o.author ?? 'Test Author'}</dc:creator><dc:language>en</dc:language></metadata>
    <manifest>${names.map(n => `<item id="${n}" href="${n}" media-type="application/xhtml+xml"/>`).join('')}${o.extraOpf ?? ''}</manifest>
    <spine>${spine.join('')}</spine><guide><reference type="copyright-page" href="copyright.xhtml"/></guide></package>`);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

test('a book becomes clean chapters: front and back matter dropped, paragraphs and scene breaks kept, author notes removed', async () => {
  const b = await epub.readEpub(await makeEpub(), { name: 'keeper.epub' });
  assert.equal(b.title, 'The Keeper');
  assert.equal(b.author, 'Test Author');
  assert.equal(b.language, 'en');
  assert.match(b.sha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(b.chapters.map(c => c.title), ['Chapter 1: The Lighthouse', 'Chapter 2']);
  const [one, two] = b.chapters;
  assert.equal(one.text, 'The lamp had not been lit in years.\n\nMara climbed the stairs & counted them: “one hundred”.\n\n* * *\n\nMorning came grey—and cold.');
  assert.equal(two.text, 'She found the logbook… its pages were salt-stiff.\n\n* * *\n\nNight again.');
  assert.equal(b.removedLines, 1, 'the A/N line');
  const reasons = Object.fromEntries(b.dropped.map(d => [d.href, d.reason]));
  assert.match(reasons['OEBPS/cover.xhtml'], /Cover|cover/);
  assert.match(reasons['OEBPS/toc.xhtml'], /toc|Contents/);
  assert.match(reasons['OEBPS/copyright.xhtml'], /copyright/i);
  assert.match(reasons['OEBPS/afterword.xhtml'], /Afterword/);
  assert.match(reasons['OEBPS/bonus.xhtml'], /linear="no"/);
  assert.equal(b.words, one.words + two.words);
});

test('encodings: a declared Windows-1252 chapter, UTF-16 with a byte-order mark, and broken UTF-8 all read', async () => {
  const cp1252 = Buffer.from(`<?xml version="1.0" encoding="windows-1252"?><html><body><h1>Caf\u00e9</h1><p>Na\u00efve \u0093quotes\u0094 here.</p></body></html>`, 'latin1');
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(xhtml('<p>Wide text, still fine.</p>').replace('utf-8', 'utf-16'), 'utf16le')]);
  const broken = Buffer.concat([Buffer.from('<html><body><p>Bad bytes '), Buffer.from([0xc3, 0x28, 0xe9]), Buffer.from(' end.</p></body></html>')]);
  const b = await epub.readEpub(await makeEpub({ files: { 'a.xhtml': cp1252, 'b.xhtml': utf16, 'c.xhtml': broken } }));
  assert.equal(b.chapters[0].title, 'Café');
  assert.match(b.chapters[0].text, /Naïve “quotes” here\./);
  assert.equal(b.chapters[1].text, 'Wide text, still fine.');
  assert.match(b.chapters[2].text, /^Bad bytes .* end\.$/);
});

test('links in the package never leave the archive', async () => {
  assert.equal(epub.inside('OEBPS', '../../etc/passwd'), null);
  assert.equal(epub.inside('OEBPS', '/abs.xhtml'), null);
  assert.equal(epub.inside('OEBPS', 'file:///c:/x.xhtml'), null);
  assert.equal(epub.inside('OEBPS', '..\\x.xhtml'), null);
  assert.equal(epub.inside('OEBPS', 'text/ch%201.xhtml#p3'), 'OEBPS/text/ch 1.xhtml');
  assert.equal(epub.inside('OEBPS', '../Text/ch.xhtml'), 'Text/ch.xhtml', 'up one level is still inside');
  const b = await epub.readEpub(await makeEpub({ files: { 'ch.xhtml': xhtml('<p>Safe story text here.</p>') }, extraOpf: '<item id="evil" href="../../../evil.xhtml"/>', spine: ['<itemref idref="evil"/>', '<itemref idref="ch.xhtml"/>'] }));
  assert.deepEqual(b.chapters.map(c => c.text), ['Safe story text here.']);
});

test('zip bombs, too many files, non-zips and empty books are refused in plain words', async () => {
  const bomb = await makeEpub({ files: { 'ch.xhtml': xhtml(`<p>${'a'.repeat(20 * 1024 * 1024)}</p>`) } });
  assert.ok(bomb.length < 200 * 1024, 'small on disk');
  await assert.rejects(epub.readEpub(bomb), (/** @type {any} */ e) => e.code === 'EPUB_TOO_BIG' && /unpacks to more than/.test(e.message));
  await assert.rejects(epub.readEpub(await makeEpub(), { limits: { entries: 3 } }), { code: 'EPUB_TOO_BIG' });
  await assert.rejects(epub.readEpub(Buffer.from('not a zip at all')), { code: 'EPUB_INVALID' });
  await assert.rejects(epub.readEpub(await makeEpub({ files: { 'toc.xhtml': xhtml('<p>x</p>', 'Contents') } })), { code: 'EPUB_EMPTY' });
});

test('fuzz: random bytes and damaged books fail only with EPUB_* errors, never crash or hang', async () => {
  const good = await makeEpub();
  const ok = (/** @type {any} */ e) => typeof e?.code === 'string' && e.code.startsWith('EPUB_');
  await fc.assert(fc.asyncProperty(fc.uint8Array({ maxLength: 4096 }), async bytes => {
    try { await epub.readEpub(Buffer.from(bytes)); } catch (e) { assert.ok(ok(e), String(e)); }
  }), { numRuns: 150 });
  await fc.assert(fc.asyncProperty(fc.array(fc.tuple(fc.nat(good.length - 1), fc.integer({ min: 0, max: 255 })), { minLength: 1, maxLength: 20 }), async flips => {
    const b = Buffer.from(good);
    for (const [i, v] of flips) b[i] = v;
    try { const r = await epub.readEpub(b); assert.ok(r.chapters.length > 0); } catch (e) { assert.ok(ok(e), String(e)); }
  }), { numRuns: 150 });
});

test('fuzz: any HTML gives tidy paragraphs (no tags, no empty paragraphs, no doubled scene breaks)', () => {
  fc.assert(fc.property(fc.array(fc.oneof(fc.constantFrom('<p>', '</p>', '<hr/>', '<br>', '<div>', '</div>', '&amp;', '&#x41;', '&#0;', '&bogus;', '***', '\n', ' '), fc.string({ maxLength: 20 })), { maxLength: 60 }), parts => {
    const t = epub.htmlToText(parts.join(''));
    for (const p of t ? t.split('\n\n') : []) {
      assert.ok(p.length > 0 && p === p.trim());
    }
    assert.ok(!/(^|\n\n)\* \* \*\n\n\* \* \*(\n\n|$)/.test(t));
  }), { numRuns: 300 });
});

test('several books: one corpus; different authors warn, "Doe, Jane" is Jane Doe, the same book counts once', async () => {
  const a = await epub.readEpub(await makeEpub({ author: 'Doe, Jane', title: 'One' }));
  const b = await epub.readEpub(await makeEpub({ author: 'Jane Doe', title: 'Two' }));
  const c = await epub.readEpub(await makeEpub({ author: 'Someone Else', title: 'Three' }));
  assert.deepEqual(epub.corpus([a, b]).warnings, []);
  assert.match(epub.corpus([a, b, c]).warnings.join(' '), /different authors/);
  const dup = epub.corpus([a, a]);
  assert.equal(dup.books.length, 1);
  assert.match(dup.warnings.join(' '), /twice/);
});

test('the book store keeps books in <userData>/voice-lab/books, lists them without text, and refuses odd ids', async () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-voicelab-'));
  const good = path.join(userData, 'keeper.epub');
  fs.writeFileSync(good, await makeEpub());
  const bad = path.join(userData, 'broken.epub');
  fs.writeFileSync(bad, 'nope');
  const r = await books.importFiles(userData, [good, bad, good]);
  assert.equal(r.added.length, 2, 'the same file twice is stored once (same id)');
  assert.equal(r.failed[0].file, 'broken.epub');
  const listed = books.list(userData);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].title, 'The Keeper');
  assert.equal(listed[0].chapters, 2);
  assert.ok(!JSON.stringify(listed).includes('lamp had not been lit'), 'the list carries no book text');
  assert.ok(fs.existsSync(path.join(userData, 'voice-lab', 'books', `${listed[0].sha256}.json`)));
  assert.match(books.get(userData, listed[0].sha256).chapters[0].text, /lamp had not been lit/);
  assert.throws(() => books.get(userData, '../../secrets'), { code: 'VOICE_ID' });
  assert.deepEqual(books.remove(userData, listed[0].sha256), []);
});

test('book text never goes to Claude: the voice-lab purpose is refused by the guard', () => {
  assert.throws(() => new Firewall().check({ purpose: 'voice-lab', text: 'The lamp had not been lit in years.' }), (/** @type {any} */ e) => e.code === 'CLAUDE_BLOCKED' && /stays on this PC/.test(e.message));
  assert.doesNotThrow(() => new Firewall().check({ purpose: 'brainstorm', text: 'hello' }));
});
