// What can be done with a thing named in Ctrl+K (ADR 145): "Kael at chapter 300", "chapter 212". Pure; the palette runs it.

/** @typedef {{ name: string, names: string[], kind: string, sheet: string, place?: string, graph?: boolean, text: string }} Named what the codex says of a name by the chapter asked for */
/** @typedef {{ id: string, label: string, group: string, hint?: string, open?: string, ask?: { page: string, [k: string]: any } }} Thing `open`: a chapter's file; `ask`: what another page should show */

const CHAPTER = /(?:^|\s)(?:(?:at|in|by|as of|go to|open)\s+)?(?:chapter|chap|ch)\.?\s*(\d{1,5})(?=\s|$)|\s*@\s*(\d{1,5})(?=\s|$)|^\s*(\d{1,5})\s*$/i;

/** The chapter somebody names, and the words without it. @param {string} q @returns {{ chapter: number | null, rest: string }} */
export function chapterIn(q) {
  const m = q.match(CHAPTER);
  if (!m) return { chapter: null, rest: q.trim() };
  return { chapter: Number(m[1] || m[2] || m[3]), rest: `${q.slice(0, m.index)} ${q.slice((m.index || 0) + m[0].length)}`.replace(/\s+/g, ' ').trim() };
}

const low = (/** @type {string} */ s) => s.toLowerCase().replace(/[’‘]/g, "'");
/** 3: the name, or a whole word of it; 2: how it begins; 1: how a word in it begins; 0: not this one. @param {Named} n @param {string} want */
function fits(n, want) {
  let best = 0;
  for (const x of n.names.map(low)) {
    if (x === want || x.split(/\s+/).includes(want) || x.replace(/^the /, '') === want) return 3;
    if (x.startsWith(want)) best = 2; else if (x.includes(` ${want}`)) best = Math.max(best, 1);
  }
  return best;
}

/**
 * @param {string} q @param {{ names: Named[], chapters: { path: string, title: string }[] }} book
 * @returns {{ items: Thing[], first: boolean }} first: they belong above the other results, because this name or chapter was meant
 */
export function things(q, { names, chapters }) {
  const { chapter: asked, rest } = chapterIn(q);
  const n = asked === null || !chapters.length ? null : Math.max(1, Math.min(chapters.length, asked));
  const want = low(rest);
  const hits = want.length < 2 ? [] : names.map(x => ({ x, s: fits(x, want) })).filter(h => h.s).sort((a, b) => b.s - a.s || a.x.name.length - b.x.name.length).slice(0, 2);
  /** @type {Thing[]} */
  const items = [];
  for (const { x } of hits) {
    const at = n ? `${x.name} at chapter ${n}` : x.name, add = (/** @type {string} */ id, /** @type {string} */ label, /** @type {any} */ ask) => items.push({ id: `t:${id}:${x.name}`, group: x.sheet ? 'Cast' : 'Story', label, ...(items.some(i => i.id.endsWith(`:${x.name}`)) ? {} : { hint: x.text }), ask });
    if (x.sheet) {
      add('sheet', n ? `${at}: stats` : `${at}: open the sheet`, { page: 'cast', id: x.sheet, tab: n ? 'stats' : 'identity', chapter: n });
      add('talk', `${at}: talk to them`, { page: 'cast', id: x.sheet, tab: 'talk', chapter: n });
    }
    if (x.place) add('place', `${x.name}: open the place`, { page: 'world', id: x.place });
    if (x.graph === false) continue;   // a place the story does not use yet is not in the graph
    const ties = n && ['character', 'faction'].includes(x.kind);
    add('graph', ties ? `${at}: relationships` : `${x.name}: show in the story graph`, { page: 'graph', name: x.name, chapter: ties ? n : null });
  }
  const c = n && chapters[n - 1];
  if (c && (!rest || hits.length)) items.push({ id: `go:${n}`, group: 'Chapter', label: `Go to chapter ${n} · ${c.title}`, open: c.path });
  return { items, first: !!items.length && (n !== null || hits[0]?.s === 3) };
}
