// @vitest-environment jsdom
// What is in a file, or typed by the author, goes through the Write view and back without a loss (ADR 178).
import { afterAll, test, expect } from 'vitest';
import { Editor } from '@tiptap/core';
import { formats, markdownOf, toEditorMarkdown } from '../src/editorFormat.js';
import { sameMarkdown } from '../src/mdSafe.js';
import { TEXTS } from './fixtures/keepText.mjs';

const ed = new Editor({ extensions: formats(), content: '' });
afterAll(() => ed.destroy());
const open = md => { ed.commands.setContent(toEditorMarkdown(md)); return markdownOf(ed); };

/** What is on the screen: every block and every letter with its emphasis. Blanks beside an emphasis may belong to it or not. */
function screen() {
  const out = [];
  let last;
  ed.state.doc.descendants(n => {
    if (n.isText) { const m = n.marks.map(x => x.type.name).sort().join(); for (const ch of n.text) if (/\S/.test(ch)) { if (m !== last) out.push(`{${m}}`); last = m; out.push(ch); } }
    else { last = undefined; if (n.type.name !== 'paragraph' || n.childCount) out.push(`<${n.type.name}${n.attrs.level || ''}>`); }
  });
  return out.join('');
}

// The Write view cannot show these as they are. It says so, and the file opens in the Markdown view, which saves exactly what is typed (ADR 043).
const MARKDOWN_VIEW = ['brackets that look like a link', 'an address in angle brackets', 'a line that starts with four spaces', 'a code block with backticks', 'a page with a head of settings', 'a picture',
  'angle brackets', 'an unknown tag', 'an ampersand and entities', 'a greater-than kept as text', 'a comment', 'tags', 'two spaces after a full stop', 'a long numbered list'];

test.each(TEXTS)('%s', (name, md) => {
  const out = open(md), shown = screen();
  expect(sameMarkdown(md, out)).toBe(!MARKDOWN_VIEW.includes(name));
  if (MARKDOWN_VIEW.includes(name)) return;
  expect(open(out)).toBe(out);          // and the second time nothing changes any more
  expect(screen()).toBe(shown);
});

test('the headings of the Story Bible and the blank lines stay to the letter: other parts of Inkwright look for them', () => {
  for (const name of ['a heading with a number', 'a chapter heading', 'a chapter', 'a stat block', 'a system window between text', 'two paragraphs', 'line breaks inside a paragraph', 'scene breaks in a row', 'a year and a full stop', 'a table', 'a table with emphasis'])
    expect(open(TEXTS.find(([n]) => n === name)[1]).trim()).toBe(TEXTS.find(([n]) => n === name)[1]);
});

const text = (t, ...marks) => ({ type: 'text', text: t, ...(marks.length ? { marks: marks.map(type => ({ type })) } : {}) }), para = (...content) => ({ type: 'paragraph', content }), BR = { type: 'hardBreak' };
const cell = (type, ...c) => ({ type, content: [para(...c)] }), table = (...c) => ({ type: 'table', content: [{ type: 'tableRow', content: [cell('tableHeader', text('Name'))] }, { type: 'tableRow', content: [cell('tableCell', ...c)] }] });
const IN = {
  'a paragraph': (...c) => para(...c), 'a heading': (...c) => ({ type: 'heading', attrs: { level: 2 }, content: c }), 'a quote': (...c) => ({ type: 'blockquote', content: [para(...c)] }),
  'a list': (...c) => ({ type: 'bulletList', content: [{ type: 'listItem', content: [para(...c)] }] }), 'a numbered list': (...c) => ({ type: 'orderedList', content: [{ type: 'listItem', content: [para(...c)] }] }), 'a table': table,
};
/** Typed, saved, and opened again. */
function kept(...content) { ed.commands.setContent({ type: 'doc', content }); const was = screen(), md = markdownOf(ed); open(md); expect(screen(), md).toBe(was); return md; }

test.each(Object.entries(IN))('typed in %s: a line with bold or italic words keeps all its letters', (_name, block) => {
  for (const mark of ['bold', 'italic', 'strike']) {
    kept(block(text('lamp ', mark), text('burned on')));
    kept(block(text('The '), text('lamp ', mark), text('burned '), text('on', mark)));
    kept(block(text('lamp', mark)));
    kept(block(text('The '), text('lamp', mark)));
    kept(block(text('One', mark), text(' and '), text('two', mark)));
    kept(block(text(' lamp ', mark), text('on')));
  }
});

test('typed: signs that mean something in Markdown stay signs', () => {
  for (const [name, block] of Object.entries(IN)) for (const sign of ['# one', '- no', '+ one', '1984. A year', '1. one', '1) one', '1984.', '7)', '+', '#', 'Lamp #', 'C#', '> x', '===', '---', '~5', '&amp; and &copy;', 'a | b', 'a*b*c', '[key]', '<System>', '`x`', 'C:\\new']) {
    kept(block(text(sign)));
    kept(block(text('So '), text(sign, 'bold')));
    if (!/heading|table/.test(name)) kept(block(text('One.'), BR, text(sign), BR, text('End.')));
  }
});

test('typed: a table keeps every word, also with Enter or Shift+Enter in a cell, and with merged cells', () => {
  const words = () => markdownOf(ed).match(/[a-z]+/gi);
  const t = (/** @type {any[]} */ ...cells) => ed.commands.setContent({ type: 'doc', content: [table(text('x')), { type: 'table', content: [{ type: 'tableRow', content: [cell('tableHeader', text('Name')), cell('tableHeader', text('Role'))] }, { type: 'tableRow', content: cells }] }] });
  t({ type: 'tableCell', content: [para(text('salt')), para(text('rope'))] }, cell('tableCell', text('lamp'), BR, text('oil')));
  expect(words()).toEqual(['Name', 'x', 'Name', 'Role', 'salt', 'rope', 'lamp', 'oil']);
  const md = markdownOf(ed);
  expect(open(md)).toBe(md);
  expect(screen().match(/<table>/g)).toHaveLength(2);
  t({ type: 'tableCell', attrs: { colspan: 2 }, content: [{ type: 'bulletList', content: [{ type: 'listItem', content: [para(text('salt'))] }, { type: 'listItem', content: [para(text('rope'))] }] }] });
  expect(words()).toEqual(['Name', 'x', 'Name', 'Role', 'salt', 'rope']);
});

test('typed: a thousand mixed pages come back as they were', () => {
  let seed = 11;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); };
  const words = ['lamp', 'Salt & Sons', 'a*b', '1984.', '# one', '- no', '+1', '> x', '[key]', '<System>', '===', '“no,”', 'sea', 'it’s', '~5', 'x_y_z', '3 < 5', '&amp;', '|', '…'];
  const inline = br => { const out = [], n = 1 + rnd(5); for (let i = 0; i < n; i++) { out.push(text(words[rnd(words.length)] + (i < n - 1 ? ' ' : ''), ...['bold', 'italic', 'strike'].filter(() => rnd(4) === 0))); if (br && i < n - 1 && rnd(5) === 0) out.push(BR); } return out; };
  const names = Object.keys(IN);
  for (let i = 0; i < 1000; i++) { const name = names[rnd(names.length)]; kept(IN[name](...inline(!/heading|table/.test(name)))); }
});
