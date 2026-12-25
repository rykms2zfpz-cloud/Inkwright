// Every name the story knows: from the codex, the character sheets, the factions and the Universe. For Ctrl+K (ADR 145),
// names as doors (ADR 152) and "Who is where" (ADR 156).
const lower = (/** @type {unknown} */ x) => String(x || '').toLowerCase();

/** @typedef {{ name: string, names: string[], kind: string, sheet: string, place?: string, graph?: boolean, text: string, picture?: string }} Named */

/** @param {any} n @param {number | null} [chapter] what the codex says by a chapter, never later (null: now) @returns {Named[]} */
function storyNames(n, chapter = null) {
  const ctx = require('./director.cjs').context(n), sheets = require('../builders/sheets.cjs').list(n), factions = require('../world/factions.cjs').read(n).factions;
  const groups = new Set(factions.map((/** @type {any} */ f) => lower(f.name))), nodes = require('../world/store.cjs').list(n).nodes;
  const places = new Map(nodes.map((/** @type {any} */ p) => [lower(p.name), p.id])), faces = require('../comfy/art.cjs').gallery(n).filter((/** @type {any} */ g) => g.reference);
  const known = require('./codex.cjs').cards(ctx.codex, chapter ? Number(chapter) : ctx.nextNumber, faces).map((/** @type {any} */ c) => {
    const s = sheets.find((/** @type {any} */ x) => [x.name, ...(x.aliases || [])].some(a => c.names.some((/** @type {string} */ b) => lower(a) === lower(b))));
    return { name: c.name, names: [...new Set([...c.names, ...(s ? [s.name, ...(s.aliases || [])] : [])])], kind: groups.has(lower(c.name)) ? 'faction' : s ? 'character' : c.kind, sheet: s?.id || '', place: s ? '' : places.get(lower(c.name)) || '', text: c.text, picture: c.picture };
  });
  const have = new Set(known.map((/** @type {any} */ k) => k.sheet)), named = new Set(known.map((/** @type {any} */ k) => lower(k.name)));
  return [...known, ...sheets.filter((/** @type {any} */ s) => !have.has(s.id)).map((/** @type {any} */ s) => ({ name: s.name, names: [s.name, ...(s.aliases || [])], kind: 'character', sheet: s.id, text: s.role || '' })),
    ...factions.filter((/** @type {any} */ f) => !named.has(lower(f.name))).map((/** @type {any} */ f) => ({ name: f.name, names: [f.name], kind: 'faction', sheet: '', text: '' })),
    ...nodes.filter((/** @type {any} */ p) => !named.has(lower(p.name))).map((/** @type {any} */ p) => ({ name: p.name, names: [p.name], kind: 'place', sheet: '', place: p.id, graph: false, text: String(p.notes || '').slice(0, 160) }))];
}

module.exports = { storyNames };
