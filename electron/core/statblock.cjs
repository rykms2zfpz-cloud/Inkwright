// LitRPG stat blocks (HANDOFF Part 3 item 13, ADR 042). In the chapter file a stat block is a fenced block whose info
// is `stat` or `stat-<kind>`, so Margin and any Markdown reader keep it as a code block:
//
//   ```stat-status
//   [Status]            ← optional title
//   Name: Mara Vell     ← label: value rows
//   ---                 ← divider
//   Gained a level!     ← a line of text
//   ```
//
// One parsed block, a renderer per target: EPUB/print <aside>, Royal Road table ("blue box"), Patreon/Wattpad bold
// lines (no tables), AO3 monospaced text, and a narrated variant for an audiobook script.

const KINDS = ['status', 'skill', 'item', 'quest', 'notice'];
/** @type {Record<string, string>} */
const NAMES = { status: 'Status window', skill: 'Skill', item: 'Item', quest: 'Quest', notice: 'Notice' };

/** @typedef {{ label: string, value: string } | { text: string } | { divider: true }} Row */
/** @typedef {{ kind: string, title: string, rows: Row[] }} Block */

/** The kind for a fence info string, or null when the fence is not a stat block. @param {string} info */
function kindOf(info) {
  const m = String(info || '').trim().toLowerCase().match(/^stat(?:-([a-z]+))?$/);
  if (!m) return null;
  return m[1] && KINDS.includes(m[1]) ? m[1] : 'status';
}

/** @param {string} body @param {string} info @returns {Block} */
function parse(body, info) {
  const kind = kindOf(info) || 'status';
  /** @type {Row[]} */
  const rows = [];
  let title = '';
  for (const raw of String(body || '').replace(/\r\n?/g, '\n').split('\n')) {
    const l = raw.trim();
    if (!l) continue;
    const t = l.match(/^\[(.+)\]$/);
    if (t && !title && !rows.length) { title = (t[1] ?? '').trim(); continue; }
    if (/^[-─━=]{3,}$/.test(l)) { rows.push({ divider: true }); continue; }
    const kv = l.match(/^([^:]{1,40}):\s+(.*)$/);
    if (kv) rows.push({ label: (kv[1] ?? '').trim(), value: (kv[2] ?? '').trim() });
    else rows.push({ text: l });
  }
  return { kind, title, rows };
}

/**
 * The stat blocks of a chapter, and the chapter without them. @param {string} md
 * @returns {{ blocks: (Block & { body: string })[], rest: string }}
 */
function split(md) {
  /** @type {(Block & { body: string })[]} */
  const blocks = [];
  const rest = String(md || '').replace(/\r\n?/g, '\n').replace(/^[ \t]*```[ \t]*(\S+)[ \t]*\n(?:([\s\S]*?)\n)??[ \t]*```[ \t]*$/gm, (all, info, body = '') => {
    if (!kindOf(info)) return all;
    blocks.push({ ...parse(body, info), body });
    return '';
  });
  return { blocks, rest };
}

/** @param {string} s */
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** EPUB and print: semantic, styled by the book's CSS. @param {Block} b */
function aside(b) {
  const label = b.title || NAMES[b.kind] || 'Status window';
  const rows = b.rows.map(r => ('divider' in r ? '<tr class="divider"><td colspan="2"></td></tr>'
    : 'label' in r ? `<tr><th scope="row">${esc(r.label)}</th><td>${esc(r.value)}</td></tr>` : `<tr><td colspan="2">${esc(r.text)}</td></tr>`)).join('');
  return `<aside class="stat-block stat-${b.kind}" role="note" aria-label="${esc(label)}"><table>${b.title ? `<caption>${esc(b.title)}</caption>` : ''}${rows}</table></aside>`;
}

/** Royal Road / Scribble Hub: inline styles only (the sites strip classes and style sheets). @param {Block} b */
function table(b) {
  const cell = 'padding:2px 10px;';
  const rows = [];
  if (b.title) rows.push(`<tr><td colspan="2" style="${cell}text-align:center"><strong>${esc(b.title)}</strong></td></tr>`);
  for (const r of b.rows) {
    if ('divider' in r) rows.push('<tr><td colspan="2" style="border-top:1px solid #888"></td></tr>');
    else if ('label' in r) rows.push(`<tr><td style="${cell}">${esc(r.label)}</td><td style="${cell}">${esc(r.value)}</td></tr>`);
    else rows.push(`<tr><td colspan="2" style="${cell}">${esc(r.text)}</td></tr>`);
  }
  return `<table style="border:1px solid #888;border-collapse:collapse;margin:1em auto"><tbody>${rows.join('')}</tbody></table>`;
}

/** Patreon / Wattpad: no tables; bold labels, one row per paragraph. @param {Block} b */
function plain(b) {
  const out = [];
  if (b.title) out.push(`<p><strong>${esc(b.title)}</strong></p>`);
  for (const r of b.rows) {
    if ('divider' in r) out.push('<p>—</p>');
    else if ('label' in r) out.push(`<p><strong>${esc(r.label)}:</strong> ${esc(r.value)}</p>`);
    else out.push(`<p>${esc(r.text)}</p>`);
  }
  return out.join('\n');
}

/** AO3: the block as written, monospaced. @param {string} body */
const pre = body => `<pre>${esc(body)}</pre>`;

/** Words a narrator reads aloud instead of symbols. @param {string} s */
const speak = s => String(s).replace(/\(\+(\d+)\)/g, '(plus $1)').replace(/\(-(\d+)\)/g, '(minus $1)').replace(/(\d+)\s*\/\s*(\d+)/g, '$1 of $2').replace(/%/g, ' percent');
/** @param {string} s */
const stop = s => (/[.!?…]$/.test(s) ? s : s + '.');

/** Audiobook script: sentences, dividers silent. @param {Block} b */
function narrate(b) {
  const out = [stop(b.title ? (b.kind === 'status' && !/window/i.test(b.title) ? `${b.title} window` : b.title) : NAMES[b.kind] || 'Status window')];
  for (const r of b.rows) {
    if ('label' in r) out.push(stop(`${r.label}: ${speak(r.value)}`));
    else if ('text' in r) out.push(stop(speak(r.text)));
  }
  return out.join(' ');
}

/** A whole chapter's Markdown with every stat block replaced by its narrated sentences. @param {string} md */
function narrateMarkdown(md) {
  return String(md || '').replace(/\r\n?/g, '\n').replace(/^```[ \t]*(\S+)[ \t]*\n(?:([\s\S]*?)\n)??```[ \t]*$/gm, (all, info, body = '') => (kindOf(info) ? (body.trim() ? narrate(parse(body, info)) : '') : all));
}

/**
 * Renders one fenced block for a target: 'aside' (EPUB/print), 'table', 'plain', 'pre' or 'narrated'.
 * @param {string} body @param {string} info @param {string} target
 */
function render(body, info, target = 'aside') {
  const b = parse(body, info);
  if (target === 'table') return table(b);
  if (target === 'plain') return plain(b);
  if (target === 'pre') return pre(body);
  if (target === 'narrated') return `<p>${esc(narrate(b))}</p>`;
  return aside(b);
}

/** A new block to insert in the editor. @param {string} kind */
function template(kind) {
  const t = {
    status: '[Status]\nName: \nLevel: \nClass: \n---\nStrength: \nAgility: \nHP: ',
    skill: '[Skill: ]\nRank: \nCost: \nEffect: ',
    item: '[Item: ]\nRarity: \nEffect: ',
    quest: '[Quest: ]\nGoal: \nReward: ',
    notice: 'You have gained a level!',
  }[kind] || '[Status]\nName: ';
  return '```stat-' + (KINDS.includes(kind) ? kind : 'status') + '\n' + t + '\n```';
}

module.exports = { KINDS, NAMES, kindOf, parse, split, render, aside, table, plain, narrate, narrateMarkdown, template };
