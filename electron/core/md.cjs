// A small Markdown → HTML converter for fiction: headings, paragraphs, *emphasis*, **strong**, scene breaks,
// block quotes, lists, and System windows (box-drawing lines) kept as monospaced blocks. Enough for chapters;
// no dependency, so the same output goes to the clipboard, EPUB and PDF.
const escHTML = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function inline(s, smart = true) {
  let t = escHTML(s);
  t = t.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1');
  t = t.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/__(.+?)__/g, '<strong>$1</strong>')
    .replace(/(^|[^\w*])\*(?!\s)(.+?)(?<!\s)\*(?!\w)/g, '$1<em>$2</em>').replace(/(^|[^\w])_(?!\s)(.+?)(?<!\s)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/~~(.+?)~~/g, '<del>$1</del>').replace(/`([^`]+)`/g, '<code>$1</code>');
  if (smart) {
    t = t.replace(/(^|[\s([—–-])&quot;/g, '$1“').replace(/&quot;/g, '”').replace(/(^|[\s([—–-])'/g, '$1‘').replace(/'/g, '’').replace(/\.\.\./g, '…').replace(/ -- /g, ' — ').replace(/--/g, '—');
  }
  return t;
}

const isBreak = l => /^\s*(\*\s*\*\s*\*|-{3,}|_{3,}|#{1}\s*#\s*#|~{3,}|◇+|⁂)\s*$/.test(l);
const isBox = l => /^\s*[┌│└├╔║╚╠╭╰┃━─]/.test(l);

/** opts: {smart, sceneBreak: html for a scene break, boxClass, dropFirstHeading, statBlocks: 'aside' | 'table' | 'plain' | 'pre' | 'narrated' (ADR 042)} */
function toHTML(md, opts = {}) {
  const { smart = true, sceneBreak = '<p class="scene-break">* * *</p>', boxClass = 'system', dropFirstHeading = false, statBlocks = 'aside' } = opts;
  const lines = String(md || '').replace(/\r\n?/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '').split('\n');
  const out = [];
  let para = [], list = null, quote = [], box = [], dropped = false;
  const flushPara = () => { if (para.length) { out.push(`<p>${inline(para.join(' '), smart)}</p>`); para = []; } };
  const flushList = () => { if (list) { out.push(`<${list.tag}>${list.items.map(i => `<li>${inline(i, smart)}</li>`).join('')}</${list.tag}>`); list = null; } };
  const flushQuote = () => { if (quote.length) { out.push(`<blockquote>${toHTML(quote.join('\n'), { ...opts, dropFirstHeading: false })}</blockquote>`); quote = []; } };
  const flushBox = () => { if (box.length) { out.push(`<pre class="${boxClass}">${escHTML(box.join('\n'))}</pre>`); box = []; } };
  const flushAll = () => { flushPara(); flushList(); flushQuote(); flushBox(); };
  let fenced = false;   // inside ``` … ```: a System window, kept exactly as written
  let stat = '';        // the fence's info when it is a LitRPG stat block (```stat-status, ADR 042)
  for (const raw of lines) {
    const l = raw.replace(/\s+$/, '');
    if (/^\s*```/.test(l)) {
      if (fenced) { fenced = false; if (stat) { out.push(require('./statblock.cjs').render(box.join('\n'), stat, statBlocks)); box = []; stat = ''; } else flushBox(); }
      else { flushAll(); fenced = true; const info = l.replace(/^\s*```/, '').trim(); stat = require('./statblock.cjs').kindOf(info) ? info : ''; }
      continue;
    }
    if (fenced) { box.push(l); continue; }
    if (isBox(l)) { flushPara(); flushList(); flushQuote(); box.push(l); continue; } else flushBox();
    if (/^\s*>/.test(l)) { flushPara(); flushList(); quote.push(l.replace(/^\s*>\s?/, '')); continue; } else flushQuote();
    if (!l.trim()) { flushPara(); flushList(); continue; }
    const h = l.match(/^(#{1,6})\s+(.*)$/);
    if (h && !isBreak(l)) {
      flushAll();
      if (dropFirstHeading && !dropped && h[1].length === 1) { dropped = true; continue; }
      out.push(`<h${h[1].length}>${inline(h[2], smart)}</h${h[1].length}>`);
      continue;
    }
    if (isBreak(l)) { flushAll(); out.push(sceneBreak); continue; }
    const li = l.match(/^\s*([-*+]|\d+[.)])\s+(.*)$/);
    if (li && !para.length) {
      const tag = /\d/.test(li[1]) ? 'ol' : 'ul';
      if (!list || list.tag !== tag) { flushList(); list = { tag, items: [] }; }
      list.items.push(li[2]);
      continue;
    }
    if (list) { flushList(); }
    // Each line is its own paragraph in web-serial prose unless it's a soft-wrapped continuation (lowercase start).
    if (para.length && !/^\s*[\p{Ll},;]/u.test(l)) flushPara();
    para.push(l.trim());
  }
  flushAll();
  return out.join('\n');
}

function toText(md) {
  return String(md || '').replace(/^---\n[\s\S]*?\n---\n/, '').replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/^#{1,6}\s+/gm, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/(^|[^\w*])\*(?!\s)(.+?)\*(?!\w)/g, '$1$2').replace(/^\s*>\s?/gm, '').trim();
}

/** "# Title" of a chapter, else the file name. */
function titleOf(md, fallback) { return (String(md).match(/^#\s+(.+)$/m) || [])[1]?.trim() || fallback; }

module.exports = { toHTML, toText, inline, escHTML, titleOf };
