// The chimera region editor's rules (Builders M13 item 5, ADR 048). Pure functions, shared by the Cast view and its
// tests. A region belongs to at most one ancestry entry; a region nobody claims comes from the base body (the entry
// with the largest share), as in electron/builders/stats.cjs.

/** The body regions, in the order the editor lists the ones that have no place on the outline. */
export const REGIONS = ['head', 'face', 'eyes', 'ears', 'horns', 'torso', 'arms', 'hands', 'legs', 'feet', 'tail', 'wings', 'skin', 'bones', 'organs', 'blood', 'channels'];
/** Regions that change a stat (the others are looks only). */
export const STAT_REGIONS = new Set(['head', 'eyes', 'ears', 'torso', 'arms', 'legs', 'tail', 'skin', 'organs', 'blood', 'channels']);

/** Index of the base body: the largest share, the first one on a tie. @param {{ share: number }[]} ancestry */
export function baseIndex(ancestry) {
  let best = 0;
  ancestry.forEach((a, i) => { if (a.share > ancestry[best].share) best = i; });
  return best;
}

/** Which ancestry entry supplies a region. @param {{ share: number, regions?: string[] }[]} ancestry @param {string} region */
export function sourceOf(ancestry, region) {
  const i = ancestry.findIndex(a => (a.regions || []).includes(region));
  return i >= 0 ? i : baseIndex(ancestry);
}

/** True when any region is assigned. @param {{ regions?: string[] }[]} ancestry */
export const isChimera = ancestry => ancestry.some(a => (a.regions || []).length > 0);

/** A copy of the ancestry with the region given to entry `to` and taken from every other entry. @param {any[]} ancestry @param {number} to @param {string} region */
export function assignRegion(ancestry, to, region) {
  return ancestry.map((a, i) => {
    const rest = (a.regions || []).filter(r => r !== region);
    return { ...a, regions: i === to ? [...rest, region] : rest };
  });
}

/**
 * Chimera on: the base body gets the torso, so the sheet counts as a chimera; every other part stays "from the base
 * body" until painted. Off: no regions (a hybrid mixed by share). @param {any[]} ancestry @param {boolean} on
 */
export function setChimera(ancestry, on) {
  if (!on) return ancestry.map(a => ({ ...a, regions: [] }));
  if (isChimera(ancestry)) return ancestry;
  const base = baseIndex(ancestry);
  return ancestry.map((a, i) => ({ ...a, regions: i === base ? ['torso'] : [] }));
}
