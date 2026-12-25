// What comes in from other programs, and what goes out as text: found by a review with real files (25 December).
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const { split, fromWord } = require('../electron/core/importChapters.cjs'), md = require('../electron/core/md.cjs'), release = require('../electron/core/release.cjs');
const { fromMarkdown } = require('../electron/builders/importCast.cjs'), stat = require('../electron/core/statblock.cjs');
const by = 'w:id="1" w:author="Ed" w:date="2026-12-01T10:00:00Z"', r = t => `<w:r><w:t xml:space="preserve">${t}</w:t></w:r>`, p = (x, pr = '') => `<w:p w:rsidR="1">${pr}${x}</w:p>`;
const word = x => fromWord(`<w:document><w:body>${x}</w:body></w:document>`), head = '<w:pPr><w:pStyle w:val="Heading1"/></w:pPr>', cut = `<w:pPr><w:rPr><w:del ${by}/></w:rPr></w:pPr>`;

test('Word with Track Changes: a deleted paragraph end joins two paragraphs and takes nothing else with it', () => {
  const del = `<w:del ${by}><w:r><w:delText>very </w:delText></w:r></w:del>`;
  assert.equal(word(p(r('One'), head) + p(r('Mara opened the door.'), cut) + p(r('The hall was empty.')) + p(r('Two'), head) + p(r('She drew her sword.')) + p(r('It was ') + del + r('cold.'))),
    '# One\n\nMara opened the door. The hall was empty.\n\n# Two\n\nShe drew her sword.\n\nIt was cold.');
  assert.equal(word(p(r('a')) + p(`<w:del ${by}><w:r><w:delText>gone</w:delText></w:r></w:del>`, cut) + p(r('b'))), 'a\n\nb');
  assert.equal(word(p(`<w:moveFrom ${by}>${r('The bell rang.')}</w:moveFrom>`) + p(r('Middle.')) + p(`<w:moveTo ${by}>${r('The bell rang.')}</w:moveTo>`)), 'Middle.\n\nThe bell rang.');
});

test('Word: the words of a text box come after its paragraph, and the paragraph stays whole', () => {
  const box = `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><w:txbxContent>${p(r('[Level up!]'))}${p(r('HP: 10'))}</w:txbxContent></w:drawing></mc:Choice><mc:Fallback><w:pict><w:txbxContent>${p(r('[Level up!]'))}</w:txbxContent></w:pict></mc:Fallback></mc:AlternateContent></w:r>`;
  assert.equal(word(p(box + r('Mara stared.')) + p(r('Next.'))), 'Mara stared.\n\n[Level up!]\n\nHP: 10\n\nNext.');
  assert.equal(word(`<w:p w:rsidR="1"/>${p(r('a'))}<w:p/>${p(r('b'))}`), 'a\n\nb');
});

test('Markdown from Obsidian: the properties stay out of the story; a scene break on top stays in', () => {
  assert.deepEqual(split('---\ntags: [draft]\nstatus: done\n---\n# The Ledger\n\nMara read.', 'x.md'), [{ title: 'The Ledger', text: 'Mara read.' }]);
  assert.deepEqual(split('---\r\ntags: [draft]\r\n---\r\n# One\r\n\r\na\r\n\r\n# Two\r\n\r\nb', 'x.md').map(c => c.text), ['a', 'b']);
  assert.match(split('---\nMara read.\n---\nLater.', 'x.md')[0].text, /Mara read/);
  assert.deepEqual(split('# One\n\n```\n# HP: 5\n```\n\n# Two\n\nb', 'x.md').map(c => c.title), ['One', 'Two']);
});

test('plain text: a sentence that starts with a year is no list', () => {
  const [c] = split('Rain.\n\n2025. A new year.', 'x.txt');
  assert.equal(md.toHTML(c.text), '<p>Rain.</p>\n<p>2025. A new year.</p>');
});

test('numbered lists keep their numbers, with empty lines and after a sentence', () => {
  assert.equal(md.toHTML('1. One\n\n2. Two\n\n3. Three'), '<ol><li>One</li><li>Two</li><li>Three</li></ol>');
  assert.equal(md.toHTML('1. One\n2. Two\n\nMara read on.\n\n3. Three'), '<ol><li>One</li><li>Two</li></ol>\n<p>Mara read on.</p>\n<ol start="3"><li>Three</li></ol>');
  assert.equal(md.toHTML('- a\n\nText'), '<ul><li>a</li></ul>\n<p>Text</p>');
});

test('an emptied heading shows nothing, a lone # between scenes is a break, and so are five stars', () => {
  const brk = '<p class="scene-break">* * *</p>';
  assert.equal(md.toHTML('# \n\nMara read.'), '<p>Mara read.</p>');
  assert.equal(md.toHTML('#\n\nMara read.', { dropFirstHeading: true }), '<p>Mara read.</p>');
  assert.equal(md.toHTML('A\n\n## \n\nB'), '<p>A</p>\n<p>B</p>');
  assert.equal(md.toHTML('A\n\n#\n\nB'), `<p>A</p>\n${brk}\n<p>B</p>`);
  assert.equal(md.toHTML('A\n\n* * * * *\n\nB'), `<p>A</p>\n${brk}\n<p>B</p>`);
});

test('the cast from a story bible: "Appearance" is nobody, and neither is "Main characters"', () => {
  const people = fromMarkdown('# Bible\n\n## Cast\n\n### Mara Vell (19)\n\nA courier.\n\n#### Appearance\n\nRed hair.\n\n#### Backstory\n\nLeft home at age 12.\n\n### Tomas\n\n#### Looks\n\nTall.\n\n- Age: 40\n\n## Places\n\n### Aldgate\n');
  assert.deepEqual(people.map(c => [c.name, c.age]), [['Mara Vell', '19'], ['Tomas', '40']]);
  assert.match(people[0].text, /Red hair[\s\S]*Left home/);
  assert.deepEqual(fromMarkdown('## Characters\n\n### Main\n\n#### Mara\n\nx\n\n#### Tomas\n\ny\n\n### Villains\n\n#### Odo\n\nz\n').map(c => c.name), ['Mara', 'Tomas', 'Odo']);
});

test('statistics: one order of day and month for the whole file, empty cells are no 0, and unreadable dates are said', () => {
  const days = (csv, posted = []) => release.importStats(csv, posted.map(date => ({ date })));
  assert.deepEqual(days('Date,Views\n04/12/2026,10\n05/12/2026,90\n13/12/2026,95').days.map(d => d.day), ['2026-12-04', '2026-12-05', '2026-12-13']);
  assert.deepEqual(days('Date,Views\n04/12/2026,10\n05/12/2026,90').days.map(d => d.day), ['2026-12-04', '2026-12-05']);   // days in a row
  assert.deepEqual(days('Date,Views\n12/04/2026,10\n12/31/2026,90').days.map(d => d.day), ['2026-12-04', '2026-12-31']);
  assert.deepEqual(days('Date;Aufrufe\n04.12.2026;1.234\n05.12.2026;900').days.map(d => d.value), [1234, 900]);
  assert.deepEqual(days('Date,Views\n"Dec 4, 2026",10\n"Dec 5, 2026",90').days.map(d => d.day), ['2026-12-04', '2026-12-05']);
  assert.deepEqual(days('Date,Views\n2026-12-04,10\n2026-12-05,\n2026-12-06,30').days.map(d => d.value), [10, 30]);
  assert.match(days('Date,Views\n2026-12-04,10\nTotal,40').message, /1 row was left out/);
  assert.throws(() => days('Date,Views\nMonday,10\nTuesday,9'), /can’t be read \(for example “Monday”\)/);
});

test('an empty stat block does not swallow the story when it is read aloud', () => {
  const said = stat.narrateMarkdown('A\n\n```stat-notice\n```\n\nMara ran.\n\n```stat-skill\nRank: 2\n```\n\nB');
  assert.match(said, /Mara ran\.[\s\S]*B$/); assert.doesNotMatch(said, /```|Notice/);
});
