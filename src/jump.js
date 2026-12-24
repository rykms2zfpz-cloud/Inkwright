// "Show it in the Story Bible" (ADR 077): another page asks for a line, and the Write view scrolls to it once the file is loaded.
// Search (ADR 133) asks for a place instead: the nth match of a pattern.
/** @type {{ rel: string, text: string, nth: number, pattern?: string } | null} */
let wanted = null;

/** @param {string} line */
const plain = line => line.replace(/^\s*(?:[-*+]|\d+\.)\s+/, '').replace(/[*_`\\]/g, '').replace(/\s+/g, ' ').trim();

/** @param {string} rel @param {string} line the Markdown line to show @param {number} [nth] which one, when the same line stands there more than once */
export function askFor(rel, line, nth = 0) { wanted = { rel, text: plain(line), nth }; }
/** @param {string} rel @param {string} pattern from find.cjs @param {number} nth */
export function askForPlace(rel, pattern, nth) { wanted = { rel, text: '', nth, pattern }; }
export function forgetJump() { wanted = null; }

/**
 * Scrolls to the line asked for, if this file is the one; the request is then forgotten.
 * @param {string} rel @param {ParentNode} root the page's editor area
 */
export function jumpTo(rel, root) {
  if (wanted?.rel !== rel) return false;
  if (wanted.pattern) return toPlace(new RegExp(wanted.pattern, 'giu'), wanted.nth, root);
  const { text: want, nth } = wanted;
  const box = /** @type {HTMLTextAreaElement | null} */ (root.querySelector('textarea.md-area'));
  if (box) {
    const lines = box.value.split('\n'), n = lines.flatMap((l, i) => (plain(l) === want ? [i] : []))[nth];
    if (n === undefined) return false;
    wanted = null;
    const at = lines.slice(0, n).join('\n').length + (n ? 1 : 0);
    box.focus(); box.setSelectionRange(at, at + (lines[n] || '').length);
    box.scrollTop = box.scrollHeight * (n / lines.length) - box.clientHeight / 2;
    return true;
  }
  const el = [...root.querySelectorAll('.ProseMirror p, .ProseMirror li, .ebook li, .ebook p')].filter(e => !(e.tagName === 'P' && e.closest('li')) && plain(e.textContent || '') === want)[nth];
  if (!el) return false;
  wanted = null;
  el.scrollIntoView({ block: 'center' });
  // In the editor, the editor sets the selection: it takes the focus and would put its own back over one made in the page
  const editor = /** @type {any} */ (el.closest('.ProseMirror'))?.editor;
  if (editor) {
    const line = el.querySelector('p') || el, view = editor.view;
    editor.commands.setTextSelection({ from: view.posAtDOM(line, 0), to: view.posAtDOM(line, line.childNodes.length) });
    view.focus();
    return true;
  }
  const range = document.createRange(), sel = window.getSelection();
  range.selectNodeContents(el); sel?.removeAllRanges(); sel?.addRange(range);
  return true;
}

/**
 * Selects the nth match on the page. If the page shows fewer than the file has (one inside a link's address, say), the last one.
 * @param {RegExp} re @param {number} nth @param {ParentNode} root
 */
function toPlace(re, nth, root) {
  const box = /** @type {HTMLTextAreaElement | null} */ (root.querySelector('textarea.md-area'));
  if (box) {
    const all = [...box.value.matchAll(re)], m = all[nth] || all.at(-1);
    if (!m) return false;
    wanted = null;
    box.focus(); box.setSelectionRange(m.index, m.index + m[0].length);
    box.scrollTop = box.scrollHeight * (m.index / box.value.length) - box.clientHeight / 2;
    return true;
  }
  const editor = /** @type {any} */ (root.querySelector('.ProseMirror'))?.editor;
  if (editor) {
    /** @type {{ from: number, to: number }[]} */
    const all = [];
    editor.state.doc.descendants((/** @type {any} */ node, /** @type {number} */ pos) => {
      if (!node.isTextblock) return true;
      // one character per position, so that a place in the text is a place in the document
      for (const m of node.textBetween(0, node.content.size, '', ' ').matchAll(re)) all.push({ from: pos + 1 + m.index, to: pos + 1 + m.index + m[0].length });
      return false;
    });
    const at = all[nth] || all.at(-1);
    if (!at) return false;
    wanted = null;
    editor.commands.setTextSelection(at);
    editor.view.focus();
    const el = editor.view.domAtPos(at.from).node;
    (el.nodeType === 1 ? el : el.parentElement)?.scrollIntoView({ block: 'center' });
    return true;
  }
  const places = [...root.querySelectorAll('.ebook :is(p, li, h1, h2, h3, h4, pre, td)')].filter(e => !e.querySelector('p, li')).flatMap(e => [...(e.textContent || '').matchAll(re)].map(() => e));
  const el = places[nth] || places.at(-1);
  if (!el) return false;
  wanted = null;
  el.scrollIntoView({ block: 'center' });
  const range = document.createRange(), sel = window.getSelection();
  range.selectNodeContents(el); sel?.removeAllRanges(); sel?.addRange(range);
  return true;
}
