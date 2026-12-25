// The columns of the timeline in lanes (ADR 164): only those with an event, so that a long book stays readable. Pure.
const name = (/** @type {string} */ path) => String(path.split('/').pop()).replace(/\.md$/i, '');

/** @typedef {{ key: string, label: string, events: any[], told: Record<string, number> }} Column `told`: the chapter that tells the event */

/** @param {any} st the state of the roadmap page @param {boolean} happening in the order of happening instead of by chapter @param {string} [filter] @returns {Column[]} */
export function columnsOf(st, happening, filter = '') {
  const f = filter.toLowerCase(), events = st.map.nodes.filter((/** @type {any} */ n) => n.kind === 'event' && (!f || n.title.toLowerCase().includes(f)));
  const told = Object.fromEntries(events.map((/** @type {any} */ n) => [n.id, st.chapters.indexOf(n.chapter) + 1]));
  /** @type {Map<string, Column>} */ const out = new Map();
  const put = (/** @type {string} */ key, /** @type {string} */ label, /** @type {any} */ n) => { const c = out.get(key) || { key, label, events: [], told }; c.events.push(n); out.set(key, c); };
  if (happening) {
    const by = new Map(events.map((/** @type {any} */ n) => [n.id, n]));
    let last = -1, at = 0;
    for (const p of st.order.placed) if (by.has(p.id)) { if (p.rank !== last) { last = p.rank; at++; } put(String(p.rank), String(at), by.get(p.id)); }
    for (const id of st.order.unplaced) if (by.has(id)) put('none', 'No place yet', by.get(id));
    return [...out.values()];
  }
  for (const n of [...events].sort((a, b) => told[a.id] - told[b.id] || (a.order ?? 0.5) - (b.order ?? 0.5))) { const c = told[n.id]; put(String(c), c ? `${c}. ${name(n.chapter)}` : 'Not tied to a chapter', n); }
  return [...out.values()];
}
