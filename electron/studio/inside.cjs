// What Studio draws inside a character (M15 item 16, ADR 106): the mana channels of the sheet's layout, as points on a
// body and lines between them. Studio places them on the character's own bones (inner_layers.py) and lets them glow
// through the skin; the character and the base clothing stay as they are.

/** The light of each layout's energy. */
const COLOURS = {
  'mana-core-veins': '#3f9dff', meridians: '#ffc24a', 'seven-gates': '#ff7a2a', 'rune-lines': '#a566ff', 'blood-heart': '#ff2a3a',
  'soul-anchors': '#6ff0dc', 'neural-lattice': '#ff5ad0', 'implant-circuits': '#35e0ff', 'chimera-grafted': '#7ae04a', 'dragon-heart-network': '#ff5418',
};
/** Regions that only some bodies have, and how the parts are called that give them. @type {Record<string, RegExp>} */
const GROWN = { tail: /tail|snake-lower|fish-tail/, wings: /wing/, horns: /horn|antler/ };

/**
 * The layout a character has: the one on the sheet, else their power system's, else their main race's.
 * @param {any} sheet @param {any} race @param {any} lib @returns {any}
 */
function layoutOf(sheet, race, lib) {
  const id = sheet.anatomy?.manaLayout || lib.powerSystems?.get(sheet.powerSystem)?.manaLayout || race?.anatomy?.manaLayout;
  return (id && lib.manaLayouts?.get(id)) || null;
}

/**
 * The channels as Studio draws them, or null when nothing is known about this character's.
 * @param {any} sheet @param {any} race @param {any} lib @param {string[]} [parts] the character's part ids
 */
function channelsFor(sheet, race, lib, parts = []) {
  const layout = layoutOf(sheet, race, lib);
  if (!layout) return null;
  const nodes = layout.nodes.filter((/** @type {any} */ n) => !GROWN[n.region] || parts.some(p => GROWN[n.region].test(p)));
  const there = new Set(nodes.map((/** @type {any} */ n) => n.id));
  const own = new Map((sheet.anatomy?.channels || []).map((/** @type {any} */ c) => [c.id, c.width]));
  return {
    layout: layout.id, name: layout.name, colour: /** @type {Record<string, string>} */ (COLOURS)[layout.id] || '#3f9dff',
    nodes: nodes.map((/** @type {any} */ n) => ({ id: n.id, region: n.region, role: n.role, ...n.at })),
    channels: layout.channels.filter((/** @type {any} */ c) => there.has(c.from) && there.has(c.to))
      .map((/** @type {any} */ c) => ({ from: c.from, to: c.to, width: own.get(c.id) ?? c.width })),
  };
}

module.exports = { channelsFor, layoutOf, COLOURS };
