// One lane of the timeline per faction or per region (ADR 164). An event stands in a lane when it is wired to that name on
// the roadmap or names it in its title or summary. A town counts for the region it lies in. Nothing is stored.
const { storyNames } = require('./storyNames.cjs');
const { index, eachName } = require('./whereabouts.cjs');

const low = (/** @type {unknown} */ s) => String(s || '').trim().toLowerCase();

/** From a place to the region it lies in; a place outside of every region stands for itself. @param {any} novel @returns {(id: string | undefined, name: string) => string} */
function regionOf(novel) {
  /** @type {Map<string, any>} */
  const by = new Map(require('../world/store.cjs').list(novel).nodes.map((/** @type {any} */ n) => [n.id, n]));
  return (id, name) => {
    const seen = new Set();
    for (let n = by.get(String(id)); n && !seen.has(n.id); n = by.get(n.parent)) { if (n.scale === 'region') return n.name; seen.add(n.id); }
    return name;
  };
}

/**
 * @param {any} novel @param {any} map the roadmap @param {'faction' | 'place'} by
 * @returns {{ name: string, events: string[] }[]} the lanes with events, the fullest first
 */
function lanes(novel, map, by) {
  const known = storyNames(novel).filter(k => k.kind === by), names = index(known), region = by === 'place' ? regionOf(novel) : null;
  const laneOf = new Map(known.map(k => [k.name, region ? region(k.place, k.name) : k.name])), called = new Map(known.flatMap(k => k.names.map(x => [low(x), k.name])));
  const nodes = new Map(map.nodes.map((/** @type {any} */ n) => [n.id, n]));
  /** @type {Map<string, Set<string>>} */
  const out = new Map();
  const put = (/** @type {string | undefined} */ name, /** @type {string} */ id) => { const lane = name && laneOf.get(name); if (lane) out.set(lane, (out.get(lane) || new Set()).add(id)); };
  for (const n of map.nodes) if (n.kind === 'event') eachName(`${n.title}\n${n.summary || ''}`, names, name => put(name, n.id));
  for (const l of map.links) {
    const a = nodes.get(l.from), b = nodes.get(l.to), event = a?.kind === 'event' ? a : b?.kind === 'event' ? b : null, other = event === a ? b : a;
    if (!event || !other || other.kind === 'event') continue;
    put([other.title, ...(other.aliases || [])].map(x => called.get(low(x))).find(Boolean), event.id);
  }
  return [...out].map(([name, ids]) => ({ name, events: [...ids] })).sort((a, b) => b.events.length - a.events.length || a.name.localeCompare(b.name));
}

module.exports = { lanes };
