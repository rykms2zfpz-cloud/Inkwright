// The power system editor's form (ADR 074): which fields each part has, and small changes to its lists.

/**
 * The parts with a list of entries. Field kinds: text, long (a few lines), lines (one entry per line), number, rule, stat.
 * @type {{ id: string, title: string, one: string, hint: string, ordered?: boolean, fields: [string, string, string, string?][] }[]}
 */
export const PARTS = [
  { id: 'energy', title: 'Energy', one: 'energy', hint: 'What powers it, where it comes from and how it comes back.', fields: [
    ['name', 'Name', 'text'], ['description', 'What it is', 'long'], ['sources', 'Sources, one per line', 'lines'], ['storage', 'Where it is kept', 'text'], ['regeneration', 'How it comes back', 'text']] },
  { id: 'conduits', title: 'Conduits', one: 'conduit', hint: 'What carries the energy: meridians, a core, runes.', fields: [['name', 'Name', 'text'], ['description', 'What it does', 'long']] },
  { id: 'ranks', title: 'Ranks', one: 'rank', hint: 'From the weakest to the strongest. The order counts.', ordered: true, fields: [
    ['name', 'Name', 'text'], ['threshold', 'What it takes to get there', 'long'], ['powerScale', 'What someone at this rank can do', 'long'], ['description', 'Notes', 'long'], ['population', 'How many there are', 'text'], ['lifespanFactor', 'Lifespan (times a normal life)', 'number']] },
  { id: 'affinities', title: 'Affinities', one: 'affinity', hint: 'Elements and leanings, what opposes them and what they make together.', fields: [['name', 'Name', 'text'], ['description', 'What it does', 'long']] },
  { id: 'rules', title: 'Rules', one: 'rule', hint: 'A hard rule is never broken. A soft one may be, for a good reason.', fields: [['kind', 'Kind', 'rule'], ['text', 'The rule', 'long'], ['checkHint', 'How to notice it is broken', 'long']] },
  { id: 'statLinks', title: 'Stats', one: 'stat link', hint: 'What each stat of a character sheet does in this system.', fields: [['stat', 'Stat', 'stat'], ['effect', 'What it does', 'long']] },
];

let n = 0;
/** An id for a new entry that nothing else has. @param {string} part */
const freshId = part => `${part.toLowerCase().replace(/s$/, '')}-${Date.now().toString(36)}${(n++).toString(36)}`;

/** @param {any} system @param {string} part */
export function addEntry(system, part) {
  const e = part === 'statLinks' ? { stat: 'STR', effect: '' } : { id: freshId(part), ...(part === 'rules' ? { kind: 'hard', text: '' } : { name: '' }), ...(part === 'affinities' ? { opposes: [], combines: [] } : {}),
    ...(part === 'ranks' ? { lifespanFactor: system.ranks.at(-1)?.lifespanFactor ?? 1 } : {}) };   // a new top rank lives at least as long as the one below
  return { ...system, [part]: [...system[part], e] };
}
/** @param {any} system @param {string} part @param {number} i @param {any} patch */
export const editEntry = (system, part, i, patch) => ({ ...system, [part]: system[part].map((/** @type {any} */ e, /** @type {number} */ j) => (j === i ? { ...e, ...patch } : e)) });
/** @param {any} system @param {string} part @param {number} i */
export const removeEntry = (system, part, i) => ({ ...system, [part]: system[part].filter((/** @type {any} */ _e, /** @type {number} */ j) => j !== i) });
/** @param {any} system @param {string} part @param {number} i @param {number} by */
export function moveEntry(system, part, i, by) {
  const list = [...system[part]], to = i + by;
  if (to < 0 || to >= list.length) return system;
  [list[i], list[to]] = [list[to], list[i]];
  return { ...system, [part]: list };
}
/** Two affinities oppose each other or not: always said on both sides. @param {any} system @param {string} a @param {string} b @param {boolean} on */
export function setOpposed(system, a, b, on) {
  const one = (/** @type {any} */ x, /** @type {string} */ other) => ({ ...x, opposes: on ? [...new Set([...(x.opposes || []), other])] : (x.opposes || []).filter((/** @type {string} */ o) => o !== other) });
  return { ...system, affinities: system.affinities.map((/** @type {any} */ x) => (x.id === a ? one(x, b) : x.id === b ? one(x, a) : x)) };
}
