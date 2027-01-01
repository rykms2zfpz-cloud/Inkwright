// Plot lines as rows (to-do C5; ADR 116): chapters across, setups and people down. A setup's marks come from the
// accepted roadmap (where it is planted, touched, paid off) and, for chapters still to write, from the story outline.
// Nothing new is stored: "come back to it here" is one more line under "must happen" in that chapter's outline.
const roadmap = require('./roadmap.cjs');

const QUIET = 10;        // chapters without a sign of it before the grid points at the gap
const AHEAD = 200;       // no more empty planned columns than this after the last written chapter
const PEOPLE = 40;
const ENTITY = new Set(['character', 'place', 'item', 'lore']);

/** @typedef {'plant' | 'touch' | 'pay' | 'plan'} Mark */
/** @typedef {{ number: number, kind: Mark, note: string, node?: string, ours?: boolean, count?: number }} Cell */
/** @typedef {{ id: string, kind: string, title: string, status: string, cells: Cell[], from: number | null, to: number | null, gap: { from: number, to: number, length: number } | null, note: string }} Row */

const line = (/** @type {string} */ title) => `Come back to “${title}”`;

/** Does a text name something? Whole words only, so that "Art" is not found in "started". @param {string} text @param {any} n */
function names(text, n) {
  const t = text.toLowerCase();
  return [n.title, ...(n.aliases || [])].some(a => {
    const w = String(a || '').trim().toLowerCase();
    if (w.length < 3) return false;
    for (let i = t.indexOf(w); i >= 0; i = t.indexOf(w, i + 1)) if (!/[\p{L}\p{N}]/u.test(t[i - 1] || ' ') && !/[\p{L}\p{N}]/u.test(t[i + w.length] || ' ')) return true;
    return false;
  });
}

/** The longest stretch of chapters without a mark, from the first mark to `end`. @param {number[]} at @param {number} end */
function longestGap(at, end) {
  /** @type {{ from: number, to: number, length: number } | null} */ let best = null;
  const stops = [...at.filter(n => n <= end), end + 1];
  for (let i = 1; i < stops.length; i++) {
    const from = (stops[i - 1] ?? 0) + 1, to = (stops[i] ?? 0) - 1, length = to - from + 1;
    if (length > (best?.length || 0)) best = { from, to, length };
  }
  return best;
}

/**
 * The grid. @param {any} map the roadmap @param {string[]} chapters paths in reading order
 * @param {any} outline the story outline or null @param {Record<string, Record<number, number>>} [mentions] entity → chapter index → times named
 */
function grid(map, chapters, outline, mentions = {}) {
  const written = chapters.length, idx = new Map(chapters.map((c, i) => [c, i + 1]));
  /** @type {Map<number, any>} */ const plans = new Map((outline?.chapters || []).filter((/** @type {any} */ c) => c.number > written).map((/** @type {any} */ c) => [c.number, c]));
  const last = Math.max(written, Math.min(written + AHEAD, Math.max(outline?.total || 0, ...plans.keys(), 0)));
  const columns = Array.from({ length: last }, (_, i) => ({ number: i + 1, path: chapters[i] || null, title: chapters[i] ? String(chapters[i].split('/').pop()).replace(/\.md$/i, '') : plans.get(i + 1)?.title || '' }));
  const byID = new Map(map.nodes.map((/** @type {any} */ n) => [n.id, n])), links = map.links.filter((/** @type {any} */ l) => !l.proposed);
  const chapterOf = (/** @type {any} */ n) => (n && !n.proposed && n.chapter != null ? idx.get(n.chapter) : undefined);
  const planned = (/** @type {any} */ n) => {
    /** @type {Cell[]} */ const out = [];
    for (const [number, c] of plans) {
      if (number > last) continue;
      const mine = (c.happens || []).includes(line(n.title));
      if (mine || names([c.title, c.summary, ...(c.happens || []), c.purpose].filter(Boolean).join('\n'), n)) out.push({ number, kind: 'plan', note: c.title || `Chapter ${number}`, ours: mine });
    }
    return out;
  };

  /** @param {any} t @returns {Row} */
  const thread = t => {
    /** @type {Map<number, Cell>} */ const cells = new Map();
    const rank = { plan: 0, touch: 1, plant: 2, pay: 3 };
    const put = (/** @type {Cell} */ c) => { const was = cells.get(c.number); if (!was || rank[c.kind] > rank[was.kind]) cells.set(c.number, { ...c, note: [was?.note, c.note].filter(Boolean).join(' · ') }); else was.note = [was.note, c.note].filter(Boolean).join(' · '); };
    for (const l of links) {
      if (l.from !== t.id && l.to !== t.id) continue;
      const other = byID.get(l.from === t.id ? l.to : l.from), number = chapterOf(other);
      if (number) put({ number, kind: l.kind === 'paysOff' && l.from === t.id ? 'pay' : 'touch', note: other.title, node: other.id });
    }
    const own = chapterOf(t);
    if (own && !cells.has(own)) put({ number: own, kind: 'touch', note: 'Set up here', node: t.id });
    for (const c of planned(t)) put(c);
    const list = [...cells.values()].sort((a, b) => a.number - b.number), first = list[0];
    if (first?.kind === 'touch') first.kind = 'plant';
    const status = String(t.status || 'open').toLowerCase(), pay = list.filter(c => c.kind === 'pay').at(-1), closed = !!pay || status !== 'open';
    const to = pay ? pay.number : closed ? list.at(-1)?.number ?? null : Math.max(written, list.at(-1)?.number || 0) || null;
    const gap = first && to ? longestGap(list.map(c => c.number), to) : null, big = gap && gap.length >= QUIET ? gap : null;
    const quiet = big && !closed && big.to === to;
    return { id: t.id, kind: 'thread', title: t.title, status: pay ? 'paid' : status, cells: list, from: first?.number ?? null, to, gap: big,
      note: !first ? 'Not tied to a chapter yet' : quiet ? `Quiet for ${big.length} chapters` : big ? `${big.length} chapters without it (${big.from}–${big.to})` : '' };
  };

  /** @param {any} n @returns {Row} */
  const person = n => {
    /** @type {Cell[]} */ const list = Object.entries(mentions[n.id] || {}).map(([i, count]) => ({ number: Number(i) + 1, kind: /** @type {Mark} */ ('touch'), note: `Named ${count === 1 ? 'once' : `${count} times`}`, count }));
    list.push(...planned(n)); list.sort((a, b) => a.number - b.number);
    const from = list[0]?.number ?? null, to = list.at(-1)?.number ?? null, gap = from && to ? longestGap(list.map(c => c.number), to) : null, big = gap && gap.length >= QUIET ? gap : null;
    return { id: n.id, kind: n.kind, title: n.title, status: n.status || '', cells: list, from, to, gap: big, note: big ? `Away for ${big.length} chapters (${big.from}–${big.to})` : '' };
  };

  const nodes = map.nodes.filter((/** @type {any} */ n) => !n.proposed);
  const state = (/** @type {Row} */ r) => (r.from == null ? 2 : r.status === 'open' ? 0 : 1);
  const threads = nodes.filter((/** @type {any} */ n) => n.kind === 'thread').map(thread).sort((/** @type {Row} */ a, /** @type {Row} */ b) => state(a) - state(b) || (a.from ?? 0) - (b.from ?? 0));
  const people = nodes.filter((/** @type {any} */ n) => ENTITY.has(n.kind)).map(person).filter((/** @type {Row} */ r) => r.cells.length)
    .sort((/** @type {Row} */ a, /** @type {Row} */ b) => Number(b.kind === 'character') - Number(a.kind === 'character') || b.cells.length - a.cells.length).slice(0, PEOPLE);
  const arcs = (outline?.arcs || []).filter((/** @type {any} */ a) => a.from <= last).map((/** @type {any} */ a) => ({ name: a.name, from: a.from, to: Math.min(a.to, last) }));
  return { columns, written, threads, people, arcs, outline: !!outline, follow: !!outline?.follow };
}

/**
 * The setups a reader still carries at the end of a chapter: set up by then, not paid off yet, the longest quiet first.
 * `last`: where it was seen last until then. `next`: its next mark after that. `pays`: the chapter that settles it.
 * @param {any} novel @param {number} number @returns {{ id: string, title: string, from: number, last: number, next: { number: number, kind: Mark } | null, pays: number | null }[]}
 */
function openAt(novel, number) {
  const { threads } = grid(roadmap.normalize(novel.load('roadmap.json', null)), novel.chapterPaths(), require('./outline.cjs').load(novel)), out = [];
  for (const t of threads) {
    const before = t.cells.filter((/** @type {any} */ c) => c.number <= number), after = t.cells.find((/** @type {any} */ c) => c.number > number), pay = t.cells.filter((/** @type {any} */ c) => c.kind === 'pay').at(-1)?.number ?? null, last = before.at(-1);
    if (t.from == null || !last || (pay != null ? pay <= number : t.status !== 'open')) continue;
    out.push({ id: t.id, title: t.title, from: t.from, last: last.number, next: after ? { number: after.number, kind: after.kind } : null, pays: pay });
  }
  return out.sort((a, b) => a.last - b.last || a.from - b.from);
}

/** The grid of a novel. @param {any} novel */
function load(novel) {
  const map = roadmap.normalize(novel.load('roadmap.json', null)), chapters = novel.chapterPaths();
  return grid(map, chapters, require('./outline.cjs').load(novel), roadmap.mentions(map, chapters, p => novel.read(p), (c, key, make) => novel.once(c, 'mentions', key, make)));
}

/**
 * Plans to come back to a setup (or a person) in a chapter that is still to write, or takes that plan back. Only our own
 * line is ever removed; what the author wrote stays. @param {any} novel @param {string} id @param {number} number @param {boolean} on
 */
function plan(novel, id, number, on) {
  const err = (/** @type {string} */ m, /** @type {string} */ code) => Object.assign(new Error(m), { code });
  const O = require('./outline.cjs'), o = O.load(novel), n = roadmap.normalize(novel.load('roadmap.json', null)).nodes.find((/** @type {any} */ x) => x.id === id);
  if (!n) throw err('That entry is no longer on the roadmap.', 'PLOT_GONE');
  if (!o) throw err('Make a story outline first; then you can plan ahead here.', 'OUTLINE_NONE');
  if (!Number.isInteger(number) || number <= novel.chapterPaths().length) throw err('That chapter is already written. Plan it for a later one.', 'PLOT_WRITTEN');
  if (number > Math.max(o.total || 0, ...o.chapters.map((/** @type {any} */ c) => c.number))) throw err(`The outline ends before chapter ${number}. Make it longer first.`, 'PLOT_AFTER');
  const happens = (o.chapters.find((/** @type {any} */ c) => c.number === number)?.happens || []), text = line(n.title);
  if (on ? happens.includes(text) : !happens.includes(text)) return load(novel);
  if (on && happens.length >= 8) throw err(`Chapter ${number} already has eight things that must happen. Take one out first.`, 'PLOT_FULL');
  O.edit(novel, number, { happens: on ? [...happens, text] : happens.filter((/** @type {string} */ h) => h !== text) });
  return load(novel);
}

module.exports = { openAt, grid, load, plan, longestGap, line, QUIET };
