// Chapters from files the author drops onto the window: Word, Markdown and plain text (ADR 092).
const fs = require('fs');
const path = require('path');
const { appError } = require('../storage/atomic.cjs');

const TYPES = /\.(docx|md|markdown|txt)$/i;
const MOST = 30 * 1024 * 1024;       // a file on disk
const MOST_XML = 120 * 1024 * 1024;  // a Word file unpacked: more than any novel, less than a zip bomb

/** @param {string} s */
const plain = s => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const mark = (/** @type {string} */ s) => s.replace(/([\\*_`])/g, '\\$1');

/** Is this switch on in a run (`<w:b/>`, but not `<w:b w:val="0"/>`)? @param {string} props @param {string} tag */
const on = (props, tag) => { const m = props.match(new RegExp(`<w:${tag}(?:\\s[^>]*)?/?>`)); return !!m && !/w:val="(0|false|none)"/.test(m[0]); };

/**
 * The text of a Word file as Markdown: headings, bold, italic, line breaks and scene breaks. Deleted tracked changes, comments, pictures and
 * footnotes are left out. @param {string} xml word/document.xml
 */
function fromWord(xml) {
  const body = xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '').replace(/<w:del [\s\S]*?<\/w:del>/g, '');
  const out = [];
  for (const [, p = ''] of body.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)) {
    const level = p.match(/<w:pStyle w:val="(?:Heading|berschrift|Überschrift|Title|Titel)\s*(\d?)"/i);
    /** @type {{ t: string, w: string }[]} neighbouring runs of one look are one piece, or "**a****b**" would come out */
    const pieces = [];
    for (const [, r = ''] of p.matchAll(/<w:r(?:\s[^>]*)?>([\s\S]*?)<\/w:r>/g)) {
      const props = (r.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0], w = level ? '' : (on(props, 'b') ? '**' : '') + (on(props, 'i') ? '*' : '');
      let t = '';
      for (const m of r.replace(props, '').matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(tab|br|cr|noBreakHyphen)\b([^>]*)\/>/g)) t += m[2] ? (m[2] === 'tab' ? ' ' : m[2] === 'noBreakHyphen' ? '-' : /type="(page|column)"/.test(m[3] || '') ? '' : '\n') : plain(m[1] || '');
      const last = pieces[pieces.length - 1];
      if (t) { if (last && last.w === w) last.t += t; else pieces.push({ t, w }); }
    }
    const bare = pieces.map(x => x.t).join('').trim();
    if (!bare) continue;
    if (/^([*#~•–—-]\s*){1,7}$/u.test(bare)) { out.push('* * *'); continue; }
    if (level) { out.push(`${'#'.repeat(Math.min(3, Number(level[1]) || 1))} ${bare.replace(/\s+/g, ' ')}`); continue; }
    out.push(pieces.map(({ t, w }) => { const [, a = '', m = '', z = ''] = t.match(/^(\s*)([\s\S]*?)(\s*)$/) || []; return w && m ? `${a}${w}${mark(m)}${[...w].reverse().join('')}${z}` : mark(t); }).join('').trim().replace(/^(#{1,6}\s|>|[-+]\s|\d+[.)]\s)/, x => x.replace(/^(\d*)(.)/, '$1\\$2')));
  }
  return out.join('\n\n');
}

const NAMED = /^(?:#{1,6}\s+)?((?:chapter|prologue|epilogue|interlude|kapitel|prolog|epilog)\b[^\n]{0,90})(?<![.,;:"”…])$/i;   // a sentence is no title

/**
 * Cuts a manuscript into chapters: at its top headings if there are two or more, otherwise at lines like "Chapter 12: The Ledger". A file without either is one
 * chapter with the file's name. Text before the first chapter is kept with it. @param {string} text @param {string} name @returns {{ title: string, text: string }[]}
 */
function split(text, name) {
  const lines = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const heads = (/** @type {(l: string, i: number) => string | undefined} */ f) => lines.flatMap((l, i) => { const t = f(l, i)?.trim(); return t ? [{ i, t }] : []; });
  const lone = (/** @type {number} */ i) => !(lines[i - 1] || '').trim() && !(lines[i + 1] || '').trim();
  let at = heads(l => l.match(/^#\s+(.+)$/)?.[1]);
  if (at.length < 2) { const named = heads((l, i) => (lone(i) ? l.trim().match(NAMED)?.[1] : undefined)); if (named.length > 1) at = named; }
  const own = name.replace(TYPES, '').trim() || 'Untitled';
  if (at.length < 2) {
    const head = at[0];
    const body = lines.filter((_, i) => i !== head?.i).join('\n').trim();
    return body ? [{ title: head?.t || own, text: body }] : [];
  }
  return at.map((h, k) => ({ title: h.t, text: [k ? '' : lines.slice(0, h.i).join('\n').trim(), lines.slice(h.i + 1, at[k + 1]?.i).join('\n').trim()].filter(Boolean).join('\n\n') }))
    .filter(c => c.text);   // a table of contents or a part page has no text of its own
}

/** @param {string} file @returns {Promise<{ title: string, text: string }[]>} */
async function read(file) {
  const name = path.basename(file), size = fs.statSync(file).size;
  if (size > MOST) throw appError('IMPORT_BIG', `${name} is too large for a manuscript (${Math.round(size / 1e6)} MB).`);
  if (!/\.docx$/i.test(name)) {
    const bytes = fs.readFileSync(file);
    /** @type {string} */ let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { text = new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'windows-1252').decode(bytes); }   // old Notepad files
    return split(text, name);
  }
  /** @type {any} */ let doc;
  try { doc = (await require('jszip').loadAsync(fs.readFileSync(file))).file('word/document.xml'); } catch { doc = null; }
  if (!doc) throw appError('IMPORT_WORD', `${name} can’t be read as a Word file. Open it in Word and save it as .docx.`);
  if ((doc._data?.uncompressedSize || 0) > MOST_XML) throw appError('IMPORT_BIG', `${name} is too large for a manuscript.`);
  return split(fromWord(await doc.async('string')), name);
}

/** Adds chapters after the last one. Nothing that exists is changed. @param {any} novel @param {{ title: string, text: string }[]} chapters @param {(rel: string) => void} [before] */
function add(novel, chapters, before = () => {}) {
  return chapters.map(c => {
    // "Chapter 12: The Ledger" becomes "The Ledger": the file gets its own number
    const title = c.title.replace(/^(?:chapter|kapitel)\s+(?:\d+\b\s*[:.–—-]*|[ivxlc]+\s*[:.–—-]+)\s*(?=\S)/i, '').trim() || c.title, rel = novel.nextChapterPath(title);
    before(rel);
    novel.write(rel, `# ${title}\n\n${c.text}\n`, 'external', 'Brought in from a file');
    return rel;
  });
}

module.exports = { read, split, fromWord, add, TYPES };
