// "Show it in the Story Bible" (ADR 077): another page asks for a line, and the Write view scrolls to it once the file is loaded.
/** @type {{ rel: string, text: string, nth: number } | null} */
let wanted = null;

/** @param {string} line */
const plain = line => line.replace(/^\s*(?:[-*+]|\d+\.)\s+/, '').replace(/[*_`\\]/g, '').replace(/\s+/g, ' ').trim();

/** @param {string} rel @param {string} line the Markdown line to show @param {number} [nth] which one, when the same line stands there more than once */
export function askFor(rel, line, nth = 0) { wanted = { rel, text: plain(line), nth }; }
export function forgetJump() { wanted = null; }

/**
 * Scrolls to the line asked for, if this file is the one; the request is then forgotten.
 * @param {string} rel @param {ParentNode} root the page's editor area
 */
export function jumpTo(rel, root) {
  if (wanted?.rel !== rel) return false;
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
