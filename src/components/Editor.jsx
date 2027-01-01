import { useCallback, useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, forwardRef } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import { Extension } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import HorizontalRule from '@tiptap/extension-horizontal-rule';
import HardBreak from '@tiptap/extension-hard-break';
import Placeholder from '@tiptap/extension-placeholder';
import { TableKit } from '@tiptap/extension-table';
import { Markdown } from 'tiptap-markdown';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { sameMarkdown, firstDifference } from '../mdSafe.js';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

const flagKey = new PluginKey('inkwright-flags'), readKey = new PluginKey('inkwright-reading');

/** A layer of highlights over the text: set as a whole, and moved along when the text changes. */
const layer = (/** @type {string} */ name, /** @type {PluginKey} */ key) => Extension.create({
  name,
  addProseMirrorPlugins() {
    return [new Plugin({
      key,
      state: {
        init: () => DecorationSet.empty,
        apply(tr, old) {
          const meta = tr.getMeta(key);
          if (meta) return DecorationSet.create(tr.doc, meta);
          return tr.docChanged ? old.map(tr.mapping, tr.doc) : old;
        },
      },
      props: { decorations(state) { return key.getState(state); } },
    })];
  },
});
/** Highlights style flags. Flags carry offsets into `plainText(doc)`; we map them to document positions. */
const Flags = layer('flags', flagKey);
/** The sentence that is being read aloud (ADR 139). */
const Reading = layer('reading', readKey);

/** Marks the paragraph (or table, or list) the cursor is in, for "dim the other paragraphs". */
const Here = Extension.create({
  name: 'here',
  addProseMirrorPlugins() {
    return [new Plugin({ props: { decorations({ doc, selection: { $from } }) {
      return $from.depth ? DecorationSet.create(doc, [Decoration.node($from.before(1), $from.after(1), { class: 'here' })]) : null;
    } } })];
  },
});

/** Plain text of the doc, blocks joined by blank lines, headings prefixed "# ", plus a map back to positions. */
export function plainText(doc) {
  const segs = [];
  let text = '';
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    if (text) text += '\n\n';
    if (node.type.name === 'heading') text += '#'.repeat(node.attrs.level || 1) + ' ';
    const t = node.textBetween(0, node.content.size, undefined, '\n');
    segs.push({ start: text.length, pos: pos + 1, len: t.length });
    text += t;
    return false;
  });
  const toPos = off => {
    for (const s of segs) if (off >= s.start && off <= s.start + s.len) return s.pos + (off - s.start);
    return null;
  };
  const toOff = pos => { for (const s of segs) if (pos <= s.pos + s.len) return s.start + Math.max(0, pos - s.pos); return text.length; };
  return { text, toPos, toOff };
}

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

/** The curly form of a typed " or '. `before` is the paragraph up to the cursor. After a dash the quote ends the words that broke off when a quote is open, otherwise it starts new ones. */
export function typedQuote(before, key) {
  const [open, close] = key === '"' ? ['“', '”'] : ['‘', '’'], last = before.slice(-1);
  if (!/[—–-]/.test(last)) return !last || /[\s([{]/.test(last) ? open : close;
  let inside = false;
  // An apostrophe within a word opens and closes nothing.
  for (const m of before.matchAll(key === '"' ? /[“”„"]/g : /[‘’'](?!(?<=\p{L}.)\p{L})/gu)) inside = m[0] === key ? !inside : m[0] !== close;
  return inside ? close : open;
}

const SmartQuotes = Extension.create({
  name: 'smartQuotes',
  addOptions: () => ({ enabled: true }),
  addInputRules() { return []; },
  addKeyboardShortcuts() {
    if (!this.options.enabled) return {};
    const quote = key => ({ editor }) => {
      const { $from } = editor.state.selection;
      return editor.commands.insertContent(typedQuote($from.parent.textBetween(0, $from.parentOffset, undefined, ' '), key));
    };
    return { '"': quote('"'), "'": quote("'") };
  },
});

/** How long typed words may wait before the page gets the chapter as Markdown (ADR 175). */
const SEND_MS = 300;

/** `onType`: at every key. `onChange`: the whole text, at most every 0.3 s while typing and at once on `send()` or when the editor goes away. */
const Editor = forwardRef(function Editor({ markdown, onChange, onType, flags, settings, onSelection, placeholder, onFidelity }, ref) {
  const lastSet = useRef(null);
  // Writing 15 000 words as Markdown takes longer than a key may, so it is not done at every key (ADR 175).
  const unsent = useRef(null), sendTimer = useRef(undefined), sent = useRef(/** @type {string[]} */ ([])), heard = useRef({ onChange, onType });
  useLayoutEffect(() => { heard.current = { onChange, onType }; });
  const send = useCallback(() => {
    clearTimeout(sendTimer.current); sendTimer.current = undefined;
    const ed = unsent.current;
    if (!ed) return;
    let md = fromEditorMarkdown(ed.storage.markdown.getMarkdown());
    if (!md.endsWith('\n')) md += '\n';
    unsent.current = null;
    sent.current = [...sent.current.slice(-3), md];
    heard.current.onChange?.(md);
  }, []);
  useLayoutEffect(() => send, [send]);   // the editor goes away (another page, another view): its last words go out first
  // ADR 043: would the editor write this file back as it is? Reported once per text it is given.
  const check = (ed, src) => { if (!onFidelity) return; const md = fromEditorMarkdown(ed.storage.markdown.getMarkdown()); onFidelity(sameMarkdown(src, md) ? null : firstDifference(src, md)); };
  // Typewriter (ADR 089): after a key press the line with the cursor goes to the middle. Never after a click: the text would jump away under the mouse.
  const typewriter = useRef(false), typed = useRef(false);
  useEffect(() => { typewriter.current = !!settings.typewriter; }, [settings.typewriter]);
  const centre = ed => {
    if (!typewriter.current || !typed.current) return;
    requestAnimationFrame(() => {
      const box = ed.isDestroyed ? null : ed.view.dom.closest('.editor-scroll');
      if (!box || !ed.view.hasFocus()) return;
      const at = ed.view.coordsAtPos(ed.state.selection.head), r = box.getBoundingClientRect();
      box.scrollTop += (at.top + at.bottom) / 2 - (r.top + r.height / 2);
    });
  };
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false, horizontalRule: false, hardBreak: false }),
      TableKit.configure({ table: { resizable: false } }),   // Story Bible tables (cast, glossary, threads) stay tables
      LineBreak,
      SceneBreak,
      Placeholder.configure({ placeholder: placeholder || 'Start writing…' }),
      Markdown.configure({ html: false, breaks: true, tightLists: true, transformPastedText: true, linkify: false }),
      SmartQuotes.configure({ enabled: settings.smartQuotes }),
      Flags,
      Reading,
      Here,
    ],
    content: toEditorMarkdown(markdown),
    onCreate: ({ editor }) => check(editor, markdown),
    editorProps: { handleDOMEvents: { keydown: () => { typed.current = true; return false; }, mousedown: () => { typed.current = false; return false; } }, attributes: { spellcheck: 'true', class: 'prose', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Chapter text' } },
    onUpdate: ({ editor }) => {
      unsent.current = editor;
      sendTimer.current ??= setTimeout(send, SEND_MS);
      heard.current.onType?.();
      centre(editor);
    },
    onSelectionUpdate: ({ editor }) => {
      const { from, to } = editor.state.selection;
      onSelection?.(from === to ? '' : editor.state.doc.textBetween(from, to, '\n\n'));
      centre(editor);
    },
  });

  const checkNew = useEffectEvent(check);
  useEffect(() => {
    if (!editor || markdown === lastSet.current || sent.current.includes(markdown)) return;   // its own text coming back, perhaps older than what is typed by now
    lastSet.current = markdown;
    editor.commands.setContent(toEditorMarkdown(markdown), { emitUpdate: false });
    checkNew(editor, markdown);
  }, [markdown, editor]);

  useEffect(() => {
    if (!editor) return;
    const { toPos } = plainText(editor.state.doc);
    const decos = [];
    for (const f of flags || []) {
      const a = toPos(f.index), b = toPos(f.index + f.length);
      if (a == null || b == null || b <= a) continue;
      decos.push(Decoration.inline(a, b, { class: `flag ${f.cls || ''}`, title: f.message, 'data-flag': f.id }));
    }
    editor.view.dispatch(editor.state.tr.setMeta(flagKey, decos));
  }, [flags, editor]);

  useImperativeHandle(ref, () => ({
    editor,
    send,
    text: () => (editor ? plainText(editor.state.doc).text : ''),
    select(index, length) {
      if (!editor) return;
      const { toPos } = plainText(editor.state.doc);
      const a = toPos(index), b = toPos(index + length);
      if (a == null) return;
      editor.chain().focus().setTextSelection({ from: a, to: b ?? a }).scrollIntoView().run();
    },
    /** Marks the sentence that is read and keeps it in sight; a length of 0 takes the mark away. The cursor stays where it is. */
    mark(index, length) {
      if (!editor || editor.isDestroyed) return;
      const { toPos } = plainText(editor.state.doc), a = toPos(index), b = toPos(index + length);
      editor.view.dispatch(editor.state.tr.setMeta(readKey, length && a != null && b != null ? [Decoration.inline(a, b, { class: 'reading' })] : []));
      const box = editor.view.dom.closest('.editor-scroll');
      if (!length || a == null || !box) return;
      const at = editor.view.coordsAtPos(a), r = box.getBoundingClientRect();
      if (at.top < r.top + r.height * 0.1 || at.bottom > r.top + r.height * 0.75) box.scrollTop += at.top - (r.top + r.height * 0.3);
    },
    marked() { const d = editor && !editor.isDestroyed ? readKey.getState(editor.state).find()[0] : null; if (!d) return null; const { toOff } = plainText(editor.state.doc); return { start: toOff(d.from), end: toOff(d.to) }; },
    cursor: () => (editor ? plainText(editor.state.doc).toOff(editor.state.selection.head) : 0),
    marking: () => (editor ? editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to, ' ').trim() : ''),   // the words the author has selected
    replace(index, length, text) {
      const { toPos } = plainText(editor.state.doc);
      const a = toPos(index), b = toPos(index + length);
      if (a == null || b == null) return false;
      editor.chain().focus().insertContentAt({ from: a, to: b }, text).run();
      return true;
    },
    // LitRPG stat block (ADR 042): a code block whose language is stat-<kind>; saved as ```stat-<kind> in the file
    insertStatBlock(kind, body) { editor.chain().focus().insertContent({ type: 'codeBlock', attrs: { language: 'stat-' + kind }, content: [{ type: 'text', text: body }] }).run(); },
    replaceSelection(md) { editor.chain().focus().insertContent(toEditorMarkdown(md)).run(); },
    /** The selected passage as Markdown, so *italics* survive a rewrite (ADR 149). */
    selectionText() {
      const { from, to, empty, $from, $to } = editor.state.selection;
      if (empty) return '';
      const md = fromEditorMarkdown(editor.storage.markdown.serializer.serialize(editor.state.doc.cut(from, to))).trim();
      return $from.sameParent($to) ? md.replace(/^#{1,6} /, '') : md;   // words from inside a heading are not a heading
    },
    textBefore(n = 3000) { const { from } = editor.state.selection; return editor.state.doc.textBetween(Math.max(0, from - n), from, '\n\n'); },
    command(name, attrs) { editor.chain().focus()[name](attrs).run(); },
    isActive: (n, a) => editor?.isActive(n, a),
  }), [editor, send]);

  return <EditorContent editor={editor} className="editor-content" style={{ '--editor-font': settings.editorFont, '--editor-size': `${settings.editorSize}px`, '--line-width': `${settings.lineWidth}px` }} />;
});

export default Editor;
