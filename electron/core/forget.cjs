// Forget chapters that are gone (author, 2026-12-15: "I deleted all chapters, yet there are still things in the
// roadmap"). Deleting chapter files leaves behind what Inkwright learned from them: the chapter log, roadmap entries
// made from them, the ledger's per-chapter lines and items, continuity changes and snapshots, story summaries, the
// outline's "written" entries, and the plan cards those chapters used up. `plan()` says what would go; `apply()` does
// it. Things the author or the planning session made are kept (a roadmap entry tied to a gone chapter is only
// untied). Every file it changes keeps its old copy in the novel's backups.
const AUTO = new Set(['claude', 'margin', 'continuity', 'agent']);

/** @param {any} novel */
function state(novel) {
  const paths = new Set(novel.chapterPaths());
  const log = novel.load('chapter-log.json', []) || [];
  const keepN = novel.chapters().length;
  const gone = log.filter((/** @type {any} */ e) => e.path ? !paths.has(e.path) : Number(e.number) > keepN);
  const kept = log.filter((/** @type {any} */ e) => !gone.includes(e));
  const last = kept.reduce((/** @type {number} */ m, /** @type {any} */ e) => Math.max(m, Number(e.number) || 0), 0);
  const map = novel.load('roadmap.json', null);
  const loose = (/** @type {any} */ n) => n.chapter && !paths.has(n.chapter);
  const drop = (map?.nodes || []).filter((/** @type {any} */ n) => loose(n) && (AUTO.has(n.origin) || !n.origin));
  const untie = (map?.nodes || []).filter((/** @type {any} */ n) => loose(n) && !drop.includes(n));
  return { paths, log, gone, kept, last, map, drop, untie };
}

/** What forgetting the gone chapters would remove. @param {any} novel */
function plan(novel) {
  const s = state(novel);
  const chNo = (/** @type {any} */ x) => Number(String(x?.chapter ?? '').replace(/^\D+/, '')) || 0;
  const ledger = novel.load('ledger.json', null);
  const cont = novel.load('inkwright/continuity.json', null);
  const mem = novel.load('inkwright/memory.json', null);
  return {
    chapters: s.gone.map((/** @type {any} */ e) => ({ number: e.number, title: e.title })),
    keep: s.last,
    log: s.gone.length,
    roadmap: s.drop.length, untied: s.untie.length,
    ledger: (ledger?.perChapter || []).filter((/** @type {any} */ x) => chNo(x) > s.last).length + (ledger?.items || []).filter((/** @type {any} */ x) => chNo(x) > s.last).length,
    continuity: (cont?.diffs || []).filter((/** @type {any} */ d) => Number(d.chapter) > s.last).length,
    summaries: Object.values(mem?.arcs || {}).filter((/** @type {any} */ a) => (a.chapters?.[1] || 0) > s.last).length + (mem?.book && s.gone.length ? 1 : 0),
  };
}

/** Forgets the gone chapters. @param {any} novel */
function apply(novel) {
  const p = plan(novel);
  if (!p.log && !p.roadmap && !p.untied) return p;
  const s = state(novel);
  const K = s.last;
  const chNo = (/** @type {any} */ x) => Number(String(x?.chapter ?? '').replace(/^\D+/, '')) || 0;
  novel.store('chapter-log.json', s.kept);

  // roadmap: entries made from gone chapters go, the author's are untied; plan cards for unwritten chapters come back
  if (s.map) {
    const ids = new Set(s.drop.map((/** @type {any} */ n) => n.id));
    const map = { ...s.map, nodes: s.map.nodes.filter((/** @type {any} */ n) => !ids.has(n.id)).map((/** @type {any} */ n) => s.untie.includes(n) ? { ...n, chapter: null } : n),
      links: (s.map.links || []).filter((/** @type {any} */ l) => !ids.has(l.from) && !ids.has(l.to)) };
    for (const k of ['mapped', 'chapters']) if (map[k]) map[k] = Object.fromEntries(Object.entries(map[k]).filter(([path]) => s.paths.has(path)));
    const setup = novel.load('setup.json', null);
    if (setup) {
      const have = new Set((map.cards || []).map((/** @type {any} */ c) => c.id));
      const back = require('./planner.cjs').planningCards(setup).filter((/** @type {any} */ c) => c.order > K && !have.has(c.id));
      if (back.length && !(map.cards || []).some((/** @type {any} */ c) => c.origin === 'outline')) map.cards = [...(map.cards || []), ...back].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    }
    novel.store('roadmap.json', map);
  }

  // ledger: the lines of gone chapters go; with no chapter left, the numbers start again from the plan
  const ledger = novel.load('ledger.json', null);
  if (ledger) {
    ledger.perChapter = (ledger.perChapter || []).filter((/** @type {any} */ x) => chNo(x) <= K);
    ledger.items = (ledger.items || []).filter((/** @type {any} */ x) => chNo(x) <= K);
    if (K === 0) { ledger.current = {}; const setup = novel.load('setup.json', null); if (setup) require('./planner.cjs').seedLedger(setup, ledger); }
    novel.store('ledger.json', ledger);
    novel.write('Progression Ledger.md', require('./pipeline.cjs').renderLedger(ledger, novel.title()), 'edit', 'Forgot the deleted chapters');
  }

  // continuity: back to the snapshot after the last chapter that is left
  const cont = novel.load('inkwright/continuity.json', null);
  if (cont) {
    const keepKey = (/** @type {string} */ k) => Number(k) <= K;
    cont.entities = K === 0 ? {} : cont.snapshots?.[String(K)] || cont.entities;
    cont.snapshots = Object.fromEntries(Object.entries(cont.snapshots || {}).filter(([k]) => keepKey(k)));
    cont.days = Object.fromEntries(Object.entries(cont.days || {}).filter(([k]) => keepKey(k)));
    cont.diffs = (cont.diffs || []).filter((/** @type {any} */ d) => Number(d.chapter) <= K);
    novel.store('inkwright/continuity.json', cont);
  }

  // story summaries of arcs that reach past what is left, and the book summary
  const mem = novel.load('inkwright/memory.json', null);
  if (mem) novel.store('inkwright/memory.json', { arcs: Object.fromEntries(Object.entries(mem.arcs || {}).filter(([, a]) => ((/** @type {any} */ (a)).chapters?.[1] || 0) <= K)), book: s.gone.length ? null : mem.book });

  // the outline's copies of the gone chapters
  const ol = novel.load('inkwright/outline.json', null);
  if (ol?.chapters) novel.store('inkwright/outline.json', { ...ol, chapters: ol.chapters.filter((/** @type {any} */ c) => !(c.written && c.number > K)) });
  return p;
}

module.exports = { plan, apply };
