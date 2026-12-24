// Two orders (to-do S7, ADR 137): the order of telling is the chapters'; the order of happening is worked out from it
// and from the few events the author moved: "this happens before that". Only those moves are stored, in Inkwright's own
// file, so the roadmap file stays as Margin knows it.
const roadmap = require('./roadmap.cjs');

const FILE = 'inkwright/story-order.json';
const HOWS = ['before', 'after', 'with'];

/** @typedef {{ how: 'before' | 'after' | 'with', to: string | null }} Happens `to` null: before the book begins */
/** @typedef {{ id: string, rank: number, moved: boolean }} Placed the same rank: at the same time */
/** @typedef {{ placed: Placed[], unplaced: string[], notes: Record<string, string> }} Story */

/** @param {any} v @returns {v is Happens} */
const valid = v => !!v && HOWS.includes(v.how) && (typeof v.to === 'string' || (v.to === null && v.how === 'before'));

/** @param {any} novel @returns {Record<string, Happens>} */
function load(novel) {
  const events = novel.load(FILE, null)?.events;
  return Object.fromEntries(Object.entries(events && typeof events === 'object' ? events : {}).filter(([, v]) => valid(v)).map(([id, v]) => [id, { how: v.how, to: v.to }]));
}

/** In words, for the page and the writer. @param {Happens} h @param {(id: string) => string} title */
const words = (h, title) => (h.to === null ? 'before the book begins' : `${h.how === 'with' ? 'at the same time as' : h.how} “${title(h.to)}”`);

/**
 * Every event in the order in which it happens. An event nobody moved stands where it is told; a moved one hangs on its
 * event and goes with it. What can't be followed (a circle, an event that is gone) counts as told.
 * @param {any} map the roadmap @param {string[]} chapters @param {Record<string, Happens>} happens @returns {Story}
 */
function arrange(map, chapters, happens) {
  /** @type {Record<string, number>} */ const idx = Object.fromEntries(chapters.map((c, i) => [c, i]));
  /** @type {Map<string, any>} */ const events = new Map(map.nodes.filter((/** @type {any} */ n) => n.kind === 'event').map((/** @type {any} */ n) => [n.id, n]));
  /** @type {Map<string, number | null>} */ const told = new Map([...events].map(([id, n]) => [id, roadmap.time(n, idx)]));
  /** @type {Map<string, boolean>} */ const known = new Map();   // does the chain from here end at an event that has a place?
  const follows = (/** @type {string} */ start) => {
    /** @type {string[]} */ const way = [];
    const seen = new Set();
    let id = start, ok = false;
    for (;;) {
      const k = known.get(id);
      if (k !== undefined) { ok = k; break; }
      if (seen.has(id)) break;
      const h = happens[id];
      if (!valid(h)) { ok = told.get(id) != null; break; }
      seen.add(id); way.push(id);
      if (h.to === null) { ok = true; break; }
      if (!events.has(h.to)) break;
      id = h.to;
    }
    for (const w of way) known.set(w, ok);
    return ok;
  };
  const moved = (/** @type {string} */ id) => valid(happens[id]) && follows(id);
  // before one of two things at the same time is before both: hang on the first of them
  const head = (/** @type {string} */ id) => { let x = id; while (moved(x) && happens[x]?.how === 'with') x = String(happens[x]?.to); return x; };

  const inOrder = [...events.keys()].sort((a, b) => (told.get(a) ?? Infinity) - (told.get(b) ?? Infinity) || 0);
  /** @type {Map<string, Record<string, string[]>>} */ const hung = new Map();
  /** @type {string[]} */ const roots = [];
  /** @type {string[]} */ const first = [];
  /** @type {string[]} */ const unplaced = [];
  for (const id of inOrder) {
    const h = happens[id];
    if (h && moved(id)) {
      if (h.to === null) { first.push(id); continue; }
      const at = head(h.to), list = hung.get(at) || { before: [], with: [], after: [] };
      list[h.how]?.push(id); hung.set(at, list);
    } else if (told.get(id) != null) roots.push(id); else unplaced.push(id);
  }
  /** @type {Placed[]} */ const placed = [];
  let rank = 0;
  // a list of what is still to do instead of recursion: a long chain must not end in a full stack
  /** @type {({ id: string } | { group: string })[]} */ const todo = [...first, ...roots].reverse().map(id => ({ id }));
  for (let t = todo.pop(); t; t = todo.pop()) {
    if ('group' in t) {
      for (const id of [t.group, ...(hung.get(t.group)?.with || [])]) placed.push({ id, rank, moved: moved(id) });
      rank++;
    } else {
      const own = hung.get(t.id);
      for (const id of [...(own?.after || [])].reverse()) todo.push({ id });
      todo.push({ group: t.id });
      for (const id of [...(own?.before || [])].reverse()) todo.push({ id });
    }
  }
  const title = (/** @type {string} */ id) => events.get(id)?.title || id;
  return { placed, unplaced, notes: Object.fromEntries(placed.filter(p => p.moved).map(p => [p.id, words(/** @type {Happens} */ (happens[p.id]), title)])) };
}

/** The story order of a novel. @param {any} novel @param {any} map @returns {Story} */
const of = (novel, map) => arrange(map, novel.chapterPaths(), load(novel));

/**
 * Says when an event happens; an empty `how` puts it back to where it is told.
 * @param {any} novel @param {string} id @param {string} how @param {string | null} to
 */
function set(novel, id, how, to) {
  const map = roadmap.normalize(novel.load('roadmap.json', null)), events = new Map(map.nodes.filter(n => n.kind === 'event').map(n => [n.id, n]));
  if (!events.has(id)) throw new Error('Only an event has a place in the story order.');
  const all = load(novel);
  delete all[id];
  if (how) {
    if (!HOWS.includes(how)) throw new Error('Choose before, after or at the same time.');
    if (to === null && how !== 'before') throw new Error('Pick the event it goes with.');
    if (to === id) throw new Error('An event can’t stand before or after itself.');
    if (to !== null && !events.has(to)) throw new Error('That event is no longer on the roadmap.');
    for (let x = to; x !== null && x !== undefined; x = all[x]?.to ?? null) if (x === id) throw new Error(`That would go round in a circle: “${events.get(String(to))?.title}” is itself placed by “${events.get(id)?.title}”.`);
    all[id] = { how: /** @type {Happens['how']} */ (how), to };
  }
  const kept = Object.fromEntries(Object.entries(all).filter(([k, v]) => events.has(k) && (v.to === null || events.has(v.to))));
  novel.store(FILE, { schemaVersion: 1, events: kept });
}

module.exports = { FILE, load, arrange, of, set, words };
