// The chooser of the story setup (ADR 122): picks ideas from the libraries that fit what the author chose, without any AI.
// Every idea carries tags; an idea is likelier the more tags it shares with the story, and likelier still when it shares
// them with ideas already kept, so a page grows into one piece. Pure functions: a new Blueprint comes back, never the old
// one changed. What the wizard suggested carries `auto`, until the author keeps, changes or replaces it.
import { pick, shortList, tierFor } from './storySetup.js';
import { fits, keptOf } from './storyCards.js';
import { together } from './feel.js';
import { endSaid, placeTurn, setChange, tellTurns, turnArc, turnOf } from './change.js';

/** @typedef {{ id?: string, title: string, text?: string, tags?: string[], lean?: string[], auto?: boolean, phase?: number }} Idea */
/** @typedef {() => number} Rnd */

/** Moods that rarely live in one story: an idea with only the wrong one is left out unless the story has it too. */
const AGAINST = /** @type {Record<string, string[]>} */ ({
  cozy: ['grimdark', 'dark', 'horror', 'permadeath'], grimdark: ['cozy', 'slice-of-life'], dark: ['cozy'], horror: ['cozy'], 'slice-of-life': ['grimdark'],
});

/**
 * How well an idea fits. `lean` is a mood, not a kind of story: an idea with only that fits anywhere, more in such a story and not in the opposite one.
 * @param {Idea} c @param {string[]} tags the story's @param {Map<string, number>} [echo] tags of what is kept already
 */
export function weight(c, tags, echo) {
  const own = c.tags || [], lean = c.lean || [];
  if (!own.length && lean.length) return lean.some(t => tags.includes(t)) ? 3 : lean.some(t => tags.some(s => AGAINST[s]?.includes(t))) ? 0.05 : 1;
  if (!own.length) return 1;
  const hits = own.filter(t => tags.includes(t)).length;
  if (!hits && !tags.length) return 1;
  const wrong = own.some(t => tags.some(s => AGAINST[s]?.includes(t)) && !tags.includes(t));
  const base = hits ? 1 + 2 * hits : 0.08;
  const more = echo ? Math.min(3, own.reduce((n, t) => n + (echo.get(t) || 0), 0) * 0.5) : 0;
  return (base + (hits ? more : 0)) * (wrong ? 0.05 : 1);
}


/** @param {Idea[]} list */
const count = list => { const m = new Map(); for (const c of list) for (const t of c.tags || []) m.set(t, (m.get(t) || 0) + 1); return m; };

/**
 * Picks `n` ideas by chance, close to the story and to each other. Titles in `not` never come back.
 * @template {Idea} T @param {T[]} pool @param {{ tags: string[], n: number, rnd: Rnd, not?: string[], near?: Idea[] }} o @returns {T[]}
 */
export function choose(pool, { tags, n, rnd, not = [], near = [] }) {
  const out = /** @type {T[]} */ ([]), left = pool.filter(c => !not.includes(c.title) && fits(c, tags));
  while (out.length < n && left.length) {
    const echo = count([...near, ...out]);
    const ws = left.map(c => weight(c, tags, echo));
    let r = rnd() * ws.reduce((a, b) => a + b, 0), i = 0;
    while (i < left.length - 1 && (r -= ws[i]) >= 0) i++;
    out.push(left.splice(i, 1)[0]);
  }
  return out;
}

/** The pool with the best fitting ideas first, for the list the author picks from. @template {Idea} T @param {T[]} pool @param {string[]} tags @returns {T[]} */
export const ranked = (pool, tags) => pool.map((c, i) => ({ c, i, w: weight(c, tags) })).sort((a, b) => b.w - a.w || a.i - b.i).map(x => x.c);

/** An idea as the Blueprint keeps it. @param {Idea} c @param {boolean} [auto] */
export const idea = (c, auto = false) => ({ ...(c.id ? { id: c.id } : {}), title: c.title, text: c.text || '', ...(auto ? { auto: true } : {}) });
/** @param {Idea[]} cs */
const autos = cs => cs.map(c => idea(c, true));

// ---------- questions with cards ----------
/** How many ideas a question gets at first: enough to be rich, never the most a story could have. @param {number} max */
export const usual = max => (max >= 5 ? 4 : max >= 4 ? 3 : max >= 2 ? 2 : 1);

/** @param {any} bp @param {string} deck @param {any[]} items */
export function setIdeas(bp, deck, items) {
  const rest = (bp.cards || []).filter((/** @type {any} */ p) => p.deck !== deck);
  return { ...bp, cards: items.length ? [...rest, { deck, items }] : rest };
}

/** Is this question worth asking? Not when it is answered elsewhere: how the hero ends, that power costs nothing,
 * or the tone, which the feel says since F6 (`tone` shows only where an older novel has cards there). @param {any} bp @param {string} deck */
const wanted = (bp, deck) => deck !== 'tone' && !(deck === 'hero-arc' && endSaid(bp)) && !(deck === 'world-cost' && !['sometimes', 'always'].includes(bp.powerCost));

/** … or is something kept there already? @param {any} bp @param {string} deck */
export const asks = (bp, deck) => wanted(bp, deck) || keptOf(bp, deck).length > 0;
/** The questions of the cards that are worth asking now. @param {any} bp @param {any[]} acts */
export const asked = (bp, acts) => acts.map(a => ({ ...a, decks: a.decks.filter((/** @type {any} */ d) => asks(bp, d.id)) }));

/**
 * The author's answer to "Does power cost something here?" (F5, ADR 174). What the wizard suggested for another answer goes or
 * comes; what the author wrote stays. @param {any} bp @param {string} answer '' = open @param {any} lib @param {{ tags: string[], rnd: Rnd }} o
 */
export function setPrice(bp, answer, lib, { tags, rnd }) {
  const { powerCost: _p, ...rest } = bp, next = answer ? { ...rest, powerCost: answer } : rest, L = lib.parts.ladder, ours = new Set(L.costs.map((/** @type {Idea} */ c) => c.title));
  const cards = (bp.cards || []).map((/** @type {any} */ p) => (p.deck === 'world-cost' && !wanted(next, p.deck) ? { ...p, items: p.items.filter((/** @type {any} */ c) => !c.auto) } : p)).filter((/** @type {any} */ p) => p.items.length);
  const tiers = bp.ladder?.tiers.map((/** @type {any} */ t) => (ours.has(t.cost) ? { ...t, cost: '' } : t));
  const top = bp.ladder?.top || ceilingFor(tags, bp.length.words), style = bp.ladder?.style || styleFor(tags);
  return { ...next, cards, ...(tiers ? { ladder: { ...bp.ladder, tiers: tiers.some((/** @type {any} */ t) => t.feat) ? fillTiers(tiers, L, { style, top, tags, price: answer }, rnd) : tiers } } : {}) };
}

/**
 * Suggestions for questions: empty ones are filled; with `again`, what the wizard suggested before is replaced as well.
 * What the author kept, wrote or changed always stays.
 * @param {any} bp @param {any[]} decks @param {string[]} tags @param {Rnd} rnd @param {boolean} [again]
 */
export function suggestDecks(bp, decks, tags, rnd, again = false) {
  let next = bp;
  for (const d of decks) {
    const now = keptOf(next, d.id), mine = now.filter((/** @type {any} */ c) => !c.auto);
    if (now.length && !again) continue;
    const n = usual(d.max) - mine.length;
    if (n <= 0) { if (mine.length !== now.length) next = setIdeas(next, d.id, mine); continue; }
    const not = now.map((/** @type {any} */ c) => c.title);
    // two feels have to go together: nothing is slow and breathless at once
    const feels = (/** @type {any[]} */ got) => { while (got.length < n) { const c = choose(d.cards.filter((/** @type {any} */ x) => got.every(y => y !== x && together(x, y)) && mine.every((/** @type {any} */ y) => together(x, d.cards.find((/** @type {any} */ z) => z.id === y.id) || {}))), { tags, n: 1, rnd, not })[0]; if (!c) break; got.push(c); } return got; };
    next = setIdeas(next, d.id, [...mine, ...autos(d.id === 'feel' ? feels([]) : choose(d.cards, { tags, n, rnd, not }))]);
  }
  return next;
}

// ---------- the power ladder ----------
/** How far a ladder goes; the number is the level of its last step in the library (1 to 12). */
export const CEILINGS = /** @type {[number, string][]} */ ([[3, 'A dangerous person'], [5, 'An army of one'], [7, 'Feared by nations'], [9, 'Shakes the world'], [12, 'Beyond the gods']]);
/** What the steps are about. */
export const STYLES = /** @type {[string, string][]} */ ([['mixed', 'A bit of everything'], ['body', 'Body and blade'], ['magic', 'Magic'], ['mind', 'Mind and will'], ['craft', 'Making things'], ['beast', 'Beasts and monsters'], ['tech', 'Technology']]);
const STYLE_OF = /** @type {[string, string][]} */ ([['nonhuman-lead', 'beast'], ['evolution', 'beast'], ['cyberpunk', 'tech'], ['sf', 'tech'], ['crafting', 'craft'], ['military', 'body'], ['occult', 'mind'], ['fantasy', 'magic'], ['academy', 'magic']]);
export const styleFor = (/** @type {string[]} */ tags) => STYLE_OF.find(([t]) => tags.includes(t))?.[1] || 'mixed';
/** @param {string[]} tags @param {number} words */
export const ceilingFor = (tags, words) => (tags.includes('cozy') ? 5 : words >= 3000000 || tags.includes('cultivation') ? 12 : words >= 800000 ? 9 : 7);
/** The level of step `i` of `n`. */
export const levelAt = (/** @type {number} */ i, /** @type {number} */ n, /** @type {number} */ top) => (n < 2 ? top : Math.round(1 + (i * (top - 1)) / (n - 1)));

/** `n` names spread over the whole list, first and last included. @param {string[]} names @param {number} n */
export const spread = (names, n) => Array.from({ length: Math.min(n, names.length) }, (_, i) => names[Math.round((i * (names.length - 1)) / Math.max(1, Math.min(n, names.length) - 1))]);

/** One fitting line about what a step can do. @param {any} lib @param {number} level @param {string} style @param {Rnd} rnd @param {string} [not] */
export function feat(lib, level, style, rnd, not = '') {
  const near = lib.feats.filter((/** @type {any} */ f) => f.level === level && f.text !== not), fit = near.filter((/** @type {any} */ f) => style === 'mixed' || f.style === style);
  const from = fit.length ? fit : near;
  return from[Math.floor(rnd() * from.length)]?.text || '';
}

/** Fills what a ladder's steps leave open: what they can do, what others notice, what it takes, how many get there. What it takes is only there when the author says so:
 * effort and time, something for the big steps, or something for every step (F5, ADR 174). @param {any[]} tiers @param {any} lib @param {{ style: string, top: number, tags: string[], price?: string }} o @param {Rnd} rnd @param {boolean} [all] also what is there already */
export function fillTiers(tiers, lib, { style, top, tags, price = '' }, rnd, all = false) {
  const signs = choose(lib.signs, { tags, n: tiers.length, rnd }), costs = price && price !== 'no' ? choose(price === 'effort' ? lib.costs.filter((/** @type {Idea} */ c) => c.lean?.includes('effort')) : lib.costs, { tags, n: tiers.length, rnd }) : [];
  const from = price === 'sometimes' ? Math.ceil((tiers.length * 2) / 3) : 1;
  return tiers.map((t, i) => {
    const level = levelAt(i, tiers.length, top), has = (/** @type {string} */ k) => !all && t[k];
    return { ...t, feat: has('feat') || feat(lib, level, style, rnd), sign: has('sign') || signs[i]?.title || '', cost: has('cost') || (i >= from ? costs[i]?.title || '' : ''), share: has('share') || lib.shares[level - 1]?.title || '' };
  });
}

/** A whole ladder from a set of names. @param {any} lib @param {{ naming: string, count: number, style: string, top: number, tags: string[], price?: string }} o @param {Rnd} rnd */
export function buildLadder(lib, o, rnd) {
  const set = lib.namings.find((/** @type {any} */ n) => n.id === o.naming) || lib.namings[0];
  return fillTiers(spread(set.tiers, o.count).map((/** @type {string} */ name) => ({ name, sub: [] })), lib, o, rnd, true);
}

/** Names that fit the story, best first. @param {any} lib @param {string[]} tags */
export const namingsFor = (lib, tags) => ranked(lib.namings, tags);

// ---------- arcs ----------
/** The parts of an arc: the key in the Blueprint, the question, and how many ideas it gets at first. */
export const ARC_PARTS = /** @type {{ key: string, label: string, n: number, one?: boolean, hint?: string }[]} */ ([
  { key: 'places', label: 'Where it happens', n: 1 },
  { key: 'questions', label: 'The question of the arc', n: 1, one: true },
  { key: 'events', label: 'What happens, in order', n: 6 },
  { key: 'foes', label: 'Who or what presses', n: 1 },
  { key: 'climaxes', label: 'How it comes to a head', n: 1, one: true },
  { key: 'gains', label: 'What the hero gains', n: 1 },
  { key: 'bonds', label: 'What shifts between people', n: 1 },
  { key: 'hooks', label: 'What leads into the next arc', n: 1, one: true },
]);

/** The ideas for one part of an arc: those of its own kind first, then the ones that fit anywhere. @param {any[]} families @param {string} arcId @param {string} key @returns {Idea[]} */
export function arcPool(families, arcId, key) {
  const mine = families.filter(f => f.arcs.includes(arcId));
  return [...mine, ...families.filter(f => f.id === 'all')].flatMap(f => f.parts[key] || []);
}

/** Events in story order: opening, building, middle, turn, after. @param {any[]} families @param {string} arcId @param {string[]} tags @param {Rnd} rnd @param {string[]} [not] @param {number} [n] */
export function suggestEvents(families, arcId, tags, rnd, not = [], n = 6) {
  const pool = arcPool(families, arcId, 'events'), plan = n >= 6 ? [1, 2, 2, 3, 3, 4] : [1, 2, 3, 4].slice(0, n);
  /** @type {Idea[]} */ const out = [];
  for (const phase of plan) out.push(...choose(pool.filter(c => c.phase === phase), { tags, n: 1, rnd, not: [...not, ...out.map(c => c.title)], near: out }));
  return out;
}

/** @param {any} arc @param {any[]} families @param {string[]} tags @param {Rnd} rnd @param {boolean} [again] @param {string[]} [not] titles other arcs use */
export function detailArc(arc, families, tags, rnd, again = false, not = []) {
  const parts = { ...(arc.parts || {}) }, id = arc.fromTemplate?.id || '';
  for (const p of ARC_PARTS) {
    const now = parts[p.key] || [], mine = now.filter((/** @type {any} */ c) => !c.auto || c.id?.startsWith('beats.'));   // a step of the love story stays: it belongs to this place in the story
    if (now.length && !again) continue;
    const seen = [...not, ...now.map((/** @type {any} */ c) => c.title)], n = p.n - mine.length;
    if (n <= 0) { parts[p.key] = mine; continue; }
    const add = p.key === 'events' ? suggestEvents(families, id, tags, rnd, seen, n) : choose(arcPool(families, id, p.key), { tags, n, rnd, not: seen });
    parts[p.key] = [...mine, ...autos(add)];
  }
  return { ...arc, parts };
}

/** The step of a love story that belongs to a place in the story, from meeting (1) to staying (5). A tragic one ends before that. @param {number} at @param {boolean} sad */
const lovePhase = (at, sad) => (at < 0.15 ? 1 : at < 0.4 ? 2 : at < 0.65 ? 3 : at < 0.86 || sad ? 4 : 5);
/** The love steps an arc can show, or none when this is no love story. @param {any} bp @param {any} arc @param {any[]} beats @param {string[]} tags */
export function beatsFor(bp, arc, beats, tags) {
  const i = bp.arcs.findIndex((/** @type {any} */ a) => a.uid === arc.uid), n = bp.arcs.length, sum = (/** @type {any[]} */ l) => l.reduce((s, a) => s + a.words, 0);
  if (!tags.includes('romance') || i < 0) return [];
  const at = n > 1 && i === n - 1 ? 1 : n > 1 && !i ? 0 : (sum(bp.arcs.slice(0, i)) + arc.words / 2) / (sum(bp.arcs) || 1);
  return beats.filter(b => b.phase === lovePhase(at, bp.endingTone === 'tragic'));
}

/** In a love story something happens between the two in every arc (F4, ADR 174). What the author said about people in an arc stays. @param {any} bp @param {any[]} beats @param {string[]} tags @param {Rnd} rnd */
export function tellLove(bp, beats, tags, rnd) {
  const seen = arcTitles(bp);
  return { ...bp, arcs: bp.arcs.map((/** @type {any} */ a) => {
    const mine = (a.parts?.bonds || []).filter((/** @type {any} */ c) => !c.auto), pool = mine.length ? [] : beatsFor(bp, a, beats, tags);
    const fresh = pool.filter(b => !seen.includes(b.title)), [b] = choose(fresh.length ? fresh : pool, { tags, n: 1, rnd });
    if (!b) return a;
    seen.push(b.title);
    return { ...a, parts: { ...a.parts, bonds: [{ ...idea(b, true), phase: b.phase }] } };
  }) };
}

/** @param {any} bp @param {string} [but] an arc to leave out */
export const arcTitles = (bp, but = '') => bp.arcs.filter((/** @type {any} */ a) => a.uid !== but).flatMap((/** @type {any} */ a) => Object.values(a.parts || {}).flat().map((/** @type {any} */ c) => c.title));

/** How many arcs the length usually has, within what fits on a page. @param {any} bp @param {Map<string, any>} byId */
export function arcCount(bp, byId) {
  const r = (byId.get(bp.length.tier) || tierFor(bp.length.words, byId))?.arcs;
  const lo = r?.min ?? 3, hi = Math.min(r?.max ?? lo + 3, 12);
  return Math.max(1, Math.min(12, Math.round((lo + Math.max(lo, hi)) / 2)));
}

/**
 * A whole story in arcs: one for each place in the story, chosen by genre and by where such an arc usually sits, sized so
 * that they add up to the target length, each with its details. An arc that changes a person (`shift`) is only there when the
 * author said how the hero changes, or the hero's kind says it (F3, ADR 174); then it sits where the turn belongs, with the reason.
 * A love story has at least one arc that is about the two people (F4).
 * @param {any} bp @param {{ items: any[], scores: any[], byId: Map<string, any>, families: any[], tags: string[], rnd: Rnd, character?: { ways: any[], turns?: any[], beats?: any[] } }} o
 */
export function suggestArcs(bp, { items, scores, byId, families, tags, rnd, character = { ways: [] } }) {
  // what the author kept or changed stays, where it stands in the story
  const all = bp.arcs.reduce((/** @type {number} */ s, /** @type {any} */ a) => s + a.words, 0);
  let before = 0;
  const kept = bp.arcs.map((/** @type {any} */ a) => { before += a.words; return { a, at: (before - a.words / 2) / all }; }).filter((/** @type {any} */ k) => !k.a.auto);
  const turns = kept.some((/** @type {any} */ k) => byId.get(k.a.fromTemplate?.id)?.shift), turn = turnOf(bp, 'hero', byId, character);
  const own = turn && !turns && turn.when !== 'gradual' ? turnArc(items, turn, rnd) : null, count = arcCount(bp, byId);
  const n = own ? Math.max(2, count - 1) : turn ? Math.max(3, count) : count, score = new Map((scores || []).map(s => [s.id, s]));
  const pool = items.filter(it => !it.shift && fits(it, tags) && !score.get(it.id)?.conflicts?.length && !kept.some((/** @type {any} */ k) => k.a.fromTemplate?.id === it.id && !it.repeatable));
  /** @type {any[]} */ const chosenArcs = [];
  const slots = Array.from({ length: n }, (_, i) => (n < 2 ? 0.5 : i / (n - 1)));
  for (const k of kept) if (slots.length) slots.splice(slots.reduce((b, s, i) => (Math.abs(s - k.at) < Math.abs((slots[b] ?? 9) - k.at) ? i : b), 0), 1);
  const gentle = ['cozy', 'slice-of-life', 'comedy'].some(t => tags.includes(t));
  // the arcs about the two people come first, so that nothing takes their place
  const about = (/** @type {any} */ it) => it?.tags.includes('relationship') && it.tags.includes('romance');
  let love = tags.includes('romance') ? Math.max(1, Math.round((n + (own ? 1 : 0)) / 5)) - kept.filter((/** @type {any} */ k) => about(byId.get(k.a.fromTemplate?.id))).length : 0;
  while (love-- > 0 && slots.length) {
    const [it] = choose(pool.filter(x => about(x) && !chosenArcs.includes(x)).map(x => ({ title: x.name, x })), { tags, n: 1, rnd });
    if (!it) break;
    chosenArcs.push(it.x);
    slots.splice(slots.reduce((b, s, i) => (Math.abs(s - it.x.placement.typical) < Math.abs(slots[b] - it.x.placement.typical) ? i : b), 0), 1);
  }
  for (const at of slots) {
    const free = pool.filter(it => !chosenArcs.includes(it));
    const ws = free.map(it => {
      const s = score.get(it.id)?.score ?? 0, off = Math.abs((it.placement?.typical ?? 0.5) - at);
      const inside = at >= (it.placement?.from ?? 0) - 0.03 && at <= (it.placement?.to ?? 1) + 0.03;
      // an arc made for another kind of story is no filler: a fleet battle does not end a fairy tale; some arcs work anywhere,
      // the serious ones only where nobody came for a quiet or a funny book
      return (s > 0 ? (1 + s * 2) * (score.get(it.id)?.recommended ? 3 : 1) : it.anywhere === 'any' || (it.anywhere && !gentle) ? 0.4 : tags.length ? 0.0005 : 0.4) * Math.exp(-off * 7) * (inside ? 1 : 0.15);
    });
    let r = rnd() * ws.reduce((a, b) => a + b, 0), k = 0;
    while (k < free.length - 1 && (r -= ws[k]) >= 0) k++;
    if (free[k]) chosenArcs.push(free[k]);
  }
  const typical = (/** @type {any} */ a) => byId.get(a.fromTemplate?.id)?.placement?.typical ?? 0.5;
  let next = { ...bp, arcs: kept.map((/** @type {any} */ k) => k.a) };
  for (const it of chosenArcs) next = pick(next, 'step.arcs', it);
  const at = new Map(kept.map((/** @type {any} */ k) => [k.a.uid, k.at]));
  next = { ...next, arcs: next.arcs.map((/** @type {any} */ a) => (at.has(a.uid) ? a : { ...a, auto: true })).sort((/** @type {any} */ a, /** @type {any} */ b) => (at.get(a.uid) ?? typical(a)) - (at.get(b.uid) ?? typical(b))) };
  if (own && turn) { const with1 = pick(next, 'step.arcs', own); next = { ...next, arcs: placeTurn(next.arcs, { ...with1.arcs.at(-1), why: turn.why, auto: true }, turn) }; }
  next = tellLove(tellTurns(fitWords(next, true), byId, character), character.beats || [], tags, rnd);
  for (const a of next.arcs) next = { ...next, arcs: next.arcs.map((/** @type {any} */ x) => (x.uid === a.uid ? detailArc(x, families, tags, rnd, !x.auto, arcTitles(next, x.uid)) : x)) };
  return next;
}

/** Sizes the arcs so that they add up to the target, in steps a person would write; with `only` those the author kept keep their length. @param {any} bp @param {boolean} [only] */
export function fitWords(bp, only = false) {
  const fixed = only ? bp.arcs.filter((/** @type {any} */ a) => !a.auto).reduce((/** @type {number} */ s, /** @type {any} */ a) => s + a.words, 0) : 0;
  const total = bp.arcs.filter((/** @type {any} */ a) => !only || a.auto).reduce((/** @type {number} */ s, /** @type {any} */ a) => s + a.words, 0);
  if (!total || !bp.length.words) return bp;
  const f = Math.max(bp.length.words * 0.2, bp.length.words - fixed) / total, step = bp.length.words >= 500000 ? 10000 : 1000;
  return { ...bp, arcs: bp.arcs.map((/** @type {any} */ a) => (only && !a.auto ? a : { ...a, words: Math.max(1000, Math.round((a.words * f) / step) * step) })) };
}

// ---------- the cast ----------
/** What the wizard asks about a person; `from` is the part of the library. */
export const PERSON_PARTS = /** @type {{ key: string, from: string, label: string }[]} */ ([
  { key: 'age', from: 'ages', label: 'Age' }, { key: 'look', from: 'looks', label: 'What people notice' }, { key: 'way', from: 'ways', label: 'Habit' },
  { key: 'want', from: 'wants', label: 'Wants' }, { key: 'secret', from: 'secrets', label: 'Secret' }, { key: 'skill', from: 'skills', label: 'Good at' },
  { key: 'voice', from: 'voices', label: 'Voice' }, { key: 'tie', from: 'ties', label: 'Tie to the hero' }, { key: 'path', from: 'paths', label: 'Where it leads' },
]);

/** A name nobody in the story has, best with a first letter nobody has either. @param {any} cast the library @param {string[]} taken @param {string[]} tags @param {Rnd} rnd @param {string} [set] a set of names */
export function newName(cast, taken, tags, rnd, set = '') {
  const from = cast.names.find((/** @type {any} */ n) => n.id === set) || ranked(cast.names.map((/** @type {any} */ n) => ({ ...n, title: n.label })), tags)[0];
  const initials = new Set(taken.map(t => t.trim()[0]?.toUpperCase())), used = new Set(taken.flatMap(t => t.split(/\s+/)));
  const free = from.first.filter((/** @type {string} */ f) => !used.has(f)), fresh = free.filter((/** @type {string} */ f) => !initials.has(f[0]));
  const pickOf = (/** @type {string[]} */ l) => l[Math.floor(rnd() * l.length)];
  const first = pickOf(fresh.length ? fresh : free.length ? free : from.first), last = pickOf(from.last.filter((/** @type {string} */ l) => !used.has(l) && l[0] !== first[0]));
  return ['jade', 'sakura'].includes(from.id) ? `${last} ${first}` : `${first} ${last}`;
}

/** Everyone who has a name already. @param {any} bp */
export const takenNames = bp => [...(bp.company || []).map((/** @type {any} */ m) => m.name), ...['hero-name', 'foe-name'].flatMap(d => keptOf(bp, d).map((/** @type {any} */ c) => c.title))];

/** One person for a role. @param {any} bp @param {any} cast the library @param {any} role @param {{ tags: string[], rnd: Rnd, set?: string, auto?: boolean }} o */
export function newPerson(bp, cast, role, { tags, rnd, set = '', auto = false }) {
  const others = bp.company || [], seen = others.flatMap((/** @type {any} */ m) => Object.values(m.parts || {}).flat().map((/** @type {any} */ c) => c.title));
  const near = role.tags?.filter((/** @type {string} */ t) => tags.includes(t)).length ? [role] : [];
  /** @type {Record<string, any[]>} */ const parts = {};
  for (const p of PERSON_PARTS) parts[p.key] = autos(choose(cast.parts[p.from], { tags, n: 1, rnd, not: p.key === 'age' ? [] : seen, near }));
  // ages: only roles that may be young are; somebody to love is a grown-up unless the story's own leads are teenagers
  const teens = bp.cast?.ages === 'teen' || (bp.cast?.ages === 'mixed' && role.tags?.includes('academy')), love = role.tags?.includes('romance');
  const ages = cast.parts.ages.filter((/** @type {any} */ a) => (love && teens ? a.id === 'teen' : love ? ['young', 'adult', 'middle', 'ageless'].includes(a.id) : a.id !== 'child' && (a.id !== 'teen' || (teens && role.side === 'ally' && role.tags?.includes('academy')))));
  // most people around a hero are grown up and not yet old; whoever teaches has lived a little
  const often = (/** @type {any} */ a) => ({ teen: teens ? 5 : 1, young: 5, adult: 5, middle: role.tags?.includes('mentor') || ['mentor', 'boss', 'judge'].includes(role.id) ? 9 : 3, old: 1, ageless: 1 }[/** @type {'teen'} */ (a.id)] || 1);
  parts.age = autos(choose(ages.flatMap((/** @type {any} */ a) => Array(often(a)).fill(a)), { tags, n: 1, rnd }));
  if (role.id === 'found-child' || role.id === 'younger-sibling') parts.age = autos(cast.parts.ages.filter((/** @type {any} */ a) => a.id === (role.id === 'found-child' ? 'child' : 'teen')));
  if (['grandmother', 'elder', 'spirit'].includes(role.id)) parts.age = autos(cast.parts.ages.filter((/** @type {any} */ a) => a.id === 'old'));
  let n = 1;
  while (others.some((/** @type {any} */ m) => m.uid === `${role.id}-${n}`)) n++;
  return { uid: `${role.id}-${n}`, role: role.title, name: newName(cast, takenNames(bp), tags, rnd, set), side: role.side, important: !!role.important, ...(auto ? { auto: true } : {}), parts: { role: [idea({ title: role.title, text: role.text })], ...parts } };
}

/** How many people a story of this length can carry at first. @param {number} words */
export const castSize = words => (words < 150000 ? 5 : words < 500000 ? 7 : words < 2000000 ? 9 : 11);

/** Roles that fit: always a friend, somebody who teaches or challenges, and somebody from the other side; the rest by genre. @param {any} cast @param {{ tags: string[], n: number, rnd: Rnd, not?: string[] }} o @returns {any[]} */
export function chooseRoles(cast, { tags, n, rnd, not = [] }) {
  const roles = cast.parts.roles;
  /** @type {any[]} */ const out = [];
  const add = (/** @type {any[]} */ from) => out.push(...choose(from, { tags, n: 1, rnd, not: [...not, ...out.map(r => r.title)], near: out }));
  for (const want of [(/** @type {any} */ r) => r.side === 'ally' && r.important, (/** @type {any} */ r) => ['mentor', 'rival', 'teacher-rival', 'senior', 'partner'].includes(r.id), (/** @type {any} */ r) => r.side === 'foe', (/** @type {any} */ r) => r.side === 'other']) if (out.length < n) add(roles.filter(want));
  while (out.length < n && out.length < roles.length) add(roles);
  return out;
}

/** People around the hero. Those the author touched stay; with `again` the untouched ones are replaced. @param {any} bp @param {any} cast @param {{ tags: string[], rnd: Rnd, set?: string }} o @param {boolean} [again] */
export function suggestCast(bp, cast, { tags, rnd, set = '' }, again = false) {
  const now = bp.company || [], mine = again ? now.filter((/** @type {any} */ m) => !m.auto) : now;
  if (now.length && !again) return bp;
  let next = { ...bp, company: mine };
  for (const role of chooseRoles(cast, { tags, n: Math.max(0, castSize(bp.length.words) - mine.length), rnd, not: now.map((/** @type {any} */ m) => m.role) })) next = { ...next, company: [...next.company, newPerson(next, cast, role, { tags, rnd, set, auto: true })] };
  return next;
}

// ---------- a whole page, a whole story ----------
/**
 * Fills one step with suggestions. `again` replaces what was suggested before; without it only empty places are filled.
 * @param {any} bp @param {any} step @param {{ lib: any, byId: Map<string, any>, scores: Record<string, any[]>, tags: string[], rnd: Rnd, basis?: Record<string, string[]> }} o @param {boolean} [again]
 */
export function suggestStep(bp, step, { lib, byId, scores, tags, rnd, basis }, again = false) {
  const decks = lib.acts.flatMap((/** @type {any} */ a) => a.decks).filter((/** @type {any} */ d) => step.decks?.includes(d.id) && wanted(bp, d.id));
  let next = { ...suggestDecks(bp, decks, tags, rnd, again), suggested: [...new Set([...(bp.suggested || []), step.id])] };
  if (basis?.[step.id]) next = { ...next, basis: { ...next.basis, [step.id]: basis[step.id] } };
  if (step.id === 'step.ladder' && next.ladder) next = { ...next, ladder: { ...next.ladder, tiers: fillTiers(next.ladder.tiers, lib.parts.ladder, { style: next.ladder.style || styleFor(tags), top: next.ladder.top || ceilingFor(tags, next.length.words), tags, price: next.powerCost }, rnd) } };
  if (step.id === 'step.arcs' && (again || !next.arcs.length)) next = suggestArcs(next, { items: lib.items.filter((/** @type {any} */ it) => it.kind === 'arc'), scores: scores.arc, byId, families: lib.parts.families, tags, rnd, character: lib.parts.character });
  if (step.id === 'step.cast') next = suggestCast(next, lib.parts.cast, { tags, rnd, set: next.names || '' }, again);
  const were = next.people.filter((/** @type {any} */ p) => p.auto).map((/** @type {any} */ p) => byId.get(p.fromTemplate?.id)?.name);
  if (step.id === 'step.people' && again) next = { ...next, people: next.people.filter((/** @type {any} */ p) => !p.auto) };
  if (step.id === 'step.people') for (const [kind, n] of /** @type {[string, number][]} */ ([['protagonist', 1], ['antagonist', 1], ['theme', 2]])) {
    if (next.people.some((/** @type {any} */ p) => byId.get(p.fromTemplate?.id)?.kind === kind)) continue;
    const fit = (scores[kind] || []).filter(s => !s.conflicts.length && s.score > 0).slice(0, 8).map(s => byId.get(s.id));
    const from = fit.some(x => fits(x, tags)) ? fit : shortList(lib.items.filter((/** @type {any} */ it) => it.kind === kind), scores[kind], []);
    for (const it of choose(from.map((/** @type {any} */ x) => ({ ...x, title: x.name })), { tags, n, rnd, not: were })) next = { ...next, people: [...next.people, { fromTemplate: { id: it.id, version: it.version }, values: [], mode: 'chosen', auto: true }] };
  }
  return next;
}

/** Is there anything on this step the wizard suggested and the author has not touched? @param {any} bp @param {any} step */
export const hasAuto = (bp, step) => (step.decks || []).some((/** @type {string} */ d) => keptOf(bp, d).some((/** @type {any} */ c) => c.auto))
  || (step.id === 'step.people' && bp.people.some((/** @type {any} */ p) => p.auto)) || (step.id === 'step.cast' && (bp.company || []).some((/** @type {any} */ m) => m.auto)) || (step.id === 'step.ladder' && !!bp.ladder?.auto) || (step.id === 'step.universe' && !!bp.universe?.auto) || (bp.picks || []).some((/** @type {any} */ p) => p.step === step.id && p.items[0]?.auto)
  || (step.id === 'step.arcs' && bp.arcs.some((/** @type {any} */ a) => a.auto || Object.values(a.parts || {}).flat().some((/** @type {any} */ c) => c.auto)));

/** Everything on this step counts as the author's own now. @param {any} bp @param {any} step */
export function keepAll(bp, step) {
  const own = (/** @type {any} */ x) => { const { auto: _a, ...rest } = x; return rest; };
  const parts = (/** @type {any} */ p) => Object.fromEntries(Object.entries(p || {}).map(([k, v]) => [k, /** @type {any[]} */ (v).map(own)]));
  let next = { ...bp, cards: (bp.cards || []).map((/** @type {any} */ p) => (step.decks?.includes(p.deck) ? { ...p, items: p.items.map(own) } : p)) };
  if (step.id === 'step.people') next = { ...next, people: next.people.map(own) };
  for (const k of ['ladder', 'universe']) if (step.id === `step.${k}` && next[k]?.auto) next = { ...next, [k]: own(next[k]) };
  if ((next.picks || []).some((/** @type {any} */ p) => p.step === step.id && p.items[0]?.auto)) next = { ...next, picks: next.picks.map((/** @type {any} */ p) => (p.step === step.id ? { ...p, items: p.items.map(own) } : p)) };
  if (step.id === 'step.cast') next = { ...next, company: (next.company || []).map((/** @type {any} */ m) => ({ ...own(m), parts: parts(m.parts) })) };
  if (step.id === 'step.arcs') next = { ...next, arcs: next.arcs.map((/** @type {any} */ a) => (a.parts ? { ...own(a), parts: parts(a.parts) } : own(a))) };
  return next;
}

/** @param {any} bp @param {any} step */
export function clearStep(bp, step) {
  let next = { ...bp, cards: (bp.cards || []).filter((/** @type {any} */ p) => !step.decks?.includes(p.deck)) };
  if (step.id === 'step.people') next = { ...next, people: [], tropes: [] };
  if (step.id === 'step.hero') next = setChange(next, 'hero', null);
  if (step.id === 'step.cast') next = { ...next, company: [], changes: next.changes?.hero ? { hero: next.changes.hero } : {} };
  if (step.id === 'step.arcs') next = { ...next, arcs: [] };
  return next;
}
