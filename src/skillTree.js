// Where the skills stand in the tree and on the timeline (Builders M14 item 10, ADR 075). Data in, positions out.

/** @typedef {{ id: string, name: string, rank: string, evolvesInto: string[], prerequisites: { skills: string[] } }} Skill */

/**
 * The trees: skills joined by "needs first" and "can turn into". Columns are the ranks, weakest on the left; within one
 * rank a skill stands right of what leads to it. Each tree has rows of its own.
 * @param {Skill[]} skills @param {{ id: string, name: string }[]} ranks @param {Set<string>} have skills the character has
 * @param {boolean} all every tree, or only those the character has something in
 */
export function treeLayout(skills, ranks, have, all) {
  const byId = new Map(skills.map(k => [k.id, k]));
  /** @type {{ from: string, to: string, kind: 'needs' | 'becomes' }[]} */
  const links = [];
  const seenLink = new Set();
  const link = (/** @type {string} */ from, /** @type {string} */ to, /** @type {'needs' | 'becomes'} */ kind) => {
    if (!byId.has(from) || !byId.has(to) || from === to || seenLink.has(`${from} ${to}`)) return;
    seenLink.add(`${from} ${to}`); links.push({ from, to, kind });
  };
  for (const k of skills) for (const e of k.evolvesInto) link(k.id, e, 'becomes');   // first: "turns into" says more than "needs"
  for (const k of skills) for (const p of k.prerequisites.skills) link(p, k.id, 'needs');
  /** @type {Map<string, string[]>} */
  const near = new Map(skills.map(k => [k.id, []]));
  for (const l of links) { near.get(l.from)?.push(l.to); near.get(l.to)?.push(l.from); }

  /** @type {string[][]} */
  const trees = [];
  const done = new Set();
  for (const k of skills) {
    if (done.has(k.id)) continue;
    const tree = [], todo = [k.id];
    while (todo.length) { const id = /** @type {string} */ (todo.pop()); if (done.has(id)) continue; done.add(id); tree.push(id); todo.push(...(near.get(id) || [])); }
    if (tree.length > 1 ? all || tree.some(id => have.has(id)) : have.has(k.id)) trees.push(tree);
  }
  trees.sort((a, b) => Number(b.some(id => have.has(id))) - Number(a.some(id => have.has(id))) || b.length - a.length);

  const order = new Map(ranks.map((r, i) => [r.id, i]));
  const rankOf = (/** @type {string} */ id) => order.get(byId.get(id)?.rank || '') ?? 0;
  /** @type {{ id: string, x: number, y: number }[]} */
  const nodes = [];
  let top = 0;
  for (const tree of trees) {
    // the column: the rank, but always right of what leads here (a circle the author made stops after one round)
    const col = new Map(tree.map(id => [id, rankOf(id)]));
    for (let round = 0; round < tree.length; round++) {
      let moved = false;
      for (const l of links) { const a = col.get(l.from), b = col.get(l.to); if (a !== undefined && b !== undefined && b <= a && a < ranks.length + tree.length) { col.set(l.to, a + 1); moved = true; } }
      if (!moved) break;
    }
    /** @type {Map<number, number>} */
    const used = new Map();
    for (const id of tree.sort((a, b) => (col.get(a) ?? 0) - (col.get(b) ?? 0))) { const c = col.get(id) ?? 0, row = used.get(c) || 0; used.set(c, row + 1); nodes.push({ id, x: c * 220, y: top + row * 58 }); }
    top += Math.max(...used.values()) * 58 + 26;
  }
  const shown = new Set(nodes.map(n => n.id));
  return { nodes, links: links.filter(l => shown.has(l.from) && shown.has(l.to)), trees: trees.length };
}

/**
 * The timeline: one bar per skill from its first to its last chapter, against the arcs of the outline.
 * @param {any[]} mine the sheet's skills @param {(id: string) => string} nameOf
 * @param {{ name?: string, from: number, to: number }[]} arcs @param {number} chapters written so far
 */
export function timeline(mine, nameOf, arcs, chapters) {
  const end = Math.max(1, chapters, ...arcs.map(a => a.to), ...mine.flatMap(s => [s.fromChapter || 0, s.untilChapter || 0]));
  const pct = (/** @type {number} */ n) => Math.round((n / end) * 10000) / 100;
  const place = (/** @type {number} */ from, /** @type {number} */ to) => ({ left: pct(from - 1), width: pct(Math.max(1, to - from + 1)) });
  const rows = mine.map(s => {
    // planned or locked without a chapter: it is not there from the start, nobody has said when
    if (s.fromChapter == null && (s.status === 'planned' || s.status === 'locked')) return { id: s.skill, name: nameOf(s.skill), status: s.status, undated: true, from: Infinity, to: Infinity, open: true, left: 0, width: 0 };
    const from = Math.max(1, s.fromChapter ?? 1), to = Math.max(from, s.untilChapter ?? end);
    return { id: s.skill, name: nameOf(s.skill), status: s.status, from, to, undated: false, open: s.untilChapter == null, ...place(from, to) };
  }).sort((a, b) => (a.from === b.from ? 0 : a.from - b.from) || a.name.localeCompare(b.name));
  return {
    end, rows, written: pct(Math.min(chapters, end)),
    arcs: arcs.filter(a => a.from >= 1 && a.to >= a.from).map((a, i) => ({ title: a.name || `Arc ${i + 1}`, from: a.from, to: a.to, ...place(a.from, a.to), gains: rows.filter(r => r.from >= a.from && r.from <= a.to && r.from > 1).map(r => r.name) })),
  };
}
