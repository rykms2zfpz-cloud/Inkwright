// The story so far (F4, ADR 174): what the author chose, wrote or kept, as the tags every later suggestion follows, and the
// decision each tag comes from. What the wizard suggested by itself (`auto`) does not count, or it would only hear itself.
const storyCards = require('./storyCards.cjs');
const storyLibrary = require('./storyLibrary.cjs');
const { marks } = require('./cost.cjs');
const feel = require('./feel.cjs');

const arr = (/** @type {unknown} */ v) => /** @type {any[]} */ (Array.isArray(v) ? v : []);
const mine = (/** @type {any} */ x) => !!x && !x.auto;
/** What a person in the cast says about the story, beyond the genres the role is usual in. */
const CAST_SAYS = /** @type {Record<string, string>} */ ({ 'love-interest': 'romance', 'second-love': 'romance', rival: 'rivalry', 'rival-core': 'rivalry', twin: 'rivalry', mentor: 'mentorship', apprentice: 'mentorship', 'teacher-rival': 'mentorship',
  'younger-sibling': 'family', 'older-sibling': 'family', parent: 'family', 'found-child': 'family', 'best-friend': 'friendship', traitor: 'betrayal', convert: 'betrayal' });
/** Two cards that share a tag are a coincidence once the genre is known, three are not; without a genre two are enough. */
const ENOUGH = { withGenre: 3, without: 2 };

/** A genre the author chose is said more plainly than cards kept before: these no longer count next to it. */
const CLASH = /** @type {Record<string, string[]>} */ ({ grimdark: ['cozy', 'slice-of-life'], dark: ['cozy'], horror: ['cozy'], cozy: ['grimdark', 'dark', 'horror', 'permadeath'], 'slice-of-life': ['grimdark'] });

/** Tags that name a kind of card, not a kind of story. */
const KINDS = new Set(['arc', 'arcs', 'protagonist', 'antagonist', 'theme', 'trope', 'structure', 'beats', 'ladder', 'universe', 'length', 'relationship', 'cost', 'hard-wins']);   // the last two hang on one answer only (F5)

/** @type {Map<string, any> | null} */ let cards = null;
const cardOf = (/** @type {string} */ deck, /** @type {any} */ c) => {
  cards ||= new Map(storyCards.load().flatMap((/** @type {any} */ a) => a.decks).flatMap((/** @type {any} */ d) => d.cards.map((/** @type {any} */ x) => [`${d.id} ${x.id}`, x])));
  return c.id ? cards.get(`${deck} ${c.id}`) : undefined;
};
const wordsOf = (/** @type {string} */ t) => new Set(t.toLowerCase().split(/[^a-z-]+/));

/** Does the hero end as somebody others have to stop? From the end the author wrote, or from a kept card about it. @param {any} bp */
function villainEnd(bp) {
  const { ways, turns } = storyLibrary.load().character, c = bp?.changes?.hero;
  if (c?.when === 'none') return false;
  const of = (/** @type {any[]} */ list, /** @type {any} */ x) => list.find(w => w.title === x.title)?.traits;
  const end = arr(c?.end), v = { ...(end.length ? of(ways, end[0]) : {}), ...c?.taps?.end };
  if (end.length) return (v.warm || 0) + (v.kind || 0) <= -3;
  return arr(arr(bp?.cards).find(p => p?.deck === 'hero-arc')?.items).filter(mine).some(x => { const t = of(turns, x); return !!t && (t.warm || 0) + (t.kind || 0) <= -3; });
}

/**
 * @param {any} bp @param {{ byId: Map<string, any> }} lib
 * `firm`: what one choice says by itself (a genre, a pick, a person, the hero's end). Cards that only agree with each other
 * steer suggestions, but open no page and give no advice.
 * @returns {{ tags: string[], firm: string[], because: Record<string, { text: string, genre?: boolean }> }}
 */
function storyOf(bp, lib) {
  /** @type {Record<string, { text: string, genre?: boolean }>} */ const because = {};
  const say = (/** @type {string[]} */ tags, /** @type {string} */ text, genre = false) => { for (const t of tags) if (!KINDS.has(t)) because[t] ||= { text, ...(genre ? { genre } : {}) }; };
  const it = (/** @type {any} */ ref) => (ref?.id ? lib.byId.get(ref.id) : undefined);
  const chosen = (/** @type {any} */ ref, genre = false) => { const x = it(ref); if (x) say(x.tags, `because of ${x.name}`, genre); };
  const genres = arr(bp?.genres).filter(g => it(g?.fromTemplate));
  for (const g of genres) chosen(g.fromTemplate, true);
  if (villainEnd(bp)) say(['antihero'], 'because your hero turns into a villain');
  for (const p of arr(bp?.picks)) for (const i of arr(p?.items)) if (mine(i) && i.mode !== 'brainstorm') chosen(i.fromTemplate);
  for (const x of [bp?.ladder, bp?.universe, ...arr(bp?.people), ...arr(bp?.tropes).filter(t => t?.stance === 'want')]) if (mine(x)) chosen(x.fromTemplate);

  for (const f of feel.speaks(bp, storyCards.feelCards())) say(f.tags, f.text);

  // cards, own words and people of the cast speak together: one alone says little
  const known = new Set([...lib.byId.values()].filter(x => x.kind === 'genre').flatMap(x => x.tags)), roles = storyLibrary.load().cast.parts.roles;
  /** @type {Map<string, string[]>} */ const said = new Map();
  const count = (/** @type {string[]} */ tags, /** @type {string} */ title) => { for (const t of tags) if (!KINDS.has(t)) said.set(t, [...(said.get(t) || []), title]); };
  for (const p of arr(bp?.cards)) for (const c of arr(p?.items).filter(mine)) {
    if (p.deck === 'feel' && cardOf(p.deck, c)) continue;   // said above, plainly
    const card = cardOf(p.deck, c), own = card ? null : wordsOf(`${c.title} ${c.text || ''}`);
    count(card ? card.tags : [...known].filter(t => own?.has(t)), c.title);
  }
  for (const a of arr(bp?.arcs).filter(mine)) count(it(a.fromTemplate)?.tags || [], a.name);
  for (const m of arr(bp?.company).filter(mine)) {
    const role = roles?.find((/** @type {any} */ r) => r.title === m.role);
    if (!role) continue;
    if (CAST_SAYS[role.id]) say([/** @type {string} */ (CAST_SAYS[role.id])], `because of ${m.name}`);
    count(role.tags, m.name);
  }
  const on = marks(bp);
  if (on.cost) because.cost = { text: 'because power costs something here' };
  if (on.wins) because['hard-wins'] = { text: 'because winning costs something here' };
  const clash = new Set(genres.flatMap(g => it(g.fromTemplate).tags).flatMap((/** @type {string} */ t) => CLASH[t] || []));
  const firm = Object.keys(because);
  for (const [t, by] of said) if (!clash.has(t) && by.length >= (genres.length ? ENOUGH.withGenre : ENOUGH.without)) say([t], `because you kept “${by[0]}”`);
  return { tags: Object.keys(because), firm, because };
}

/** The story without what stands on one page. @param {any} bp @param {any} step */
function without(bp, step) {
  const next = { ...bp, cards: arr(bp?.cards).filter(p => !step.decks?.includes(p?.deck)), picks: arr(bp?.picks).filter(p => p?.step !== step.id) };
  if (step.id === 'step.genre') next.genres = [];
  if (step.id === 'step.ladder') next.ladder = null;
  if (step.decks?.includes('world-cost')) next.powerCost = undefined;
  if (step.id === 'step.universe') next.universe = null;
  if (step.id === 'step.arcs') next.arcs = [];
  if (step.id === 'step.people') { next.people = []; next.tropes = []; }
  if (step.id === 'step.cast') next.company = [];
  if (step.id === 'step.hero') next.changes = {};
  if (step.decks?.includes('feel')) next.mood = undefined;
  return next;
}

/**
 * What the suggestions of a page rest on, everything but the page itself. A page keeps this list when it is filled; when it
 * differs later, the story has changed since.
 * @param {any} bp @param {{ byId: Map<string, any> }} lib @param {any} step @returns {string[]}
 */
function basisOf(bp, lib, step) {
  const b = without(bp, step), out = [...arr(b.genres).map(g => g?.fromTemplate?.id).filter(Boolean), ...storyOf(b, lib).tags.map(t => `tag:${t}`)];
  if (['step.arcs', 'step.cast', 'step.ladder'].includes(step.id)) out.push(`words:${bp?.length?.words}`);
  const names = (/** @type {any} */ l) => arr(l).map(x => x.title).join(', ');
  if (step.id === 'step.arcs') {
    for (const [who, c] of Object.entries(b.changes || {})) out.push(`change:${who} ${names(c.start)} > ${names(c.end)} ${c.when || ''}`);
    for (const c of arr(arr(b.cards).find(p => p?.deck === 'hero-arc')?.items).filter(mine)) out.push(`change:hero ${c.title}`);
  }
  return out.sort();
}

module.exports = { storyOf, basisOf, CAST_SAYS };
