// Which scenes play at a place, and which pins a region map shows (ADR 159).
const low = (/** @type {unknown} */ s) => String(s || '').trim().toLowerCase();

/** The place and everything inside it. @param {any[]} nodes @param {string} id @returns {Set<string>} */
export function within(nodes, id) {
  const all = new Set([id]);
  for (let grew = true; grew;) { grew = false; for (const n of nodes) if (!all.has(n.id) && all.has(n.parent)) { all.add(n.id); grew = true; } }
  return all;
}

/** The scenes at a place or inside it, each with the names that say so. @param {any} table from `whereabouts.get` @param {any[]} nodes @param {string} id @returns {{ scene: any, at: string[] }[]} */
export function scenesAt(table, nodes, id) {
  const ids = within(nodes, id), names = new Set(nodes.filter(n => ids.has(n.id)).map(n => low(n.name)));
  return (table?.scenes || []).flatMap((/** @type {any} */ scene) => {
    const at = Object.entries(scene.in).filter(([name, c]) => names.has(low(name)) && (/** @type {any} */ (c).set ?? /** @type {any} */ (c).count > 0)).map(([name]) => name);
    return at.length ? [{ scene, at }] : [];
  });
}

/** The groups of pins: the author's own towns, and the ideas by their size. */
export const PINS = /** @type {const} */ ([['yours', 'Yours'], ['city', 'Cities'], ['town', 'Towns'], ['village', 'Villages']]);
/** @param {any} t a town of a region map */
export const pinOf = t => (t.id ? 'yours' : t.tier);
/** @param {any} t @param {{ off: string[], played: boolean }} pins @param {Set<string>} played ids of towns with a scene */
export const shows = (t, pins, played) => !pins.off.includes(pinOf(t)) && (!pins.played || (!!t.id && played.has(t.id)));
/** What was kept, whatever it holds. @param {string | null} text @returns {{ off: string[], played: boolean }} */
export function readPins(text) {
  try { const p = JSON.parse(text || ''); return { off: PINS.map(([k]) => k).filter(k => Array.isArray(p?.off) && p.off.includes(k)), played: p?.played === true }; } catch { return { off: [], played: false }; }
}
