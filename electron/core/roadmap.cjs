// The story roadmap: a node graph of the plot (events, setups, characters, places, items, lore) with typed wires,
// stored in `.margin/roadmap.json` (same format as Margin) so the author, Inkwright and Claude can all extend it.
const crypto = require('crypto');
const { sha } = require('./novel.cjs');

/**
 * @typedef {{ entity: string, key: string, value: string }} NodeState
 * @typedef {{ id: string, kind: string, title: string, summary?: string, chapter?: string | null, status?: string, states?: NodeState[],
 *   aliases?: string[], anchor?: { quote: string, prefix?: string, suffix?: string, hint?: number }, order?: number | null, x?: number, y?: number,
 *   proposed?: boolean, comment?: string } & Record<string, any>} RNode
 * @typedef {{ id: string, from: string, to: string, kind: string, note?: string, proposed?: boolean } & Record<string, any>} RLink
 * @typedef {{ version: number, nodes: RNode[], links: RLink[], mapped: Record<string, string>, chapters: Record<string, any>, cards: any[],
 *   plan: Record<string, any>, ignored: string[] } & Record<string, any>} RMap
 * @typedef {{ id: string, severity: number, text: string, nodes: string[], link?: string, forClaude?: boolean }} RIssue
 * @typedef {(chapter: string) => string} TextOf
 */
const KINDS = ['event', 'thread', 'character', 'place', 'item', 'lore'];
const ENTITY = new Set(['character', 'place', 'item', 'lore']);
/** @type {Record<string, string>} */
const LINKS = {
  causes: 'causes', enables: 'enables', prevents: 'prevents', plants: 'sets up', paysOff: 'paid off by', involves: 'involves', at: 'happens at', uses: 'uses',
};
const CAUSAL = new Set(['causes', 'enables', 'prevents']);
const UNAVAILABLE = new Set(['dead', 'deceased', 'killed', 'missing', 'lost', 'destroyed', 'gone', 'imprisoned', 'sealed']);

/** @returns {RMap} */
function empty() { return { version: 1, nodes: [], links: [], mapped: {}, chapters: {}, cards: [], plan: {}, ignored: [] }; }
/** @param {any} m @returns {RMap} */
function normalize(m) { return { ...empty(), ...(m || {}) }; }

/** @param {unknown} t */
function slug(t) { return String(t).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 4).join('-') || 'node'; }
/** @param {string} kind @param {unknown} title */
function newID(kind, title) { return `${kind.slice(0, 2)}-${slug(title)}-${crypto.randomUUID().slice(0, 4)}`; }
function linkID() { return 'l-' + crypto.randomUUID().slice(0, 8); }

/** @typedef {{ placed: { id: string, rank: number, moved: boolean }[], notes: Record<string, string> }} Happening what `storyOrder.arrange` gives */

/** Place of a node in the telling: explicit order, else its chapter's position. @param {RNode} n @param {Record<string, number>} idx @returns {number | null} */
function time(n, idx) {
  const at = n.chapter == null ? undefined : idx[n.chapter];
  if (at == null) return n.order ?? null;
  return at + (n.order != null ? (n.order % 1) : 0.5);
}

// ---------- layout ----------
const W = 230, HEADER = 26, ROW = 18, COLUMN = 300, GAP = 30, SHELF_ROWS = 8, SHELF_GAP = 80;
/** @type {Record<string, number>} */
const INPUTS = { event: 5, thread: 1 };
/** @type {Record<string, number>} */
const OUTPUTS = { event: 2, thread: 1, character: 1, place: 1, item: 1, lore: 1 };
/** @param {RNode} n */
function height(n) {
  let h = HEADER + 6 + Math.max(INPUTS[n.kind] || 0, OUTPUTS[n.kind] || 0) * ROW;
  if (n.summary) h += 34;
  if (n.states?.length) h += Math.min(n.states.length, 3) * 14 + 4;
  return h + 20;
}

/** Places nodes without a position: one column per chapter; nodes tied to no chapter go on the shelf left of chapter 1. */
/** @param {RMap} map @param {string[]} chapters */
function autoPlace(map, chapters) {
  /** @type {Record<string, number>} */
  const col = Object.fromEntries(chapters.map((c, i) => [c, i]));
  /** @type {Record<number, number>} */
  const nextY = {};
  /** @type {Record<number, number>} */
  const nextEntityY = {};
  /** @type {Record<number, number>} */
  const stacked = {};
  let minX = 0;
  for (const n of map.nodes) {
    if (n.x == null || n.y == null) continue;
    const c = Math.round(n.x / COLUMN);
    minX = Math.min(minX, n.x);
    if (n.x <= -SHELF_GAP / 2) continue;
    if (ENTITY.has(n.kind)) { nextEntityY[c] = Math.min(nextEntityY[c] ?? -GAP, n.y - GAP); stacked[c] = (stacked[c] || 0) + 1; }
    else nextY[c] = Math.max(nextY[c] || 0, n.y + height(n) + GAP);
  }
  /** @type {RNode[]} */
  const shelf = [];
  for (const n of map.nodes) {
    if (n.x != null && n.y != null) continue;
    const linked = map.links.filter(l => l.from === n.id || l.to === n.id).map(l => (l.from === n.id ? l.to : l.from));
    const cols = map.nodes.map(x => (linked.includes(x.id) && x.chapter != null ? col[x.chapter] : undefined)).filter(/** @returns {x is number} */ x => x != null);
    const own = n.chapter != null ? col[n.chapter] : undefined;
    const c = own != null ? own : (cols.length ? Math.min(...cols) : null);
    if (c == null) { shelf.push(n); continue; }
    if (ENTITY.has(n.kind)) {
      if ((stacked[c] || 0) >= 5) { shelf.push(n); continue; }
      stacked[c] = (stacked[c] || 0) + 1;
      const top = (nextEntityY[c] ?? -GAP) - height(n);
      n.x = c * COLUMN; n.y = top; nextEntityY[c] = top - GAP;
    } else {
      const y = nextY[c] || 0;
      n.x = c * COLUMN; n.y = y; nextY[c] = y + height(n) + GAP;
    }
  }
  if (!shelf.length) return map;
  /** @type {RNode[][]} */
  const columns = [];
  for (const k of ['thread', 'event', 'character', 'place', 'item', 'lore']) {
    const ofKind = shelf.filter(n => n.kind === k).sort((a, b) => a.title.localeCompare(b.title));
    for (let i = 0; i < ofKind.length; i += SHELF_ROWS) columns.push(ofKind.slice(i, i + SHELF_ROWS));
  }
  const right = Math.min(minX, 0) - SHELF_GAP - W;
  columns.forEach((ns, j) => {
    const x = right - (columns.length - 1 - j) * COLUMN;
    let y = 0;
    for (const n of ns) { n.x = x; n.y = y; y += height(n) + GAP; }
  });
  return map;
}

// ---------- continuity checks ----------
/**
 * @param {RMap} map @param {string[]} chapters @param {TextOf} textOf @param {Record<string, Record<number, number>>} [mentions]
 * @param {{ threadWarnAfter?: number, absentWarnAfter?: number }} [settings] @param {Happening | null} [story] the order in which things happen, where it differs from the telling (ADR 137)
 * @returns {RIssue[]}
 */
function check(map, chapters, textOf, mentions = {}, settings = {}, story = null) {
  const threadWarnAfter = settings.threadWarnAfter ?? 30, absentWarnAfter = settings.absentWarnAfter ?? 15;
  /** @type {RIssue[]} */
  const out = [];
  /** @type {Record<string, number>} */
  const idx = Object.fromEntries(chapters.map((c, i) => [c, i]));
  /** @type {Record<string, RNode | undefined>} */
  const byID = Object.fromEntries(map.nodes.map(n => [n.id, n]));
  const accepted = map.links.filter(l => !l.proposed);
  /** @param {string} id */
  const name = id => byID[id]?.title || id;
  /** @param {RNode} n */
  const chName = n => (n.chapter ? (n.chapter.split('/').pop() ?? '').replace(/\.md$/i, '') : 'no chapter');

  const place = new Map((story?.placed || []).map(p => [p.id, p]));
  for (const l of accepted.filter(l => CAUSAL.has(l.kind))) {
    const a = byID[l.from], b = byID[l.to]; if (!a || !b) continue;
    const pa = place.get(a.id), pb = place.get(b.id);
    if (pa && pb && (pa.moved || pb.moved)) {   // the author said when one of them happens: go by that
      if (pa.rank > pb.rank) out.push({ id: `order-${l.id}`, severity: 2, text: `“${a.title}” ${LINKS[l.kind]} “${b.title}”, but it happens later by your story order.`, nodes: [a.id, b.id], link: l.id });
      continue;
    }
    const ta = time(a, idx), tb = time(b, idx); if (ta == null || tb == null) continue;
    if (a.chapter === b.chapter && (a.order == null || b.order == null)) continue;
    if (ta > tb + 1e-6) out.push({ id: `order-${l.id}`, severity: 2, text: `“${a.title}” ${LINKS[l.kind]} “${b.title}”, but it happens later (${a.chapter === b.chapter ? 'by story order' : `${chName(a)} vs ${chName(b)}`}). If one is a flashback, click it and say when it happens.`, nodes: [a.id, b.id], link: l.id });
  }
  for (const l of accepted.filter(l => l.kind === 'paysOff')) {
    const thread = byID[l.from], payoff = byID[l.to]; if (!thread || !payoff) continue;
    const tp = time(payoff, idx); if (tp == null) continue;
    for (const p of accepted.filter(p => p.kind === 'plants' && p.to === thread.id)) {
      const setup = byID[p.from]; const ts = setup ? time(setup, idx) : null;
      if (setup && ts != null && ts > tp) out.push({ id: `payoff-${l.id}-${p.id}`, severity: 2, text: `“${thread.title}” is paid off in ${chName(payoff)} before it is set up in ${chName(setup)}.`, nodes: [thread.id, payoff.id, setup.id], link: l.id });
    }
  }
  const events = map.nodes.filter(n => n.kind === 'event' && !n.proposed).map(e => /** @type {[RNode, number | null]} */ ([e, story ? place.get(e.id)?.rank ?? null : time(e, idx)])).filter(x => x[1] != null).sort((a, b) => (a[1] ?? 0) - (b[1] ?? 0));
  /** @type {Record<string, [string, RNode]>} */
  const status = {};
  for (const [e] of events) {
    for (const pl of accepted.filter(l => l.to === e.id && ['involves', 'uses', 'at'].includes(l.kind))) {
      const st = status[pl.from];
      if (st && UNAVAILABLE.has(st[0].toLowerCase())) out.push({ id: `status-${e.id}-${pl.from}`, severity: 2, text: `${name(pl.from)} takes part in “${e.title}” (${chName(e)}) but is ${st[0]} since “${st[1].title}” (${chName(st[1])}).`, nodes: [e.id, pl.from, st[1].id], link: pl.id });
    }
    for (const s of e.states || []) if (String(s.key).toLowerCase() === 'status') status[s.entity] = [s.value, e];
  }
  const last = chapters.length - 1;
  for (const t of map.nodes.filter(n => n.kind === 'thread' && !n.proposed)) {
    const paid = accepted.some(l => l.kind === 'paysOff' && l.from === t.id);
    const st = (t.status || 'open').toLowerCase();
    if (!paid && st === 'open') {
      const plantedIn = accepted.filter(l => l.kind === 'plants' && l.to === t.id).map(l => { const n = byID[l.from]; return n?.chapter != null ? idx[n.chapter] : undefined; }).filter(/** @returns {x is number} */ x => x != null);
      const p = plantedIn.length ? Math.min(...plantedIn) : (t.chapter != null ? idx[t.chapter] : undefined);
      if (p != null && last - p >= threadWarnAfter) out.push({ id: `thread-${t.id}`, severity: 1, text: `Setup “${t.title}” has been open for ${last - p} chapters. Pay it off, or mark it dropped on purpose.`, nodes: [t.id], forClaude: true });
    } else if (st === 'paid' && !paid) out.push({ id: `paidnolink-${t.id}`, severity: 0, text: `“${t.title}” is marked paid off, but no event is wired to its “paid off by” socket.`, nodes: [t.id] });
  }
  if (Object.keys(mentions).length && last > 0) {
    const open = new Set(map.nodes.filter(n => n.kind === 'thread' && (n.status || 'open') === 'open').map(n => n.id));
    const threadEvents = accepted.filter(l => open.has(l.to) && l.kind === 'plants').map(l => l.from);
    for (const c of map.nodes.filter(n => n.kind === 'character' && !n.proposed && !UNAVAILABLE.has((n.status || '').toLowerCase()))) {
      if (!accepted.some(l => l.kind === 'involves' && l.from === c.id && threadEvents.includes(l.to))) continue;
      const seen = Object.keys(mentions[c.id] || {}).map(Number);
      if (!seen.length) continue;
      const lastSeen = Math.max(...seen);
      if (last - lastSeen >= absentWarnAfter) out.push({ id: `absent-${c.id}`, severity: 1, text: `${c.title} is part of an open setup but hasn't appeared for ${last - lastSeen} chapters.`, nodes: [c.id] });
    }
  }
  for (const e of map.nodes.filter(n => n.kind === 'event' && !n.proposed)) {
    const ls = accepted.filter(l => (l.from === e.id || l.to === e.id) && (CAUSAL.has(l.kind) || l.kind === 'plants' || l.kind === 'paysOff'));
    if (!ls.length && !(e.states || []).length) out.push({ id: `isolated-${e.id}`, severity: 0, text: `“${e.title}” is not connected to anything: nothing leads to it and nothing follows from it. Does the story need it?`, nodes: [e.id] });
  }
  for (const n of map.nodes.filter(n => n.anchor?.quote && n.chapter && idx[n.chapter] != null)) {
    if (!textOf(n.chapter ?? '').includes(n.anchor?.quote ?? '')) out.push({ id: `anchor-${n.id}`, severity: 1, text: `The passage behind “${n.title}” changed (${chName(n)}). Check the node is still true.`, nodes: [n.id], forClaude: true });
  }
  const skip = new Set();
  for (const e of map.ignored || []) {
    const [id = '', until] = String(e).split('@');
    if (until != null) { if (chapters.length <= +until) skip.add(id); } else skip.add(id);
  }
  return out.filter(i => !skip.has(i.id)).sort((a, b) => b.severity - a.severity);
}

const LETTER = /[\p{L}\p{N}]/u, NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;   // languages that write words without spaces
/**
 * Chapter → how often each entity is named, for "hasn't appeared for N chapters". `once` keeps the counts of a chapter until it changes (Novel.once).
 * @param {RMap} map @param {string[]} chapters @param {TextOf} textOf @param {(c: string, key: string, make: (text: string) => [string, number][]) => [string, number][]} [once]
 */
function mentions(map, chapters, textOf, once = (c, _key, make) => make(textOf(c))) {
  /** @type {Record<string, Record<number, number>>} */
  const out = {};
  const ents = map.nodes.filter(n => ENTITY.has(n.kind));
  const key = ents.map(n => [n.id, n.title, ...(n.aliases || [])].join('|')).join('\n');
  const count = (/** @type {string} */ text) => {
    const t = text.toLowerCase();
    // whole words only: "Ash" is not in "washed". A name of two letters counts as it is written, so that "Ed" is not every "ed"
    const often = (/** @type {string} */ a) => {
      const name = String(a || '').trim(), exact = name.length < 3, where = exact ? text : t, w = exact ? name : name.toLowerCase(), joined = NO_SPACES.test(name);
      let k = 0;
      if (name.length > 1) for (let i = where.indexOf(w); i >= 0; i = where.indexOf(w, i + w.length)) if (joined || (!LETTER.test(where[i - 1] || ' ') && !LETTER.test(where[i + w.length] || ' '))) k++;
      return k;
    };
    return ents.map(n => /** @type {[string, number]} */ ([n.id, [n.title, ...(n.aliases || [])].reduce((acc, a) => acc + often(a), 0)])).filter(([, k]) => k);
  };
  chapters.forEach((c, i) => { for (const [id, k] of once(c, key, count)) (out[id] = out[id] || {})[i] = k; });
  return out;
}

/** @param {RMap} map @param {string[]} chapters @param {TextOf} textOf */
function unmapped(map, chapters, textOf, print = (/** @type {string} */ c) => sha(textOf(c))) { return chapters.filter(c => map.mapped?.[c] !== print(c)); }

const COMMON = new Set('the and for her his with from that this into who old new'.split(' '));
/** Compact roadmap state for Claude: ids for wiring, current status, open setups, recent events. */
/** @param {RMap} map @param {string[]} chapters @param {{ recent?: number, includeProposed?: boolean, issues?: RIssue[], about?: string, story?: Happening | null, hidden?: Set<string> }} [o] hidden: chapters whose events are not told (explicit ones); about: a text; of a large roadmap only the entries it names go in */
function packet(map, chapters, { recent = 4, includeProposed = false, issues = [], about = '', story = null, hidden = new Set() } = {}) {
  // A roadmap of hundreds of entries: those the text names, and how many others there are (ADR 130). A new entry with the name of an old one is never made twice, see mergeAdditions.
  const words = about.toLowerCase(), named = (/** @type {RNode} */ n) => n.title.toLowerCase().split(/\s+/).some(w => w.length > 2 && !COMMON.has(w) && words.includes(w));
  const pick = (/** @type {RNode[]} */ list) => (about && list.length > 40 ? list.filter(named) : list);
  const others = (/** @type {RNode[]} */ list) => { const n = list.length - pick(list).length; return n ? `; and ${n} others this text does not name` : ''; };
  /** @type {Record<string, number>} */
  const idx = Object.fromEntries(chapters.map((c, i) => [c, i]));
  /** @param {RNode} n */
  const usable = n => includeProposed || !n.proposed;
  const evs = map.nodes.filter(n => n.kind === 'event' && usable(n)).sort((a, b) => (time(a, idx) ?? 0) - (time(b, idx) ?? 0));
  /** @type {Record<string, string>} */
  const current = {};
  const rank = new Map((story?.placed || []).map(p => [p.id, p.rank]));   // a flashback says nothing about how someone is now
  for (const e of story ? [...evs].sort((a, b) => (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1)) : evs) for (const s of e.states || []) if (s.key === 'status') current[s.entity] = s.value;
  let md = '## Roadmap (ids for wiring)\n';
  for (const k of ['character', 'place', 'item', 'lore']) {
    const ns = map.nodes.filter(n => n.kind === k && usable(n)).sort((a, b) => a.title.localeCompare(b.title));
    if (!ns.length) continue;
    md += `${k.charAt(0).toUpperCase() + k.slice(1)}s: ` + pick(ns).map(n => { const st = current[n.id] ?? n.status; return `${n.title} \`${n.id}\`${st ? ` [${st}]` : ''}`; }).join('; ') + others(ns) + '\n';
  }
  const open = map.nodes.filter(n => n.kind === 'thread' && usable(n) && (n.status || 'open') === 'open');
  if (open.length) md += 'Open setups: ' + pick(open).map(n => `${n.title} \`${n.id}\``).join('; ') + others(open) + '\n';
  const recentCh = new Set(chapters.slice(-recent));
  const recentEv = evs.filter(e => recentCh.has(e.chapter ?? '') && !hidden.has(e.chapter ?? ''));
  if (recentEv.length) md += 'Recent events:\n' + recentEv.map(e => `- \`${e.id}\` ${e.title}${story?.notes[e.id] ? ` (told here, happens ${story.notes[e.id]})` : ''}${e.summary ? ' — ' + e.summary.slice(0, 200) : ''}${(e.states || []).map(s => ` ⇒ ${s.entity}.${s.key}=${s.value}`).join('')}`).join('\n') + '\n';
  const warn = issues.filter(i => i.severity >= 1).slice(0, 8);
  if (warn.length) md += 'Continuity warnings: ' + warn.map(i => i.text).join(' | ') + '\n';
  return md;
}

/** Merges additions (from Claude or the continuity pass) as proposals the author settles. Returns counts. */
/** @param {RMap} map @param {any} raw @param {string[]} chapters @param {TextOf} textOf */
function mergeAdditions(map, raw, chapters, textOf) {
  let newNodes = 0, newLinks = 0, comments = 0;
  const existing = new Set(map.nodes.map(n => n.id));
  const byTitle = new Map(map.nodes.map(n => [`${n.kind}|${n.title.toLowerCase()}`, n.id]));
  /** @type {Record<string, string>} */
  const remap = {};
  for (const n of raw.nodes || []) {
    if (!n || !n.id) continue;
    if (existing.has(n.id)) {
      const t = map.nodes.find(x => x.id === n.id);
      if (n.comment && t) { t.comment = [t.comment, `Claude: ${n.comment}`].filter(Boolean).join('\n'); comments++; }
      continue;
    }
    if (!KINDS.includes(n.kind)) continue;
    const same = byTitle.get(`${n.kind}|${String(n.title || '').toLowerCase()}`);
    if (same && n.kind !== 'event') { remap[n.id] = same; continue; }   // an entity we already have under another id
    // Claude's proposal: unset fields stay undefined and are dropped when the map is saved.
    /** @type {any} */
    const m = { id: n.id, kind: n.kind, title: n.title || n.id, summary: n.summary || '', chapter: n.chapter || null, status: n.status, states: n.states, aliases: n.aliases,
      anchor: n.anchor?.quote ? { quote: n.anchor.quote, prefix: '', suffix: '', hint: 0 } : undefined, storyTime: n.storyTime, order: n.order,
      comment: n.comment, proposed: true, origin: 'claude', created: new Date().toISOString() };
    if (m.chapter && !chapters.includes(m.chapter)) m.chapter = null;
    map.nodes.push(m); newNodes++;
  }
  const ids = new Set(map.nodes.map(n => n.id));
  for (const l0 of raw.links || []) {
    const l = { ...l0, from: remap[l0.from] || l0.from, to: remap[l0.to] || l0.to };
    if (!ids.has(l.from) || !ids.has(l.to) || !LINKS[l.kind]) continue;
    if (map.links.some(x => x.from === l.from && x.to === l.to && x.kind === l.kind)) continue;
    map.links.push({ id: l.id && !map.links.some(x => x.id === l.id) ? l.id : linkID(), from: l.from, to: l.to, kind: l.kind, note: l.note, proposed: true, origin: 'claude' });
    newLinks++;
  }
  for (const p of raw.mapped || []) if (chapters.includes(p)) map.mapped[p] = sha(textOf(p));
  if (raw.cardsDone?.length) map.cards = (map.cards || []).filter((/** @type {any} */ c) => !raw.cardsDone.includes(c.id));
  autoPlace(map, chapters);
  return { newNodes, newLinks, comments };
}

/** @param {RMap} map @param {{ accept?: string[], reject?: string[] }} o */
function settle(map, { accept = [], reject = [] }) {
  const acc = new Set(accept), rej = new Set(reject);
  map.nodes = map.nodes.filter(n => !rej.has(n.id));
  for (const n of map.nodes) if (acc.has(n.id)) n.proposed = false;
  map.links = map.links.filter(l => !rej.has(l.id));
  for (const l of map.links) if (acc.has(l.id)) l.proposed = false;
  // Accepting a link accepts its ends; a link without both ends goes.
  const ids = new Set(map.nodes.map(n => n.id));
  map.links = map.links.filter(l => ids.has(l.from) && ids.has(l.to));
  for (const l of map.links) if (!l.proposed) for (const n of map.nodes) if (n.id === l.from || n.id === l.to) n.proposed = false;
  return map;
}

/** Readable digest (`.margin/ROADMAP.md`) so Claude doesn't have to read the JSON. */
/** @param {RMap} map @param {string[]} chapters @param {string} title @param {RIssue[]} issues */
function markdown(map, chapters, title, issues) {
  /** @type {Record<string, number>} */
  const idx = Object.fromEntries(chapters.map((c, i) => [c, i]));
  /** @param {string} id */
  const t = id => map.nodes.find(n => n.id === id)?.title || id;
  let md = `# ${title} — story roadmap\n\n_Generated by Inkwright. Edit the roadmap in the app; this file is rewritten._\n\n`;
  for (const c of chapters) {
    const evs = map.nodes.filter(n => n.chapter === c && !n.proposed && (n.kind === 'event' || n.kind === 'thread'));
    if (!evs.length) continue;
    md += `## ${(c.split('/').pop() ?? '').replace(/\.md$/i, '')}\n`;
    for (const e of evs.sort((a, b) => (time(a, idx) ?? 0) - (time(b, idx) ?? 0))) {
      const ins = map.links.filter(l => l.to === e.id && !l.proposed).map(l => `${LINKS[l.kind]} ← ${t(l.from)}`);
      md += `- **${e.title}**${e.summary ? ': ' + e.summary : ''}${ins.length ? ` _(${ins.join('; ')})_` : ''}\n`;
    }
    md += '\n';
  }
  const open = map.nodes.filter(n => n.kind === 'thread' && (n.status || 'open') === 'open' && !n.proposed);
  if (open.length) md += '## Open setups\n' + open.map(n => `- ${n.title}`).join('\n') + '\n\n';
  if (issues.length) md += '## Continuity issues\n' + issues.map(i => `- ${i.text}`).join('\n') + '\n';
  return md;
}

module.exports = { KINDS, LINKS, ENTITY, empty, normalize, newID, linkID, autoPlace, check, mentions, unmapped, packet, mergeAdditions, settle, markdown, time, height, W };
