// Where the Roadmap opens: at the newest chapters, large enough to read. The whole map of a long novel is a grey line.

const COLUMN = 300;   // how far apart the chapters stand
const LAST = 4;

/**
 * The cards to show first: the last chapters that have any, with everything drawn near them.
 * @param {number} chapters @param {{ id: string, x?: number }[]} nodes @returns {{ id: string }[]}
 */
export function startCards(chapters, nodes) {
  if (!chapters) return nodes.map(n => ({ id: n.id }));
  const right = Math.max(0, ...nodes.map(n => n.x ?? 0)), last = nodes.length ? Math.min(chapters - 1, Math.floor((right + COLUMN / 2) / COLUMN)) : chapters - 1, first = Math.max(0, last - LAST + 1);
  const from = first * COLUMN - COLUMN / 2;
  return [...Array.from({ length: last - first + 1 }, (_, i) => ({ id: `chapter-${first + i}` })), ...nodes.filter(n => (n.x ?? 0) >= from).map(n => ({ id: n.id }))];
}
