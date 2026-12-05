// Command palette (Ctrl+K, HANDOFF Part 8.1): fuzzy search over views, chapters and actions.

/**
 * 0 = no match. Higher is better: letters must appear in order; consecutive letters and letters at the start of a
 * word score more; shorter labels win ties.
 * @param {string} query @param {string} label
 */
export function score(query, label) {
  const q = query.toLowerCase().replace(/\s+/g, '');
  const l = label.toLowerCase();
  if (!q) return 1;
  let s = 0, li = 0, run = 0;
  for (const ch of q) {
    const at = l.indexOf(ch, li);
    if (at < 0) return 0;
    const wordStart = at === 0 || /[\s·\-_/]/.test(l[at - 1]);
    run = at === li ? run + 1 : 0;
    s += 1 + (wordStart ? 4 : 0) + run * 2;
    li = at + 1;
  }
  return s + 10 / (l.length + 1);
}

/**
 * @template {{ id: string, label: string }} T
 * @param {T[]} items @param {string} query @param {string[]} [recent] ids, most recent first
 * @returns {T[]}
 */
export function search(items, query, recent = []) {
  if (!query.trim()) {
    const rank = (/** @type {T} */ x) => { const i = recent.indexOf(x.id); return i < 0 ? recent.length : i; };
    return [...items].sort((a, b) => rank(a) - rank(b)).slice(0, 50);
  }
  return items.map(x => ({ x, s: score(query, x.label) })).filter(r => r.s > 0)
    .sort((a, b) => b.s - a.s).slice(0, 50).map(r => r.x);
}
