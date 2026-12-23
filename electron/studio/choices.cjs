// Character choices made in Inkwright Studio (M15 14b, ADR 056). Studio's Choices panel sends a snapshot of what the
// author picked; Inkwright turns it into the sheet (the single source of truth), checks it with the same rules as the
// Cast view (CharacterSheet via sheets.save), and sends the stats back. Pure, so it is tested without Unreal.
const REGIONS = ['head', 'face', 'eyes', 'ears', 'horns', 'torso', 'arms', 'hands', 'legs', 'feet', 'tail', 'wings', 'skin', 'bones', 'organs', 'blood', 'channels'];
const STAT_NAMES = { STR: 'Strength', AGI: 'Agility', VIT: 'Vitality', INT: 'Intelligence', WIS: 'Wisdom', PER: 'Perception', CHA: 'Charisma', MAN: 'Mana' };

/**
 * @typedef {{ sex?: 'male' | 'female' | 'other', races?: { race: string, share: number }[], regions?: Record<string, string>,
 *   soulRace?: string | null, integration?: number, overlays?: string[], parts?: string[] }} Choices
 * `regions` maps a body part to the race it comes from; a part left out comes from the base body (largest share).
 */

/** What the panel shows for a sheet. @param {any} sheet @returns {Required<Choices>} */
function fromSheet(sheet) {
  const ancestry = Array.isArray(sheet.ancestry) ? sheet.ancestry : [];
  /** @type {Record<string, string>} */ const regions = {};
  for (const a of ancestry) for (const r of a.regions || []) regions[r] = a.race;
  return {
    sex: sheet.sex || 'other',
    races: ancestry.map((/** @type {any} */ a) => ({ race: a.race, share: a.share })),
    regions,
    soulRace: sheet.soul?.race ?? null,
    integration: sheet.integration ?? 0,
    overlays: [...(sheet.overlays || [])],
    parts: [...(sheet.parts || [])],
  };
}

/**
 * The sheet with the choices applied. Only the fields present change; everything else on the sheet (stats over
 * chapters, traits, notes, look …) stays. Regions only stick to races in the list.
 * @param {any} sheet @param {Choices} ch @returns {any}
 */
function applyChoices(sheet, ch) {
  const next = { ...sheet };
  if (ch.sex !== undefined) next.sex = ch.sex;
  if (ch.races !== undefined || ch.regions !== undefined) {
    const races = (ch.races ?? fromSheet(sheet).races).filter(r => r && r.race);
    const regions = ch.regions ?? fromSheet(sheet).regions;
    // One entry per race (a race picked twice adds its shares)
    /** @type {Map<string, { race: string, share: number, regions: string[] }>} */ const by = new Map();
    for (const r of races) {
      const e = by.get(r.race) || { race: r.race, share: 0, regions: [] };
      e.share = Math.round((e.share + Number(r.share || 0)) * 1000) / 1000;
      by.set(r.race, e);
    }
    for (const [region, race] of Object.entries(regions)) {
      const e = race ? by.get(race) : undefined;
      if (e && REGIONS.includes(region) && !e.regions.includes(region)) e.regions.push(region);
    }
    const prev = new Map((sheet.ancestry || []).map((/** @type {any} */ a) => [a.race, a]));
    next.ancestry = [...by.values()].map(e => ({ ...(prev.get(e.race) || {}), ...e }));
  }
  if (ch.soulRace !== undefined) next.soul = { ...(sheet.soul || {}), race: ch.soulRace || null };
  if (ch.integration !== undefined) next.integration = Math.min(1, Math.max(0, Number(ch.integration) || 0));
  if (ch.overlays !== undefined) next.overlays = [...new Set(ch.overlays.filter(Boolean))];
  if (ch.parts !== undefined) next.parts = [...new Set(ch.parts.filter(Boolean))];
  return next;
}

/** Whether a change reshapes the body in Studio (the others only change stats). @param {any} before @param {any} after */
function reshapes(before, after) {
  const key = (/** @type {any} */ s) => JSON.stringify([s.sex, (s.ancestry || []).map((/** @type {any} */ a) => [a.race, a.share, [...(a.regions || [])].sort()]), s.parts || []]);
  return key(before) !== key(after);
}

/**
 * The stats as the panel shows them: one line per stat with where it comes from, like the Cast view's Stats tab.
 * @param {{ stats: Record<string, number>, chimera?: boolean, integrationPenalty?: number }} preview
 */
function statsText(preview) {
  const lines = Object.entries(preview.stats || {}).map(([k, v]) => `${k} ${Number(v).toLocaleString('en', { maximumFractionDigits: 1 })}  ${/** @type {Record<string, string>} */ (STAT_NAMES)[k] || ''}`);
  if (preview.chimera && preview.integrationPenalty) lines.push(`Body not yet integrated: body stats −${Math.round(preview.integrationPenalty * 100)}%`);
  return lines.join('\n');
}

/**
 * What the panel's dropdowns offer: ids and names from the template library. Written to the Studio project before it
 * starts (Saved/inkwright-library.json), so Studio can build its lists.
 * @param {{ races: Map<string, any>, overlays: Map<string, any>, parts: Map<string, any> }} lib
 */
function panelLibrary(lib) {
  const pick = (/** @type {Map<string, any>} */ m) => [...m.values()].map(x => ({ id: x.id, name: x.name })).sort((a, b) => a.name.localeCompare(b.name));
  // a part's body region: clicking the part on the 3D model stands for it (step 5.5)
  const { SLOT_REGION } = require('./metahuman.cjs');
  const parts = pick(lib.parts).map(p => ({ ...p, region: SLOT_REGION[lib.parts.get(p.id)?.slot] ?? 'torso' }));
  return { races: pick(lib.races), overlays: pick(lib.overlays), parts, regions: REGIONS };
}

module.exports = { REGIONS, fromSheet, applyChoices, reshapes, statsText, panelLibrary };
