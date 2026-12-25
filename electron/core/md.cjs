// A small Markdown → HTML converter for fiction: headings, paragraphs, *emphasis*, **strong**, scene breaks,
// block quotes, lists, and System windows (box-drawing lines) kept as monospaced blocks. Enough for chapters;
// no dependency, so the same output goes to the clipboard, EPUB and PDF.
// Characters XML forbids would make the whole e-book unreadable. \v is Word's line break, so it leaves a space.
const clean = (/** @type {unknown} */ s) => String(s).replace(/[\v\f]/g, ' ').replace(/[^\P{Cc}\t\n\r]|[\ufffe\uffff\p{Cs}]/gu, '');
const escHTML = (/** @type {unknown} */ s) => clean(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- the text of a line ----------
// The editor saves "[Level 5]" as "\[Level 5\]" and "<" as "&lt;"; both are undone here, once, and escHTML escapes the result again.
/** @type {Record<string, string>} */
const ENTITY = { '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"' };
// A picture: ![alt](file), or ![[file.png]].
const PICTURE = /!\[(?:\\.|[^[\]\\\n])*\]\((?:\\.|[^()\\\n]|\([^()\n]*\))*\)|!(?:\\?\[){2}[^\]|\n]+\.(?:png|jpe?g|gif|webp|svg|bmp)(?:\|[^\]\n]*?)?(?:\\?\]){2}/;
const TOKEN = new RegExp([
  `(?<picture>${PICTURE.source})`,
  /(?:\\?\[){2}(?<page>[^\]|\n]+?)(?:\|(?<shown>[^\]\n]+?))?(?:\\?\]){2}/,   // [[page|shown]]: a link for the author
  /(?<tick>`+)(?!`)(?<code>[^\n]+?)(?<!`)\k<tick>(?!`)/, /\[(?<label>(?:\\.|[^[\]\\\n]|\[[^[\]\n]*\])*)\]\(\s*<?(?<to>(?:\\.|[^\s()\\<>"]|\([^\s()]*\))*)>?(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/, /<(?<url>https?:\/\/[^\s<>]+)>/,
  /\\(?<char>[!-/:-@[-`{-~])/, /(?<entity>&(?:lt|gt|amp|quot);)/, /(?<run>\*+|_+|~~+)/, /\n/,
].map(r => (typeof r === 'string' ? r : r.source)).join('|'), 'g');

/** @typedef {{ v: string, raw?: boolean, code?: boolean, tag?: string, open?: boolean, close?: boolean, used?: boolean, href?: string, end?: number }} Token */

/** The marks in a run of * _ or ~, each with whether it may open or close. @param {string} run @param {string} before @param {string} after @returns {Token[]} */
function marks(run, before, after) {
  const c = run.charAt(0), n = run.length;
  if (n > 3 || (c === '~' && n !== 2)) return [{ v: run }];
  // snake_case and 2*3*4 are no italics
  const inWord = c === '_' ? /[\p{L}\p{N}]/u : /\d/;
  const single = { v: c, tag: 'em', open: /\S/.test(after) && !inWord.test(before), close: /\S/.test(before) && !inWord.test(after) };
  const double = { v: c + c, tag: c === '~' ? 'del' : 'strong', open: !!after && !(c === '_' && inWord.test(before)), close: !(c === '_' && inWord.test(after)) };
  return n === 1 ? [single] : n === 2 ? [double] : [double, single];
}

/** @param {string} s @returns {Token[]} */
function tokens(s) {
  /** @type {Token[]} */
  const out = [];
  let at = 0;
  const text = (/** @type {string} */ v, o = {}) => { if (v) out.push({ v, ...o }); };
  for (const m of s.matchAll(TOKEN)) {
    const g = m.groups || {};
    text(s.slice(at, m.index));
    at = m.index + m[0].length;
    if (g.picture) { if (!out.length || /\s$/.test(out.at(-1)?.v ?? '')) at += (s.slice(at).match(/^[ \t]+/) || [''])[0].length; }
    else if (g.page) out.push(...tokens(g.shown || g.page));
    else if (g.label !== undefined || g.url) {
      /** @type {Token[]} */
      const inside = g.url ? [{ v: g.url, raw: true }] : tokens(g.label ?? '').map(({ href: _, ...t }) => t);   // no link inside a link
      const href = g.url || (g.to ?? '').replace(/\\([!-/:-@[-`{-~])/g, '$1').replace(/&(?:lt|gt|amp|quot);/g, e => ENTITY[e] ?? e);
      if (inside[0] && /^https?:\/\//i.test(href)) inside[0] = { ...inside[0], href, end: inside.length - 1 };
      out.push(...inside);
    }
    else if (g.code) text(g.code, { code: true });
    else if (g.char) text(g.char, { raw: true });
    else if (g.run) out.push(...marks(g.run, s.charAt(m.index - 1), s.charAt(at)));
    else text(ENTITY[m[0]] || m[0]);
  }
  text(s.slice(at));
  return out;
}

/** The tokens readers see, and which of them each pair of marks covers. A mark without a partner stays a character. @param {string} s */
function parse(s) {
  const all = tokens(s);
  /** @type {Record<string, number[]>} */
  const waiting = {};
  /** @type {{ tag: string, from: number, to: number, href?: string }[]} */
  const pairs = [];
  all.forEach((t, i) => {
    if (t.href) pairs.push({ tag: 'a', from: i, to: i + (t.end ?? 0), href: t.href });
    if (t.code) pairs.push({ tag: 'code', from: i, to: i });
    if (!t.tag) return;
    const same = (waiting[t.v] ||= []);
    if (t.close && same.length) { const from = same.pop() ?? i; const first = all[from]; if (first) first.used = t.used = true; pairs.push({ tag: t.tag, from, to: i }); }
    else if (t.open) same.push(i);
  });
  const shown = all.flatMap((t, i) => (t.used ? [] : [{ ...t, i }]));
  const spans = pairs.map(p => ({ ...p, a: shown.findIndex(t => t.i >= p.from), b: shown.findLastIndex(t => t.i <= p.to) })).filter(p => p.a >= 0 && p.a <= p.b)
    .sort((x, y) => x.a - y.a || y.b - x.b || x.from - y.from);
  return { shown, spans };
}

/** Curly quotes, dashes and dots. Quotes look at the letters around them, not at the marks. @param {Token[]} list */
function typeset(list) {
  const all = list.map(t => t.v).join('');
  let at = 0, open = false, opened = -1;   // is a double quote open? where was the last quote opened?
  return list.map(t => {
    const from = at;
    at += t.v.length;
    if (t.raw) return t.v;
    return t.v.replace(/\n|\.\.\.|--|["'“”]/g, (m, i) => {
      if (m === '...') return '…';
      if (m === '--') return '—';
      if (m === '\n') { open = false; return m; }
      if (m === '“' || m === '”') { open = m === '“'; return m; }
      const k = from + i, before = all.charAt(k - 1), rest = all.slice(k + 1, k + 8), dash = /[—–-]/.test(before), letter = /^[\p{L}\p{N}]/u.test(rest);
      // ’tis, ’em, rock ’n’ roll, the ’90s
      if (m === "'" && /^(?:(?:[Tt](?:is|was|were|will|il)|em|n(?=['’]))\b|\d\ds\b)/.test(rest)) return '’';
      let start = !before || /[\s([{“‘„]/.test(before) || (opened === k - 1 && before !== m);
      // After a dash a quote can end the broken-off words or start new ones.
      if (dash) start = letter || (m === '"' && /^\S/.test(rest) && !open);
      if (start) opened = k;
      if (m === '"') open = start;
      return m === '"' ? (start ? '“' : '”') : start ? '‘' : '’';
    });
  });
}

/** One line or paragraph as HTML. Marks that cross are closed and opened again, so tags are always properly nested; each line of the text closes its own. */
function inline(/** @type {unknown} */ s, smart = true) {
  const { shown, spans } = parse(String(s)), text = smart ? typeset(shown) : shown.map(t => t.v);
  /** @type {typeof spans} */
  const stack = [];
  let html = '';
  const wrap = (/** @type {typeof spans} */ want) => {
    let k = 0;
    while (k < stack.length && stack[k] === want[k]) k++;
    while (stack.length > k) html += `</${stack.pop()?.tag}>`;
    for (const p of want.slice(k)) { html += p.href ? `<a href="${escHTML(p.href)}">` : `<${p.tag}>`; stack.push(p); }
  };
  shown.forEach((t, i) => { wrap(t.v === '\n' ? [] : spans.filter(p => p.a <= i && i <= p.b)); html += escHTML(text[i]); });
  wrap([]);
  return html;
}
/** The words alone, without marks. @param {string} s */
const plain = s => parse(s).shown.map(t => t.v).join('');

// ---------- blocks ----------
// Only a block at the very start is front matter; with an empty line behind the first "---" it is a scene break.
const FRONT = /^---\n(?![ \t]*\n)[\s\S]*?\n---(?:\n|$)/;
const FENCED = /^[ \t]*```.*(?:\n(?![ \t]*```).*)*(?:\n[ \t]*```.*)?/;
// The editor saves a comment that was typed into it as "&lt;!-- … --&gt;". One that never ends stays: it would take the rest of the chapter with it.
const COMMENT = /(^[ \t]*|[ \t]?)(?:<|&lt;)!--[\s\S]*?--(?:>|&gt;)([ \t]*\n|[ \t]?)/;
const HIDDEN = new RegExp(`${FENCED.source}|${COMMENT.source}`, 'gm');

/** A chapter as its readers may see it: without front matter and without comments (a comment inside a fenced block is part of the block). @param {unknown} md */
function visible(md) {
  return clean(md || '').replace(/\r\n?/g, '\n').replace(FRONT, '').replace(HIDDEN, (all, lead, tail, at, text) => {
    if (tail === undefined) return all;
    // On lines of its own it leaves nothing; between two words, one space.
    if (at === 0 || text[at - 1] === '\n') return '';
    return tail.endsWith('\n') ? '\n' : lead || tail;
  });
}

const isBreak = (/** @type {string} */ l) => /^\s*((?:\*\s*){3,}|-{3,}|_{3,}|#{1}\s*#\s*#|~{3,}|◇+|⁂)\s*$/.test(l);
/** What a line of a drawn system window begins with: thin, double, heavy or round (the same signs as in the editor). */
const FRAME = '┌│└├╔║╚╠╭╰┃┏┗┣';
const BOXES = new RegExp(`^\`\`\`[^\\n]*\\n[\\s\\S]*?^\`\`\`[^\\n]*$|^[^\\S\\n]*[${FRAME}>].*$`, 'gm');
/** A text without its system windows, stat blocks and quoted blocks, for everything that measures the story's own words. @param {string} text */
const unboxed = text => text.replace(BOXES, '');
/** The same with spaces in their place, so that every position stays what it is in the chapter. @param {string} text */
const blankBoxes = text => text.replace(BOXES, (/** @type {string} */ b) => b.replace(/[^\n]/g, ' '));
const isBox = (/** @type {string} */ l) => /^\s*[┌│└├╔║╚╠╭╰┃┏┗┣━─]/.test(l);   // the same signs as in the editor, and a line drawn alone

// ---------- tables ----------
const cells = (/** @type {string} */ l) => l.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
/** The table that starts in this line: its rows, the head first, and how many lines it takes. @param {string[]} lines @param {number} i */
function tableAt(lines, i) {
  const head = lines[i] ?? '', rule = lines[i + 1] ?? '';
  if (!head.includes('|') || !rule.includes('|') || !/^[\s|:-]+$/.test(rule) || !cells(rule).every(c => /^:?-+:?$/.test(c)) || cells(rule).length !== cells(head).length) return null;
  let end = i + 2;
  while (lines[end]?.includes('|')) end++;
  return { rows: [head, ...lines.slice(i + 2, end)].map(cells), size: end - i };
}
/** In the forms stat blocks have (ADR 042). @param {string[][]} rows @param {string} mode @param {boolean} smart */
function table(rows, mode, smart) {
  const html = (/** @type {string} */ c) => inline(c, smart), [head = [], ...body] = rows;
  if (mode === 'table') {
    const row = (/** @type {string[]} */ r, bold = false) => `<tr>${r.map(c => `<td style="padding:2px 10px">${bold && c ? `<strong>${html(c)}</strong>` : html(c)}</td>`).join('')}</tr>`;
    return `<table style="border:1px solid #888;border-collapse:collapse;margin:1em auto"><tbody>${row(head, true)}${body.map(r => row(r)).join('')}</tbody></table>`;
  }
  if (mode === 'plain') return [`<p><strong>${head.map(html).join(' | ')}</strong></p>`, ...body.map(r => `<p>${r.map(html).join(' | ')}</p>`)].join('\n');
  if (mode === 'pre') {
    const text = rows.map(r => r.map(plain)), wide = head.map((_, k) => Math.max(...text.map(r => (r[k] ?? '').length)));
    return `<pre>${escHTML(text.map(r => r.map((c, k) => c.padEnd(wide[k] ?? 0)).join(' | ').trimEnd()).join('\n'))}</pre>`;
  }
  const row = (/** @type {string[]} */ r, /** @type {string} */ tag) => `<tr>${r.map(c => `<${tag}>${html(c)}</${tag}>`).join('')}</tr>`;
  return `<table class="grid"><thead>${row(head, 'th')}</thead><tbody>${body.map(r => row(r, 'td')).join('')}</tbody></table>`;
}

/** opts: {smart, sceneBreak: html for a scene break, boxClass, dropFirstHeading, statBlocks: 'aside' | 'table' | 'plain' | 'pre' | 'narrated' (ADR 042)} */
function toHTML(/** @type {unknown} */ md, /** @type {any} */ opts = {}) { return blocks(visible(md), opts); }
const ITEM = /^\s*([-*+]|\d{1,9}[.)])\s+(.*)$/;
const kindOf = (/** @type {string | undefined} */ sign) => (/\d/.test(sign ?? '') ? 'ol' : 'ul');
/** @param {string} md @param {any} opts @returns {string} */
function blocks(md, opts) {
  const { smart = true, sceneBreak = '<p class="scene-break">* * *</p>', boxClass = 'system', dropFirstHeading = false, statBlocks = 'aside' } = opts;
  const lines = md.split('\n');
  const out = [];
  /** @type {string[]} */
  let para = [], quote = /** @type {string[]} */ ([]), box = /** @type {string[]} */ ([]), dropped = false;
  /** @type {{ tag: string, from: number, items: string[] } | null} */
  let list = null;
  // Lines without a blank line between them are read together: italics may start in one and end in another.
  const flushPara = () => { if (para.length) { out.push(...inline(para.join(''), smart).split('\n').map(h => h.trim()).filter(Boolean).map(h => `<p>${h}</p>`)); para = []; } };
  const flushList = () => { if (list) { out.push(`<${list.tag}${list.tag === 'ol' && list.from !== 1 ? ` start="${list.from}"` : ''}>${list.items.map(i => `<li>${inline(i, smart)}</li>`).join('')}</${list.tag}>`); list = null; } };
  const flushQuote = () => { if (quote.length) { out.push(`<blockquote>${blocks(quote.join('\n'), { ...opts, dropFirstHeading: false })}</blockquote>`); quote = []; } };
  const flushBox = () => { if (box.length) { out.push(`<pre class="${boxClass}">${escHTML(box.join('\n'))}</pre>`); box = []; } };
  const flushAll = () => { flushPara(); flushList(); flushQuote(); flushBox(); };
  let fenced = false;   // inside ``` … ```: a System window, kept exactly as written
  let stat = '';        // the fence's info when it is a LitRPG stat block (```stat-status, ADR 042)
  for (let i = 0; i < lines.length; i++) {
    const l = (lines[i] ?? '').replace(/\s+$/, '');
    if (/^\s*```/.test(l)) {
      if (fenced) { fenced = false; if (stat) { out.push(require('./statblock.cjs').render(box.join('\n'), stat, statBlocks)); box = []; stat = ''; } else flushBox(); }
      else { flushAll(); fenced = true; const info = l.replace(/^\s*```/, '').trim(); stat = require('./statblock.cjs').kindOf(info) ? info : ''; }
      continue;
    }
    if (fenced) { box.push(l); continue; }
    if (isBox(l)) { flushPara(); flushList(); flushQuote(); box.push(l); continue; } else flushBox();
    if (/^\s*>/.test(l)) { flushPara(); flushList(); quote.push(l.replace(/^\s*>\s?/, '')); continue; } else flushQuote();
    if (!l.trim()) {
      flushPara();
      let next = i + 1;
      while (next < lines.length && !lines[next]?.trim()) next++;
      const more = lines[next]?.match(ITEM);   // a list with empty lines between its points is still one list
      if (!more || isBreak(lines[next] ?? '') || list?.tag !== kindOf(more[1])) flushList();
      continue;
    }
    const t = tableAt(lines, i);
    if (t) { flushAll(); out.push(table(t.rows, statBlocks, smart)); i += t.size - 1; continue; }
    const [, sign = '', heading = ''] = l.match(/^(#{1,6})(?:\s+(.*))?$/) || [];
    if (sign && !isBreak(l)) {
      flushAll();
      const first = !out.length && !dropped;
      if (dropFirstHeading && !dropped && sign.length === 1) { dropped = true; if (heading || first) continue; }
      if (!heading) { if (sign === '#' && !first) out.push(sceneBreak); continue; }   // an emptied heading shows nothing; "#" alone between two scenes is a break, as in a manuscript
      out.push(`<h${sign.length}>${inline(heading, smart)}</h${sign.length}>`);
      continue;
    }
    if (isBreak(l)) { flushAll(); out.push(sceneBreak); continue; }
    const li = l.match(ITEM);
    if (li && !para.length) {
      const tag = kindOf(li[1]);
      if (!list || list.tag !== tag) { flushList(); list = { tag, from: parseInt(li[1] ?? '', 10), items: [] }; }
      list.items.push(li[2] ?? '');
      continue;
    }
    if (list) { flushList(); }
    // Each line is its own paragraph in web-serial prose unless it's a soft-wrapped continuation (lowercase start).
    if (para.length) para.push(/^\s*[\p{Ll},;]/u.test(l) ? ' ' : '\n');
    para.push(l.trim());
  }
  flushAll();
  return out.join('\n');
}

/** The words of a chapter without the marks. Windows and stat blocks keep their lines, scene breaks and list signs stay. @param {unknown} md @param {{ dropFirstHeading?: boolean }} [opts] */
function toText(md, { dropFirstHeading = false } = {}) { return words(dropFirstHeading ? visible(md).replace(/^#[ \t]+.*$/m, '') : visible(md)); }
/** @param {string} md @returns {string} */
function words(md) {
  /** @type {string[]} */
  const out = [];
  let para = '', quote = '', fenced = false;   // lines that belong together are read together, as in toHTML
  const flush = () => {
    if (para) out.push(plain(para.slice(1)));
    if (quote) out.push(words(quote.slice(1)));
    para = quote = '';
  };
  const lines = md.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i] ?? '';
    if (/^\s*```/.test(l)) { flush(); fenced = !fenced; continue; }
    if (fenced || isBox(l) || isBreak(l)) { flush(); out.push(l); continue; }
    if (/^\s*>/.test(l)) { if (para) flush(); quote += `\n${l.replace(/^\s*>\s?/, '')}`; continue; }
    if (quote || !l.trim()) flush();
    if (!l.trim()) { out.push(''); continue; }
    const t = tableAt(lines, i);
    if (t) { flush(); out.push(...t.rows.map(r => r.map(plain).join(' | '))); i += t.size - 1; continue; }
    const h = l.match(/^#{1,6}\s+(.*)$/);
    if (h) { flush(); out.push(plain(h[1] ?? '')); } else para += `\n${l}`;
  }
  flush();
  return out.join('\n').trim();
}

/** How many pictures stand in the text itself; they are left out everywhere. @param {unknown} md */
const pictures = md => (visible(md).replace(new RegExp(FENCED.source, 'gm'), '').match(new RegExp(PICTURE.source, 'g')) || []).length;

/** "# Title" of a chapter, else the file name. */
function titleOf(/** @type {unknown} */ md, /** @type {string} */ fallback) { return plain((visible(md).match(/^#[ \t]+(.+)$/m) || [])[1] || '').trim() || fallback; }

module.exports = { FRONT, unboxed, blankBoxes, toHTML, toText, visible, pictures, inline, escHTML, titleOf };
