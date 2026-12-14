// Does the Write view keep a file as it is? The rich editor saves the whole file again after any change, so before the
// author types in it, Inkwright compares the file with what the editor would write (ADR 043). Differences that don't
// change what the reader sees (list markers, blank lines, escapes, table spacing, "---" vs "* * *") don't count.
// Anything else does: then the file opens in the Markdown view, which saves exactly what is typed.

const BREAK = /^\s*(\*\s*\*\s*\*|-{3,}|_{3,}|\*{3,})\s*$/;

/** One table row with its cells trimmed; the delimiter row as "---" cells. @param {string} l */
function tableRow(l) {
  const cells = l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
  return '| ' + cells.map(c => (/^:?-{3,}:?$/.test(c) ? '---' : c)).join(' | ') + ' |';
}

/** @param {string} md */
export function normalizeMarkdown(md) {
  const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n').map(l => l.replace(/\s+$/, ''));
  /** @type {string[]} */
  const out = [];
  let fence = false;
  for (let l of lines) {
    if (/^\s*```/.test(l)) { fence = !fence; out.push(l.trim()); continue; }
    if (fence) { out.push(l); continue; }
    if (BREAK.test(l)) l = '* * *';
    else if (/^\s*\|.*\|\s*$/.test(l)) l = tableRow(l);
    else {
      l = l.replace(/^(\s*)[*+](\s+)/, '$1-$2')                       // list markers
        .replace(/\\([!-/:-@[-`{-~])/g, '$1')                            // escapes
        .replace(/__(.+?)__/g, '**$1**').replace(/(^|[^\w_])_(?!\s)(.+?)(?<!\s)_(?!\w)/g, '$1*$2*');
    }
    if (!l.trim()) { out.push(''); continue; }
    out.push(l);
  }
  // drop blank lines between list items and around headings, then squeeze runs of blank lines
  const isItem = (/** @type {string | undefined} */ x) => !!x && /^\s*([-]|\d+[.)])\s+/.test(x);
  /** @type {string[]} */
  const kept = [];
  for (let i = 0; i < out.length; i++) {
    const l = out[i] ?? '';
    if (!l) {
      const prev = kept.at(-1), next = out.slice(i + 1).find(x => x);
      if (prev === '' || prev === undefined) continue;
      // next to a list item, a heading, a scene break or a table a blank line changes nothing; between two paragraphs
      // (or two quotes) it does
      const structural = (/** @type {string | undefined} */ x) => !!x && (isItem(x) || /^#{1,6}\s/.test(x) || x === '* * *' || x.startsWith('| '));
      if (structural(prev) || structural(next)) continue;
      kept.push('');
    } else kept.push(l);
  }
  while (kept.at(-1) === '') kept.pop();
  return kept.join('\n');
}

/** True when the two texts read the same. @param {string} a @param {string} b */
export function sameMarkdown(a, b) { return normalizeMarkdown(a) === normalizeMarkdown(b); }

/** The first line that differs, for the notice and for tests. @param {string} a @param {string} b */
export function firstDifference(a, b) {
  const x = normalizeMarkdown(a).split('\n'), y = normalizeMarkdown(b).split('\n');
  for (let i = 0; i < Math.max(x.length, y.length); i++) if (x[i] !== y[i]) return { line: i + 1, file: x[i] ?? '', editor: y[i] ?? '' };
  return null;
}
