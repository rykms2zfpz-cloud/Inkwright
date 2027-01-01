// Publishing v2 (HANDOFF Part 3 item 14, Part 4 item 12; ADR 021): Patreon tier offsets and buffer health on top of
// the release schedule (publish.plan), the Stub Planner for KDP Select (Kindle+) exclusivity, a stats CSV import
// compared with the release log, and the compliance helper. Pure functions; nothing is posted anywhere.
const fs = require('fs');
const path = require('path');

const RULES = path.join(__dirname, '..', '..', 'resources', 'platform-rules.json');
const DAY = 86400000;
const iso = (/** @type {any} */ t) => new Date(t).toISOString().slice(0, 10);
const addDays = (/** @type {any} */ d, /** @type {any} */ n) => iso(new Date(`${d}T12:00:00Z`).getTime() + n * DAY);
/** The date on the author's calendar: a chapter posted at half past midnight belongs to the new day here, whatever UTC says. @param {string | number | Date} d */
const localDay = d => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(d))) return String(d);   // already a date
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
const plural = (/** @type {any} */ n, /** @type {any} */ w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/**
 * Patreon tiers: on each public release date, a tier that is `ahead` chapters ahead gets the chapter `ahead` places
 * later. The first `ahead` unposted chapters should already be on Patreon for that tier.
 * @param {{ path: string, name: string, date: string }[]} planned unposted chapters in release order (publish.plan)
 * @param {{ name: string, ahead: number }[]} tiers
 */
function tiers(planned, tiers) {
  return (tiers || []).filter(t => t && t.ahead > 0).map(t => ({
    name: t.name, ahead: t.ahead,
    dueNow: planned.slice(0, t.ahead).map(c => ({ name: c.name, path: c.path })),
    schedule: planned.slice(t.ahead).map((c, i) => ({ date: /** @type {{ date: string }} */ (planned[i]).date, name: c.name, path: c.path })),
  }));
}

/**
 * Buffer health: chapters written but not public, minus what the highest tier must already have.
 * ok = 2 weeks or more to spare, low = less, broken = a tier promise can't be kept or nothing is left to post.
 * @param {{ buffer: number, perWeek: number }} p @param {{ name: string, ahead: number }[]} tiers
 */
function health({ buffer, perWeek }, tiers = []) {
  const top = (tiers || []).reduce((m, t) => (t.ahead > (m?.ahead || 0) ? t : m), /** @type {{ name: string, ahead: number } | null} */ (null));
  const spare = buffer - (top?.ahead || 0);
  if (top && spare < 0) return { level: 'broken', spare, weeks: 0, message: `${top.name} is promised ${top.ahead} chapters ahead, but only ${buffer} are written beyond what is public. Write ${-spare} more or lower the tier.` };
  if (buffer <= 0) return { level: 'broken', spare: 0, weeks: 0, message: 'Nothing is left to post: the next release date has no chapter.' };
  const weeks = perWeek ? +(spare / perWeek).toFixed(1) : 0;
  if (weeks < 2) return { level: 'low', spare, weeks, message: `Only ${plural(spare, 'chapter')} to spare (${weeks} weeks at ${perWeek} a week). Aim for 2 weeks or more.` };
  return { level: 'ok', spare, weeks, message: `${plural(spare, 'chapter')} to spare: ${weeks} weeks at ${perWeek} a week.` };
}

/**
 * Texts to paste (ADR 141): one for the public readers, and one per tier for its next chapter. They name what is written, not what is promised.
 * @param {{ planned: { path: string, name: string, date: string }[], title: string }} p @param {{ name: string, ahead: number }[]} list
 */
function notices({ planned, title }, list) {
  const has = (list || []).filter(t => t && t.ahead > 0).map(t => ({ name: t.name, ahead: Math.min(t.ahead, planned.length) })).filter(t => t.ahead);
  const most = Math.max(0, ...has.map(t => t.ahead));
  const bare = (/** @type {string} */ n) => n.replace(/^(?:0\d+|\d{2,})[\s._-]+(?=\S)/, '');   // "02 The Ledger": the number is the file's
  return {
    readers: !most ? '' : `Thank you for reading ${title}! Patrons are ${has.length > 1 ? 'up to ' : ''}${plural(most, 'chapter')} ahead of the public release${has.length > 1 ? `: ${has.map(t => `${t.name} ${t.ahead}`).join(', ')}` : ''}.`,
    patrons: tiers(planned, list).flatMap(t => { const next = t.schedule[0]; return !next ? [] : [{ name: t.name, date: next.date,
      text: `“${bare(next.name)}” is up for ${t.name}. You are ${plural(t.ahead, 'chapter')} ahead of the public release. Thank you for your support!` }]; }),
  };
}

const TIMES = { from: '10:00', to: '21:00' };
const minutes = (/** @type {unknown} */ t) => { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(t || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

/**
 * A suggested time for one of the day's chapters (T11): the hours the author wants are cut into one part per chapter, and
 * the time lies somewhere in its part. It depends on the date only, so it is another one every day but never changes when
 * looked at again. Empty when the author wants no times, or when the latest is before the earliest (a night is two dates).
 * @param {string} date @param {number} slot which chapter of that day, from 0 @param {number} per chapters a day @param {{ from?: string, to?: string }} [hours]
 */
function timeFor(date, slot, per, hours = TIMES) {
  const from = minutes(hours.from), to = minutes(hours.to);
  if (from == null || to == null || to < from) return '';
  const long = (to - from) / Math.max(1, per), n = require('crypto').createHash('sha256').update(`${date} ${slot}`).digest().readUInt32BE(0) / 2 ** 32;
  // the last tenth of a part stays free, so that two chapters never come out together; to five minutes, as people do it
  const at = Math.min(to, Math.max(from, Math.round((from + long * (slot + n * 0.9)) / 5) * 5));
  return `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
}

/** A hint above two chapters a day. The advice comes from a report; Royal Road's pages can't be read automatically. @param {number} perDay */
const pace = perDay => (perDay > 2 ? `${perDay} chapters a day use up your buffer fast. Royal Road is also said to advise at most two a day, at varying hours. That comes from a report and is not checked: look it up in Royal Road’s FAQ.` : '');

/**
 * Stub Planner: going exclusive with KDP Select (Kindle+) means taking the book's chapters down elsewhere. Keeps the
 * first chapters while they stay within `samplePct` of the words, lists the rest to unpublish, writes a stub notice
 * and the 90-day terms with a reminder a week before each renewal.
 * @param {{ path: string, name: string, words: number }[]} chapters the book's chapters in order
 * @param {{ samplePct?: number, enrolled?: string, title?: string, link?: string, terms?: number }} [o]
 */
function stubPlan(chapters, { samplePct = 10, enrolled, title = 'this book', link = '', terms = 4 } = {}) {
  const total = chapters.reduce((s, c) => s + (c.words || 0), 0);
  const limit = total * Math.max(0, samplePct) / 100;
  const keep = []; let kept = 0;
  for (const c of chapters) { if (kept + c.words > limit) break; keep.push(c); kept += c.words; }
  const unpublish = chapters.slice(keep.length);
  const notice = `${title} is now on Amazon${link ? `: ${link}` : ''}. The chapters from here on were taken down because the eBook is exclusive to Kindle (KDP Select). Thank you for reading it here first!`;
  const list = [];
  if (enrolled) for (let i = 0, s = enrolled; i < terms; i++) { const e = addDays(s, 90); list.push({ start: s, end: e, remind: addDays(e, -7) }); s = e; }
  return {
    keep, unpublish, keptWords: kept, totalWords: total, keptPct: total ? +(kept / total * 100).toFixed(1) : 0,
    notice, terms: list,
    warning: 'KDP’s help says an enrolled eBook must be exclusive to Kindle and names no share you may keep free elsewhere. Check the KDP Select terms before you keep any sample chapters up.',
  };
}

// ---------- stats CSV ----------
function splitRow(/** @type {string} */ line, /** @type {any} */ sep) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === sep) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out.map(s => s.trim());
}
const SLASHED = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/;   // 31.12.2026 or 12/31/2026
const dayOf = (/** @type {any} */ y, /** @type {any} */ m, /** @type {any} */ d) => (m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate() ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null);
/** A whole column of dates as days, null where one can't be read. Which of 04/12 is the month is decided once for the file: from a number above 12, else by the order that keeps the rows together. */
function toDays(/** @type {any} */ column) {
  const parts = column.map((/** @type {any} */ s) => SLASHED.exec(s)).filter(Boolean).map((/** @type {any} */ m) => [+m[1], +m[2], +m[3]]);
  const read = (/** @type {any} */ first) => parts.map((/** @type {number[]} */ [a, b, y]) => (first === 'day' ? dayOf(y, b, a) : dayOf(y, a, b)));
  const span = (/** @type {any} */ days) => (days.includes(null) ? Infinity : Math.max(...days.map((/** @type {any} */ d) => +new Date(d))) - Math.min(...days.map((/** @type {any} */ d) => +new Date(d))));
  const [day, month] = parts.length ? [span(read('day')), span(read('month'))] : [0, 0];
  const first = column.some((/** @type {any} */ s) => SLASHED.test(s) && s.includes('.')) || day < month ? 'day' : 'month';
  return column.map((/** @type {any} */ s) => {
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const m = SLASHED.exec(s);
    if (m) { const [a, b, y] = m.slice(1).map(Number); return first === 'day' ? dayOf(y, b, a) : dayOf(y, a, b); }
    const t = /\p{L}{3}/u.test(s) && /\b\d{4}\b/.test(s) ? new Date(s) : null;   // Dec 4, 2026
    return t && !Number.isNaN(+t) ? dayOf(t.getFullYear(), t.getMonth() + 1, t.getDate()) : null;
  });
}
/** A number, or null; an empty cell is no 0. `dots`: 1.234 is one thousand (files with ";" between the columns). */
const num = (/** @type {any} */ s, dots = false) => { const t = String(s ?? '').replace(/\s/g, ''), n = Number(dots && /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t.replace(/,/g, '')); return t && Number.isFinite(n) ? n : null; };

/**
 * Reads a stats export (Royal Road, Patreon, any CSV with a date column) and compares release days with other days.
 * @param {string} csv @param {{ date: string }[]} posted the release log (publish.plan().posted)
 */
function importStats(csv, posted) {
  const lines = String(csv || '').split(/\r?\n/).filter(l => l.trim());
  const sep = [',', ';', '\t'].map(s => ({ s, n: (lines[0] || '').split(s).length })).sort((a, b) => b.n - a.n)[0]?.s || ',';
  const head = splitRow(lines[0] || '', sep);
  const rows = lines.slice(1).map(l => splitRow(l, sep));
  let di = head.findIndex(h => /date|day/i.test(h));
  const column = (/** @type {number} */ i) => toDays(rows.map(r => r[i] || '')), count = (/** @type {any} */ v) => num(v, sep === ';');
  if (di < 0) di = head.findIndex((_, i) => rows.length && column(i).every(Boolean));
  if (di < 0 || !rows.length) throw new Error('No date column found. Export the stats as CSV with one row per day.');
  let vi = head.findIndex((h, i) => i !== di && /view/i.test(h));
  if (vi < 0) vi = head.findIndex((_, i) => i !== di && rows.every(r => !r[i] || count(r[i]) != null) && rows.some(r => count(r[i]) != null));
  if (vi < 0) throw new Error('No number column found next to the dates.');
  const release = new Set((posted || []).map(p => localDay(p.date)));
  const dates = column(di), unread = dates.filter((/** @type {any} */ d) => !d).length;
  if (unread === rows.length) throw new Error(`The dates in the column “${head[di]}” can’t be read (for example “${rows[0]?.[di] || ''}”). Export them as 2026-12-31.`);
  const days = rows.map((r, i) => ({ day: dates[i], value: count(r[vi]) })).filter(d => d.day && d.value != null);
  const avg = (/** @type {any} */ a) => (a.length ? Math.round(a.reduce((/** @type {any} */ s, /** @type {any} */ d) => s + d.value, 0) / a.length) : 0);
  const rel = days.filter(d => release.has(d.day)), other = days.filter(d => !release.has(d.day));
  const releaseAvg = avg(rel), otherAvg = avg(other);
  const left = unread ? ` ${unread} ${unread === 1 ? 'row was' : 'rows were'} left out: no date that can be read.` : '';
  const message = (!rel.length ? `No release days in this file (${days.length} days read). Mark chapters as posted to compare.`
    : `${head[vi]}: ${releaseAvg} on release days, ${otherAvg} on other days${otherAvg ? ` (${(releaseAvg / otherAvg).toFixed(1)}×)` : ''}.`) + left;
  return { column: head[vi], days: days.map(d => ({ ...d, release: release.has(d.day) })), releaseAvg, otherAvg, message };
}

// ---------- compliance ----------
function rules() { return JSON.parse(fs.readFileSync(RULES, 'utf8')); }

/**
 * The compliance helper's numbers and notes for this book.
 * @param {{ chapters: { path: string, words: number }[], explicit: Record<string, string>, aiShare: number }} p
 */
function compliance({ chapters, explicit, aiShare }) {
  const total = chapters.reduce((s, c) => s + c.words, 0);
  const ex = chapters.filter(c => explicit?.[c.path] === 'sexual');
  const exWords = ex.reduce((s, c) => s + c.words, 0);
  const share = total ? +(exWords / total).toFixed(3) : 0;
  const pct = `${Math.round(share * 100)}%`;
  /** @type {{ platform: string, level: 'info' | 'warn', text: string }[]} */
  const notes = [];
  if (ex.length) {
    notes.push({ platform: 'Royal Road', level: share > 0.25 ? 'warn' : 'info', text: `${ex.length} of ${chapters.length} chapters (${pct} of the words) are explicit. Sexual content may not be the core of the story, and the Sexual Content tag hides it in the mobile app unless readers opt in.` });
    notes.push({ platform: 'Scribble Hub', level: 'info', text: 'Every character in an explicit scene must be 18 or older by their real age. No plotless porn.' });
    notes.push({ platform: 'KDP', level: share > 0.25 ? 'warn' : 'info', text: 'KDP doesn’t allow pornography; explicit chapters may get the book blocked.' });
    notes.push({ platform: 'AO3', level: 'info', text: 'Rate the work Explicit.' });
    notes.push({ platform: 'Your own website (Germany)', level: 'info', text: 'Explicit chapters need a closed adult user group (JMStV); an “I am 18+” pop-up is not enough.' });
  }
  if (aiShare > 0.5) notes.push({ platform: 'Scribble Hub', level: 'warn', text: `${Math.round(aiShare * 100)}% of the text is AI-written. Scribble Hub rejects stories created mostly by AI.` });
  if (aiShare > 0) notes.push({ platform: 'AO3', level: 'info', text: 'Add the “AI-Generated Text” tag.' });
  return { explicitChapters: ex.length, explicitWords: exWords, explicitWordShare: share, notes };
}

module.exports = { TIMES, timeFor, localDay, tiers, health, notices, pace, stubPlan, importStats, rules, compliance };
