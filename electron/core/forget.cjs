// Forget chapters that are gone (author, 2026-12-15: "I deleted all chapters, yet there are still things in the
// roadmap"). Deleting chapter files leaves behind what Inkwright learned from them: the chapter log, roadmap entries
// made from them, the ledger's per-chapter lines and items, continuity changes and snapshots, story summaries, the
// outline's "written" entries, and the plan cards those chapters used up. `plan()` says what would go; `apply()` does
// it. Things the author or the planning session made are kept (a roadmap entry tied to a gone chapter is only
// untied). Every file it changes keeps its old copy in the novel's backups.
// A chapter from the middle: the later ones move up, and so does what is kept by their number (renumber.cjs).
const renumber = require('./renumber.cjs');
const AUTO = new Set(['claude', 'margin', 'continuity', 'agent']);

/** @param {any} novel */
function state(novel) {
  const paths = new Set(novel.chapterPaths());
  const log = novel.load('chapter-log.json', []) || [];
  const keepN = novel.chapters().length;
  const gone = log.filter((/** @type {any} */ e) => e.path ? !paths.has(e.path) : Number(e.number) > keepN);
  const kept = log.filter((/** @type {any} */ e) => !gone.includes(e));
  // The numbers the gone ones had. A log that already disagrees with the files (a chapter was written after one was deleted)
  // can't say which number means which chapter: then only what lies past the end goes, as before.
  const order = novel.chapterPaths(), dead = /** @type {number[]} */ ([...new Set(gone.map((/** @type {any} */ e) => Number(e.number)).filter((/** @type {number} */ n) => n > 0))]);
  const s = renumber.shift(dead), sure = kept.every((/** @type {any} */ e) => !e.path || s.at(Number(e.number)) === order.indexOf(e.path) + 1);
  const last = kept.reduce((/** @type {number} */ m, /** @type {any} */ e) => Math.max(m, Number(e.number) || 0), 0);
  const map = novel.load('roadmap.json', null);
  const loose = (/** @type {any} */ n) => n.chapter && !paths.has(n.chapter);
  const drop = (map?.nodes || []).filter((/** @type {any} */ n) => loose(n) && (AUTO.has(n.origin) || !n.origin));
  const untie = (map?.nodes || []).filter((/** @type {any} */ n) => loose(n) && !drop.includes(n));
  const lost = sure ? dead : dead.filter(n => n > last);
  return { paths, log, gone, kept: kept.map((/** @type {any} */ e) => (e.path ? { ...e, number: order.indexOf(e.path) + 1 } : e)), last, map, drop, untie, lost, up: lost.some(n => n < last), sure };
}

/** An arc's summary stays when it covers only chapters before the first gone one. @param {any} a @param {{ last: number, lost: number[] }} s */
const keepArc = (a, s) => (a.chapters?.[1] || 0) <= s.last && !s.lost.some(n => n <= (a.chapters?.[1] || 0));

const order = (/** @type {any} */ novel) => novel.chapterPaths().length;

/** What forgetting the gone chapters would remove. @param {any} novel */
function plan(novel) {
  const s = state(novel);
  const chNo = (/** @type {any} */ x) => Number(String(x?.chapter ?? '').replace(/^\D+/, '')) || 0;
  const goes = (/** @type {number} */ n) => n > s.last || s.lost.includes(n);
  const ledger = novel.load('ledger.json', null);
  const cont = novel.load('inkwright/continuity.json', null);
  const mem = novel.load('inkwright/memory.json', null);
  return {
    chapters: s.gone.map((/** @type {any} */ e) => ({ number: e.number, title: e.title })),
    keep: s.last,
    log: s.gone.length,
    roadmap: s.drop.length, untied: s.untie.length,
    ledger: (ledger?.perChapter || []).filter((/** @type {any} */ x) => goes(chNo(x))).length + (ledger?.items || []).filter((/** @type {any} */ x) => goes(chNo(x))).length,
    continuity: (cont?.diffs || []).filter((/** @type {any} */ d) => goes(Number(d.chapter))).length,
    summaries: Object.values(mem?.arcs || {}).filter((/** @type {any} */ a) => !keepArc(a, s)).length + (mem?.book && s.gone.length ? 1 : 0),
    // later chapters move up; `own`: how many numbers the author set would have to move with them
    up: s.up, own: s.up ? renumber.own(novel, s.lost).count : 0, sure: s.sure,
  };
}

/** Forgets the gone chapters. @param {any} novel @param {{ own?: boolean }} [o] own: the author's own chapter numbers move up too */
function apply(novel, { own = false } = {}) {
  const p = plan(novel);
  if (!p.log && !p.roadmap && !p.untied) return p;
  const s = state(novel);
  if (own && s.up) for (const [name, v] of Object.entries(renumber.own(novel, s.lost).files)) novel.store(name, v);
  const K = s.last, middle = s.lost.filter(n => n < K);
  const chNo = (/** @type {any} */ x) => Number(String(x?.chapter ?? '').replace(/^\D+/, '')) || 0;
  novel.store('chapter-log.json', s.kept);

  // roadmap: entries made from gone chapters go, the author's are untied; plan cards for unwritten chapters come back
  if (s.map) {
    const ids = new Set(s.drop.map((/** @type {any} */ n) => n.id));
    const map = { ...s.map, nodes: s.map.nodes.filter((/** @type {any} */ n) => !ids.has(n.id)).map((/** @type {any} */ n) => s.untie.includes(n) ? { ...n, chapter: null } : n),
      links: (s.map.links || []).filter((/** @type {any} */ l) => !ids.has(l.from) && !ids.has(l.to)) };
    for (const k of ['mapped', 'chapters']) if (map[k]) map[k] = Object.fromEntries(Object.entries(map[k]).filter(([path]) => s.paths.has(path)));
    if (middle.length) map.ignored = renumber.ignored(map.ignored, middle);
    const setup = novel.load('setup.json', null);
    if (setup) {
      const have = new Set((map.cards || []).map((/** @type {any} */ c) => c.id));
      const back = require('./planner.cjs').planningCards(setup).filter((/** @type {any} */ c) => c.order > K && !have.has(c.id));
      if (back.length && !(map.cards || []).some((/** @type {any} */ c) => c.origin === 'outline')) map.cards = [...(map.cards || []), ...back].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    }
    novel.store('roadmap.json', map);
  }

  // ledger: the lines of gone chapters go; with no chapter left, the numbers start again from the plan
  let ledger = novel.load('ledger.json', null);
  if (ledger) {
    ledger.perChapter = (ledger.perChapter || []).filter((/** @type {any} */ x) => chNo(x) <= K);
    ledger.items = (ledger.items || []).filter((/** @type {any} */ x) => chNo(x) <= K);
    if (K === 0) { ledger.current = {}; const setup = novel.load('setup.json', null); if (setup) require('./planner.cjs').seedLedger(setup, ledger); }
    if (middle.length) ledger = renumber.ledger(ledger, middle);
    novel.store('ledger.json', ledger);
    novel.write('Progression Ledger.md', require('./pipeline.cjs').renderLedger(ledger, novel.title()), 'edit', 'Forgot the deleted chapters');
  }

  // continuity: back to the snapshot after the last chapter that is left
  const cont = novel.load('inkwright/continuity.json', null);
  if (cont) {
    const keepKey = (/** @type {string} */ k) => Number(k) <= K;
    // Only the end is gone: back to how things stood after the last chapter left. From the middle, later changes still count.
    cont.entities = K === 0 ? {} : cont.snapshots?.[String(K)] || cont.entities;
    cont.snapshots = Object.fromEntries(Object.entries(cont.snapshots || {}).filter(([k]) => keepKey(k)));
    cont.days = Object.fromEntries(Object.entries(cont.days || {}).filter(([k]) => keepKey(k)));
    for (const k of ['sections', 'read']) if (cont[k]) cont[k] = Object.fromEntries(Object.entries(cont[k]).filter(([n]) => keepKey(n)));
    cont.diffs = (cont.diffs || []).filter((/** @type {any} */ d) => Number(d.chapter) <= K);
    novel.store('inkwright/continuity.json', middle.length ? renumber.continuity(cont, middle) : cont);
  }

  // story summaries of arcs that reach past what is left, and the book summary
  const mem = novel.load('inkwright/memory.json', null);
  if (mem) novel.store('inkwright/memory.json', { arcs: Object.fromEntries(Object.entries(mem.arcs || {}).filter(([, a]) => keepArc(a, s))), book: s.gone.length ? null : mem.book });

  // the outline's copies of the gone chapters
  const ol = novel.load('inkwright/outline.json', null);
  if (ol?.chapters) novel.store('inkwright/outline.json', { ...ol, chapters: ol.chapters.filter((/** @type {any} */ c) => !(c.written && c.number > (own ? order(novel) : K))) });
  return p;
}

module.exports = { plan, apply };
