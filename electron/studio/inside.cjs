// What Studio draws inside a character (M15 item 16, ADR 106): the mana channels of the sheet's layout, as points on a
// body and lines between them. Studio places them on the character's own bones (inner_layers.py) and lets them glow
// through the skin; the character and the base clothing stay as they are. Organs and bones (ADR 107) are models Studio
// makes itself (make_inner.py); here is which ones a character has, and where they sit on a unit body.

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
  const nodes = layout.nodes.filter((/** @type {any} */ n) => !GROWN[n.region] || parts.some(p => GROWN[n.region]?.test(p)));
  const there = new Set(nodes.map((/** @type {any} */ n) => n.id));
  const own = new Map((sheet.anatomy?.channels || []).map((/** @type {any} */ c) => [c.id, c.width]));
  return {
    layout: layout.id, name: layout.name, colour: /** @type {Record<string, string>} */ (COLOURS)[layout.id] || '#3f9dff',
    nodes: nodes.map((/** @type {any} */ n) => ({ id: n.id, region: n.region, role: n.role, ...n.at })),
    channels: layout.channels.filter((/** @type {any} */ c) => there.has(c.from) && there.has(c.to))
      .map((/** @type {any} */ c) => ({ from: c.from, to: c.to, width: own.get(c.id) ?? c.width })),
  };
}

/**
 * How each organ is shown: model, colour, place on a unit body (as in anatomy.json: x across, y up, z to the front),
 * size, and light for magical ones. Organs that can't be shown as a thing (skin, eyes, "varies") are left out.
 * @type {Record<string, { model: string, colour: string, at: number[][], size?: number, glow?: number }>}
 */
const ORGANS = {
  heart: { model: 'heart', colour: '#b3262c', at: [[-0.008, 0.752, 0.02]] },
  lungs: { model: 'lungs', colour: '#d98a92', at: [[0, 0.755, 0.004]] },
  brain: { model: 'brain', colour: '#d8a59c', at: [[0, 0.955, -0.006]] },
  stomach: { model: 'stomach', colour: '#c98a5e', at: [[-0.012, 0.668, 0.02]] },
  liver: { model: 'liver', colour: '#7a2f24', at: [[0.018, 0.69, 0.018]] },
  kidneys: { model: 'kidneys', colour: '#94423a', at: [[0, 0.648, -0.026]] },
  intestines: { model: 'intestines', colour: '#d09a86', at: [[0, 0.592, 0.014]] },
  gills: { model: 'gland', colour: '#d2586a', at: [[-0.028, 0.865, 0.004], [0.028, 0.865, 0.004]], size: 1.3 },
  'second-heart': { model: 'heart', colour: '#8c1f4a', at: [[0.042, 0.735, 0.016]], size: 0.8 },
  'mana-core': { model: 'crystal', colour: '#3f9dff', at: [[0, 0.72, 0.03]], size: 1.2, glow: 3 },
  dantian: { model: 'crystal', colour: '#ffc24a', at: [[0, 0.55, 0.03], [0, 0.73, 0.035], [0, 0.95, 0.045]], glow: 3 },
  'aura-heart': { model: 'crystal', colour: '#ff7a2a', at: [[0, 0.69, 0.03]], size: 1.2, glow: 3 },
  'beast-core': { model: 'crystal', colour: '#b04cff', at: [[0.02, 0.74, 0.03]], glow: 2.5 },
  'dragon-heart': { model: 'heart', colour: '#ff5418', at: [[-0.008, 0.752, 0.02]], size: 1.35, glow: 2 },
  'flame-gland': { model: 'gland', colour: '#ff7a1c', at: [[0, 0.862, 0.02]], glow: 2.5 },
  'venom-gland': { model: 'gland', colour: '#7ac832', at: [[-0.026, 0.905, 0.02], [0.026, 0.905, 0.02]], size: 0.8, glow: 1.3 },
  'silk-gland': { model: 'gland', colour: '#e8e4d0', at: [[0, 0.535, -0.012]], size: 1.6 },
  'swim-bladder': { model: 'gland', colour: '#cfd8dc', at: [[0, 0.65, -0.01]], size: 1.9 },
  'air-sacs': { model: 'gland', colour: '#cfe0ea', at: [[-0.03, 0.8, 0.02], [0.03, 0.8, 0.02], [-0.035, 0.65, 0.01], [0.035, 0.65, 0.01]], size: 1.4 },
  'echo-organ': { model: 'gland', colour: '#e0b070', at: [[0, 0.965, 0.045]] },
  'third-eye': { model: 'crystal', colour: '#a566ff', at: [[0, 0.962, 0.055]], size: 0.6, glow: 3 },
  'soul-anchor': { model: 'crystal', colour: '#6ff0dc', at: [[0, 0.995, 0], [0, 0.95, 0.03], [0, 0.86, 0.01], [0, 0.745, 0.02], [0, 0.66, 0.02], [0, 0.57, 0.02], [0, 0.49, 0]], size: 0.6, glow: 3 },
  'soul-vessel': { model: 'crystal', colour: '#d8f8f0', at: [[0, 0.73, 0.02]], size: 1.8, glow: 1.5 },
  'bloodline-heart': { model: 'crystal', colour: '#ff2a3a', at: [[-0.012, 0.745, 0.035]], size: 0.8, glow: 3 },
  'rune-core': { model: 'crystal', colour: '#35e0ff', at: [[0, 0.73, 0.02]], size: 1.6, glow: 3 },
  'elemental-heart': { model: 'heart', colour: '#ff8a2a', at: [[-0.008, 0.752, 0.02]], glow: 3 },
  'blood-sac': { model: 'gland', colour: '#8c0f1c', at: [[-0.03, 0.62, 0.02]], size: 1.7 },
  'spirit-stone': { model: 'crystal', colour: '#a8c8ff', at: [[0.015, 0.7, 0.03]], size: 0.9, glow: 2.5 },
  'hive-node': { model: 'gland', colour: '#e8c040', at: [[0, 0.925, -0.03]], glow: 1.2 },
  'core-stone-slime': { model: 'crystal', colour: '#58e08a', at: [[0, 0.7, 0]], size: 2.2, glow: 2.5 },
};
const HUMAN = ['heart', 'lungs', 'brain', 'stomach', 'liver', 'kidneys', 'intestines'];
/** Bodies without a human's organs or bones. */
const HOLLOW = new Set(['none-boneless', 'fluid', 'construct-frame']), BONELESS = new Set(['none-boneless', 'fluid', 'exoskeleton']);
/** How thick the bones of a skeleton are, against a human's. @type {Record<string, number>} */
const THICK = { 'light-hollow': 0.78, dense: 1.3, 'slender-elven': 0.86, 'giant-frame': 1.25, 'construct-frame': 1.15 };

/** The skeleton: the sheet's own choice, else the race's. @param {any} sheet @param {any} race @returns {string} */
const skeletonOf = (sheet, race) => (sheet.anatomy?.skeleton && sheet.anatomy.skeleton !== 'standard' ? sheet.anatomy.skeleton : race?.anatomy?.skeleton) || 'standard';

/**
 * The organs to show: a human's, those of the race and overlays, and the sheet's own list, which wins (a count of 0
 * takes one out). Null when there are none. @param {any} sheet @param {any} race @param {any} lib
 */
function organsFor(sheet, race, lib) {
  /** @type {Map<string, number>} */ const has = new Map();
  if (!HOLLOW.has(skeletonOf(sheet, race))) for (const id of HUMAN) has.set(id, 1);
  const add = (/** @type {any[]} */ list) => { for (const o of list || []) has.set(o.id, o.count); };
  add(race?.anatomy?.organs);
  for (const id of sheet.overlays || []) add(lib.overlays?.get(id)?.organs);
  add(sheet.anatomy?.organs);
  if (has.get('dragon-heart') || has.get('elemental-heart')) has.delete('heart');   // they beat in its place
  const out = [];
  for (const [id, count] of has) {
    const how = ORGANS[id];
    if (!how || !count) continue;
    // a pair counts as two (lungs); several cores or anchors show as many as there are
    const places = HUMAN.includes(id) ? how.at : how.at.slice(0, count);
    for (const [x, y, z] of places) out.push({ id, model: `organ-${how.model}`, colour: how.colour, size: how.size ?? 1, glow: how.glow ?? 0, x, y, z });
  }
  return out.length ? out : null;
}

/** The bones to show, or null for a body without any. @param {any} sheet @param {any} race */
function bonesFor(sheet, race) {
  const id = skeletonOf(sheet, race);
  if (BONELESS.has(id)) return null;
  return { skeleton: id, thick: THICK[id] ?? 1, colour: id === 'construct-frame' ? '#7f8c96' : '#e6dcc2' };
}

/** What the author can ask Studio to show inside a character. */
const LAYERS = ['channels', 'organs', 'bones'];
/** Only the known layers that are switched on, and a known mood. @param {any} show @returns {Record<string, any>} */
const wanted = show => ({ ...Object.fromEntries(LAYERS.filter(k => show?.[k] === true).map(k => [k, true])), ...require('./moods.cjs').askedMood(show) });

/**
 * Everything asked for, with a sentence for each layer this character doesn't have.
 * @param {any} sheet @param {any} race @param {any} lib @param {string[]} parts @param {Record<string, any>} show
 */
function insideFor(sheet, race, lib, parts, show) {
  /** @type {Record<string, any>} */ const inside = {};
  /** @type {string[]} */ const notes = [];
  const put = (/** @type {string} */ k, /** @type {any} */ v, /** @type {string} */ none) => { if (v) inside[k] = v; else notes.push(none); };
  if (show.channels) put('channels', channelsFor(sheet, race, lib, parts), 'This character has no mana channels yet. Pick some on the Anatomy tab.');
  if (show.organs) put('organs', organsFor(sheet, race, lib), 'This character has no organs that Studio can show.');
  if (show.bones) put('bones', bonesFor(sheet, race), 'This character has no bones to show.');
  return { inside: Object.keys(inside).length ? inside : null, notes };
}

module.exports = { insideFor, wanted, channelsFor, organsFor, bonesFor, layoutOf, COLOURS, ORGANS };
