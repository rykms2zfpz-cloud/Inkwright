// What is kept by chapter number moves up when a chapter is forgotten (ADR 046, addition of 2026-12-24): with chapter 3
// gone, the old chapter 4 is chapter 3, and what Inkwright learned from it has to say so. Nothing here runs by itself.
// `learned` belongs to Inkwright and moves together with "Forget the deleted chapters". `own` holds numbers the author
// set (cast, factions, the path, the codex, the story outline) and moves only when they say so.

/** @typedef {any} Data */

/**
 * Where a number goes when the chapters `gone` are no more. `at`: the new number, 0 for a chapter that is gone itself. `from` and
 * `until` are the ends of a stretch: "from chapter 3" starts with the chapter that is now third, "until chapter 3" ends with the second.
 * @param {number[]} gone
 */
function shift(gone) {
  const all = [...new Set(gone)].filter(n => Number.isInteger(n) && n > 0);
  const before = (/** @type {number} */ n) => all.filter(g => g < n).length;
  return {
    at: (/** @type {number} */ n) => (all.includes(n) ? 0 : n - before(n)),
    from: (/** @type {number} */ n) => n - before(n),
    until: (/** @type {number} */ n) => Math.max(1, n - before(n) - (all.includes(n) ? 1 : 0)),
  };
}

const no = (/** @type {any} */ x) => Number(String(x ?? '').match(/\d+/)?.[0]) || 0;
/** { "4": … } → { "3": … }. @param {Record<string, any> | undefined} o @param {(n: number) => number} at */
const keys = (o, at) => Object.fromEntries(Object.entries(o || {}).flatMap(([k, v]) => { const n = at(Number(k)); return n ? [[String(n), v]] : []; }));

/** The ledger's lines and items. Lines without a number ("From the plan") stay. @param {Data} ledger @param {number[]} gone */
function ledger(ledger, gone) {
  const s = shift(gone);
  const move = (/** @type {Data[]} */ list) => (list || []).flatMap(x => { const n = no(x.chapter); return !n ? [x] : s.at(n) ? [{ ...x, chapter: String(x.chapter).replace(/\d+/, String(s.at(n))) }] : []; });
  return { ...ledger, perChapter: move(ledger.perChapter), items: move(ledger.items) };
}

/** Days, snapshots, issues, changes and "since" of the continuity check. @param {Data} c @param {number[]} gone */
function continuity(c, gone) {
  const s = shift(gone);
  const people = (/** @type {Record<string, any>} */ all) => Object.fromEntries(Object.entries(all || {}).map(([id, e]) => [id, e && Number.isInteger(e.since) ? { ...e, since: s.from(e.since) } : e]));
  return { ...c, entities: people(c.entities), days: keys(c.days, s.at),
    snapshots: Object.fromEntries(Object.entries(keys(c.snapshots, s.at)).map(([k, v]) => [k, people(v)])),
    ...Object.fromEntries(['issues', 'sections', 'read'].filter(k => c[k]).map(k => [k, keys(c[k], s.at)])),
    diffs: (c.diffs || []).flatMap((/** @type {Data} */ d) => { const n = s.at(Number(d.chapter)); return n ? [{ ...d, chapter: n }] : []; }) };
}

/** Findings set aside "until chapter N" on the roadmap. @param {string[] | undefined} list @param {number[]} gone */
const ignored = (list, gone) => (list || []).map(e => String(e).replace(/@(\d+)$/, (_, n) => `@${shift(gone).until(Number(n))}`));

/** Every fromChapter and untilChapter in a value, however deep. @param {any} v @param {ReturnType<typeof shift>} s @param {{ n: number }} count @returns {any} */
function stretches(v, s, count) {
  if (Array.isArray(v)) return v.map(x => stretches(x, s, count));
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => {
    if ((k !== 'fromChapter' && k !== 'untilChapter') || !Number.isInteger(x) || x < 1) return [k, stretches(x, s, count)];
    const to = k === 'fromChapter' ? s.from(x) : s.until(x);
    if (to !== x) count.n++;
    return [k, to];
  }));
}

/**
 * The author's own numbers. Returns how many change and the new files; nothing is written.
 * @param {any} novel @param {number[]} gone
 * @returns {{ count: number, files: Record<string, any> }}
 */
function own(novel, gone) {
  const s = shift(gone), count = { n: 0 };
  /** @type {Record<string, any>} */
  const files = {};
  const edit = (/** @type {string} */ name, /** @type {(v: any) => any} */ fn) => {
    const v = novel.load(name, null), was = count.n;
    if (v == null) return;
    const old = JSON.stringify(v), next = fn(v);
    if (JSON.stringify(next) === old) return;
    files[name] = next;
    if (count.n === was) count.n++;   // only the arcs or the length of the outline
  };
  const moved = (/** @type {number} */ was, /** @type {number} */ to) => { if (was !== to) count.n++; return to; };
  const sheets = require('../builders/sheets.cjs');
  for (const c of sheets.list(novel)) edit(`${sheets.DIR}/${c.id}.json`, v => stretches(v, s, count));
  for (const f of ['inkwright/codex.json', 'inkwright/factions.json']) edit(f, v => stretches(v, s, count));
  edit('inkwright/path.json', v => ({ ...v, ...(Array.isArray(v.stops) ? { stops: v.stops.map((/** @type {Data} */ p) => {
    const from = Number.isInteger(p.from) ? moved(p.from, s.from(p.from)) : p.from, to = Number.isInteger(p.to) ? moved(p.to, Math.max(s.until(p.to), from || 1)) : p.to;
    return { ...p, ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }) };
  }) } : {}) }));
  edit('inkwright/outline.json', v => {
    const chapters = (v.chapters || []).flatMap((/** @type {Data} */ c) => { const n = s.at(c.number); if (n !== c.number) count.n++; return n ? [{ ...c, number: n }] : []; });
    const left = (/** @type {Data} */ a) => a.to - a.from + 1 > new Set(gone.filter(g => g >= a.from && g <= a.to)).size;   // an arc of forgotten chapters only goes with them
    const arcs = (v.arcs || []).filter(left).map((/** @type {Data} */ a) => ({ ...a, from: s.from(a.from), to: s.until(a.to) }));
    return { ...v, chapters, arcs, ...(Number.isInteger(v.total) ? { total: s.until(v.total) } : {}) };
  });
  return { count: count.n, files };
}

module.exports = { shift, ledger, continuity, ignored, own };
