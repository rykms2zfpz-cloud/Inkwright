// Stat history (to-do C4, from the comparison with Chronicle and WriteIDE): every number the story tracks for a character,
// chapter by chapter. The ledger keeps today's values and what each chapter changed; the rest is worked out here, forwards
// from a value the story set and backwards from today. Nothing is stored and no model is asked.

/** @typedef {{ chapter: number, key: string, who: string, stat: string, set?: string, delta?: number }} Change */

const number = (/** @type {unknown} */ v) => { const s = String(v ?? '').replace(/(\d),(?=\d{3}\b)/g, '$1').trim(); return /^[+-]?\d+(\.\d+)?$/.test(s) ? Number(s) : null; };
const low = (/** @type {unknown} */ s) => String(s ?? '').trim().toLowerCase();
const tidy = (/** @type {number} */ n) => Math.round(n * 100) / 100;

/** What the chapters changed: "Mara Level +1; Mara Gold → 40". @param {any} ledger @returns {Change[]} */
function changes(ledger) {
  const names = Object.keys(ledger?.current || {}).sort((a, b) => b.length - a.length);   // "Mara Vale" before "Mara"
  const out = [];
  for (const row of ledger?.perChapter || []) {
    const chapter = Number(String(row?.chapter ?? '').match(/\d+/)?.[0] ?? NaN);
    if (!Number.isFinite(chapter)) continue;
    for (const part of String(row.changes || '').split(/;\s*/)) {
      const who = names.find(n => low(part).startsWith(`${low(n)} `));
      if (!who) continue;
      const rest = part.slice(who.length + 1).trim();
      const plus = rest.match(/^(.+?) ([+-]\d+(?:\.\d+)?)$/), set = rest.match(/^(.+?) → (.+)$/), m = plus || set;
      if (!m) continue;
      const stat = String(m[1]).trim();
      out.push({ chapter, who, stat, key: `${who}\n${low(stat)}`, ...(plus ? { delta: Number(m[2]) } : { set: String(m[2]).trim() }) });
    }
  }
  return out;
}

/**
 * One number at the end of each chapter, or undefined where the story had not said it yet. Goes through the changes once.
 * @param {Change[]} mine this number's changes in chapter order @param {unknown} now today's value @param {number[]} chapters ascending
 * @returns {(string | number | undefined)[]}
 */
function line(mine, now, chapters) {
  const start = number(now), known = !mine.some(c => c.set !== undefined);   // a value set later says nothing about before
  /** @type {string | number | undefined} */
  let v = !known ? undefined : !mine.length ? start ?? (now === undefined || now === null || now === '' ? undefined : String(now)) : start == null ? undefined : tidy(start - mine.reduce((n, c) => n + (c.delta || 0), 0));
  let i = 0;
  return chapters.map(chapter => {
    for (let c = mine[i]; c && c.chapter <= chapter; c = mine[++i]) v = c.set !== undefined ? number(c.set) ?? c.set : typeof v === 'number' ? tidy(v + (c.delta || 0)) : undefined;
    return v;
  });
}

/**
 * Everyone the ledger knows, with one row per tracked chapter. Chapter 0 is the state before the first of them.
 * @param {any} ledger @returns {{ name: string, stats: string[], rows: { chapter: number, values: Record<string, string | number>, changed: string[] }[] }[]}
 */
function history(ledger) {
  const all = changes(ledger).sort((a, b) => a.chapter - b.chapter);
  const chapters = [...new Set((ledger?.perChapter || []).map((/** @type {any} */ r) => Number(String(r?.chapter ?? '').match(/\d+/)?.[0] ?? NaN)).filter(Number.isFinite))].sort((a, b) => a - b), when = [0, ...chapters.filter(c => c > 0)];
  return Object.entries(ledger?.current || {}).map(([name, raw]) => {
    const now = /** @type {Record<string, unknown>} */ (raw || {}), mine = all.filter(c => c.who === name);
    /** @type {Map<string, string>} */ const stats = new Map(Object.keys(now).map(s => [low(s), s]));
    for (const c of mine) if (!stats.has(low(c.stat))) stats.set(low(c.stat), c.stat);
    const lines = [...stats].map(([k, stat]) => ({ stat, values: line(mine.filter(c => low(c.stat) === k), now[stat], when) }));
    /** @type {Map<number, Set<string>>} */ const changed = new Map();
    for (const c of mine) changed.set(c.chapter, (changed.get(c.chapter) || new Set()).add(stats.get(low(c.stat)) || c.stat));
    const rows = when.map((chapter, i) => ({ chapter, changed: [...(changed.get(chapter) || [])],
      values: /** @type {Record<string, string | number>} */ (Object.fromEntries(lines.filter(l => l.values[i] !== undefined).map(l => [l.stat, l.values[i]]))) }));
    return { name, stats: [...stats.values()], rows };
  }).filter(p => p.stats.length);
}

/** One cell for a spreadsheet: quoted when needed, and never read as a formula. @param {unknown} v */
function cell(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s) && number(s) == null) s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** A table for Excel, Google Sheets or LibreOffice. @param {ReturnType<typeof history>[number]} person */
function csv(person) {
  const lines = [['Chapter', ...person.stats], ...person.rows.map(r => [r.chapter || 'Start', ...person.stats.map(s => r.values[s] ?? '')])];
  return '﻿' + lines.map(l => l.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** A status window with the numbers of one chapter, for the text. @param {ReturnType<typeof history>[number]} person @param {number} chapter */
function statusWindow(person, chapter) {
  const row = person.rows.filter(r => r.chapter <= chapter).at(-1) || person.rows[0];
  return ['```stat-status', `Name: ${person.name}`, ...person.stats.filter(s => row?.values[s] !== undefined).map(s => `${s}: ${row?.values[s]}`), '```'].join('\n');
}

module.exports = { history, csv, statusWindow };
