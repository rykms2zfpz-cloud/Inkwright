// How a chapter goes from its Markdown file into the editor and back. Kept apart from the editor's page, so that the collection of texts
// in test/keepText.test.mjs can go the whole way in and out (ADR 178).
import StarterKit from '@tiptap/starter-kit';
import HorizontalRule from '@tiptap/extension-horizontal-rule';
import HardBreak from '@tiptap/extension-hard-break';
import Heading from '@tiptap/extension-heading';
import { Table, TableKit } from '@tiptap/extension-table';
import Text from '@tiptap/extension-text';
import { Markdown } from 'tiptap-markdown';
import { MarkdownSerializerState } from 'prosemirror-markdown';

// Scene breaks stay "* * *" in the file (tiptap-markdown would write "---").
const SceneBreak = HorizontalRule.extend({
  addStorage() { return { markdown: { serialize(state, node) { state.write('* * *'); state.closeBlock(node); }, parse: {} } }; },
});

// A line break inside a paragraph stays a plain newline in the file (web serials often use them), not a backslash.
const LineBreak = HardBreak.extend({
  addStorage() {
    return { markdown: { serialize(state, node, parent, index) {
      for (let i = index + 1; i < parent.childCount; i++) if (parent.child(i).type !== node.type) {
        // Inside a paragraph the text is collected first and the block's prefix ("> " in a quote) is added to every
        // line at the end. write() would add the prefix here too, so quotes grew a ">" on every save.
        if (state.inlineContext) state.inlineContext.text += '\n'; else state.write('\n');
        return;
      }
    }, parse: {} } };
  },
});

// Signs that would mean something in Markdown get a backslash. The library does it for a paragraph's first line; a line after a line break begins anew.
const Words = Text.extend({
  addStorage() {
    return { markdown: { serialize(state, node) {
      const before = state.inlineContext, line = /\n[ \t]*$/.test(before?.text || ''), first = line || !!before?.start && !before.text;   // `start` is false in a heading: "## 1. Core"
      let t = node.text.replace(/&(?=#?\w+;)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      // within a paragraph only a number 1 begins a list: "1984. A good year" stays as it is
      const list = first && !(line && /^\s*(?!1[.)])\d+[.)]/.test(t));
      t = state.esc(t, list);
      if (list) t = t.replace(/^(\s*\d+)([.)])(?=\s|$)/, '$1\\$2').replace(/^(\s*)\+$/, '$1\\+');
      if (line) t = t.replace(/^(\s*)(?==+\s*$)/, '$1\\');
      state.text(t, false);
    }, parse: {} } };
  },
});

// Markdown takes a "#" at the end of a heading away: "Lamp #" would become "Lamp".
const Title = Heading.extend({
  addStorage() {
    return { markdown: { serialize(state, node) {
      state.write(`${'#'.repeat(node.attrs.level)} `);
      state.renderInline(node, false);
      state.out = state.out.replace(/([ \t])(#+)$/, '$1\\$2');
      state.closeBlock(node);
    }, parse: {} } };
  },
});

// A table in Markdown has one line per row. tiptap-markdown gives up on a cell with two paragraphs or a merged one and writes "[table]".
const Rows = Table.extend({
  addStorage() {
    return { markdown: { serialize(state, node) {
      let wide = 0;
      node.forEach(row => { let n = 0; row.forEach(c => { n += c.attrs.colspan || 1; }); wide = Math.max(wide, n); });
      node.forEach((row, _at, i) => {
        /** @type {string[]} */
        const cells = [];
        row.forEach(c => { cells.push(inCell(state, c), ...Array(Math.max(0, (c.attrs.colspan || 1) - 1)).fill('')); });
        while (cells.length < wide) cells.push('');
        state.write(`| ${cells.join(' | ')} |`); state.ensureNewLine();
        if (!i) { state.write(`| ${cells.map(() => '---').join(' | ')} |`); state.ensureNewLine(); }
      });
      state.closeBlock(node);
    }, parse: {} } };
  },
});
/** The package describes the constructor as private. @param {any} nodes @param {any} marks @param {any} options @returns {any} */
const serializer = (nodes, marks, options) => Reflect.construct(MarkdownSerializerState, [nodes, marks, options]);
/** A cell on one line, whatever it holds. */
function inCell(state, cell) {
  /** @type {string[]} */
  const parts = [];
  cell.descendants(n => {
    if (!n.isTextblock) return true;
    const own = serializer(state.nodes, state.marks, state.options);
    own.renderInline(n);
    parts.push(own.out.trim());
    return false;
  });
  return parts.filter(Boolean).join(' ').replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|');
}

// System windows (box-drawing blocks) are held as verbatim code blocks in the editor so no space or line changes.
const BOX_LINE = /^\s*[┌│└├╔║╚╠╭╰┃┏┗┣]/;
export function toEditorMarkdown(md) {
  const out = [];
  let box = [];
  const flush = () => { if (box.length) { out.push('```system', ...box, '```'); box = []; } };
  for (const line of String(md).split('\n')) {
    if (BOX_LINE.test(line)) { if (!box.length && out.length && out[out.length - 1].trim()) out.push(''); box.push(line); continue; }
    if (box.length) { flush(); if (line.trim()) out.push(''); }
    out.push(line);
  }
  flush();
  return out.join('\n');
}
function fromEditorMarkdown(md) {
  return String(md).replace(/```system\n([\s\S]*?)\n?```/g, (_, body) => body);
}

/** What a chapter can hold, and its Markdown. */
export const formats = () => [
  StarterKit.configure({ link: false, horizontalRule: false, hardBreak: false, text: false, heading: false }),
  Words,
  Title,
  TableKit.configure({ table: false }), Rows.configure({ resizable: false }),   // Story Bible tables (cast, glossary, threads) stay tables
  LineBreak,
  SceneBreak,
  Markdown.configure({ html: false, breaks: true, tightLists: true, transformPastedText: true, linkify: false }),
];

/** The text of the editor, or of a part of it, as it goes into the file. @param {any} editor @param {any} [part] */
export function markdownOf(editor, part) {
  // The library below tiptap-markdown writes. tiptap-markdown's own version of it cut off the first letters of a heading, quote, list item or cell that ended with bold words (ADR 178).
  const { nodes, marks } = editor.storage.markdown.serializer;
  const state = serializer(nodes, marks, { hardBreakNodeName: 'hardBreak' });
  state.renderContent(part || editor.state.doc);
  return fromEditorMarkdown(state.out);
}
