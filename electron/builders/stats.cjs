// Stat resolution for the Cast Builder (ADR 048). Pure functions: the same sheet and templates always give the same
// numbers, so the stat block, the canon guard and the 3D view agree.
//
// Rules decided by the author (2026-12-15):
//   - Human baseline is 10 in every stat; a race template adds or subtracts.
//   - Hybrids (no body regions) average the race modifiers by share.
//   - Chimeras (body regions assigned to sources): physical stats come from the race of the body part that drives
//     them; mental stats (INT, WIS, CHA) come from the soul or occupant; an integration penalty on body-sourced stats
//     shrinks as the body adapts (integration 0 … 1, tracked per chapter in the ledger).
const { STAT_IDS } = require('./schemas.cjs');

const BASELINE = 10;

/** Which body regions drive each physical stat, and how much. Weights per stat sum to 1. */
const REGION_WEIGHTS = /** @type {Record<string, Record<string, number>>} */ ({
  STR: { arms: 0.45, torso: 0.3, legs: 0.25 },
  AGI: { legs: 0.45, torso: 0.2, arms: 0.2, tail: 0.15 },
  VIT: { torso: 0.35, organs: 0.35, blood: 0.15, skin: 0.15 },
  PER: { eyes: 0.4, ears: 0.3, head: 0.3 },
  MAN: { channels: 0.5, organs: 0.25, blood: 0.25 },
});
const SOUL_STATS = ['INT', 'WIS', 'CHA'];
/** Largest share of the penalty at integration 0 (a fresh chimera body runs at 70% of its physical potential). */
const MAX_INTEGRATION_PENALTY = 0.3;

/** @param {Record<string, number> | undefined} m */
const mods = m => Object.fromEntries(STAT_IDS.map(s => [s, (m && m[s]) || 0]));
const round1 = (/** @type {number} */ n) => Math.round(n * 10) / 10;

/**
 * Modifiers of a hybrid: race modifiers weighted by share. Shares are normalised, so 0.5/0.5 and 1/1 agree.
 * @param {{ race: string, share: number }[]} ancestry @param {Map<string, { statMods: Record<string, number> }>} races
 */
function hybridMods(ancestry, races) {
  const total = ancestry.reduce((n, a) => n + a.share, 0) || 1;
  const out = mods({});
  for (const a of ancestry) {
    const r = races.get(a.race);
    if (!r) throw new Error(`Unknown race "${a.race}". Add it to the race library or pick another one.`);
    const m = mods(r.statMods);
    for (const s of STAT_IDS) out[s] = (out[s] ?? 0) + (m[s] ?? 0) * (a.share / total);
  }
  return out;
}

/** True when any ancestry entry names body regions: the sheet is a chimera, not a blend. */
const isChimera = (/** @type {{ regions?: string[] }[]} */ ancestry) => ancestry.some(a => (a.regions || []).length > 0);

/**
 * Which race supplies a region. Regions not assigned to anyone come from the largest share (the "base body").
 * @param {{ race: string, share: number, regions?: string[] }[]} ancestry @param {string} region
 */
function sourceOf(ancestry, region) {
  const owner = ancestry.find(a => (a.regions || []).includes(region));
  if (owner) return owner.race;
  const base = [...ancestry].sort((a, b) => b.share - a.share)[0];
  if (!base) throw new Error('A character needs at least one ancestry entry.');
  return base.race;
}

/**
 * Body-sourced modifiers of a chimera: each physical stat is the weighted mix of the races that supply its regions.
 * @param {{ race: string, share: number, regions?: string[] }[]} ancestry
 * @param {Map<string, { statMods: Record<string, number> }>} races
 */
function chimeraBodyMods(ancestry, races) {
  const out = mods({});
  for (const [stat, weights] of Object.entries(REGION_WEIGHTS)) {
    let v = 0;
    for (const [region, w] of Object.entries(weights)) {
      const r = races.get(sourceOf(ancestry, region));
      if (!r) throw new Error(`Unknown race "${sourceOf(ancestry, region)}" in the chimera's body regions.`);
      v += (r.statMods[stat] || 0) * w;
    }
    out[stat] = v;
  }
  return out;
}

/**
 * How mismatched a chimera body is: 0 when one race supplies everything, towards 1 with many sources. Uses the
 * share of distinct races across all regions that drive stats.
 * @param {{ race: string, share: number, regions?: string[] }[]} ancestry
 */
function mismatch(ancestry) {
  const regions = [...new Set(Object.values(REGION_WEIGHTS).flatMap(w => Object.keys(w)))];
  const count = new Map();
  for (const r of regions) count.set(sourceOf(ancestry, r), (count.get(sourceOf(ancestry, r)) || 0) + 1);
  const largest = Math.max(...count.values());
  return 1 - largest / regions.length;
}

/**
 * Resolves a character's stats. Order: baseline 10 → ancestry (hybrid or chimera) → overlays → the author's own
 * adjustments → chapter values from the ledger (they win, because the story said so).
 *
 * @param {object} sheet a CharacterSheet
 * @param {{ races: Map<string, any>, overlays: Map<string, any> }} lib
 * @param {{ ledger?: Record<string, number>, integration?: number }} [at] values at a chapter
 * @returns {{ stats: Record<string, number>, breakdown: Record<string, { label: string, value: number }[]>, chimera: boolean, integrationPenalty: number }}
 */
function resolve(sheet, lib, at = {}) {
  const s = /** @type {any} */ (sheet);
  const chimera = isChimera(s.ancestry);
  /** @type {Record<string, { label: string, value: number }[]>} */
  const breakdown = Object.fromEntries(STAT_IDS.map(id => [id, [{ label: 'Baseline', value: BASELINE }]]));
  const stats = Object.fromEntries(STAT_IDS.map(id => [id, BASELINE]));

  const add = (/** @type {string} */ label, /** @type {Record<string, number>} */ m) => {
    for (const id of STAT_IDS) {
      const v = m[id];
      if (!v) continue;
      stats[id] = (stats[id] ?? 0) + v;
      (breakdown[id] ??= []).push({ label, value: round1(v) });
    }
  };

  let penalty = 0;
  if (!chimera) {
    add(s.ancestry.length > 1 ? 'Mixed ancestry' : (lib.races.get(s.ancestry[0].race)?.name || 'Race'), hybridMods(s.ancestry, lib.races));
  } else {
    const body = chimeraBodyMods(s.ancestry, lib.races);
    add('Chimera body', body);
    // Mental stats come from the soul. A soul with no race of its own (the usual reincarnation case) is human: +0.
    const soul = s.soul?.race ? lib.races.get(s.soul.race) : null;
    if (soul) add(`Soul (${soul.name})`, Object.fromEntries(SOUL_STATS.map(id => [id, soul.statMods[id] || 0])));
    const integration = Math.min(1, Math.max(0, at.integration ?? s.integration ?? 0));
    penalty = MAX_INTEGRATION_PENALTY * mismatch(s.ancestry) * (1 - integration);
    if (penalty > 0) {
      /** @type {Record<string, number>} */
      const minus = {};
      for (const id of Object.keys(REGION_WEIGHTS)) minus[id] = -(stats[id] ?? 0) * penalty;
      add('Integration (body not yet adapted)', minus);
    }
  }

  for (const o of s.overlays || []) {
    const ov = lib.overlays.get(o);
    if (!ov) throw new Error(`Unknown overlay "${o}".`);
    add(ov.name, mods(ov.statMods));
  }
  add('Author adjustments', mods(s.statsBase));

  for (const [id, v] of Object.entries(at.ledger || {})) {
    if (!STAT_IDS.includes(/** @type {any} */ (id))) continue;
    (breakdown[id] ??= []).push({ label: 'Set by the story (ledger)', value: v });
    stats[id] = v;
  }
  for (const id of STAT_IDS) stats[id] = Math.max(0, round1(stats[id] ?? 0));
  return { stats, breakdown, chimera, integrationPenalty: round1(penalty * 100) / 100 };
}

/** The stat block body (ADR 042 format) for a resolved character. */
function statBlock(/** @type {string} */ name, /** @type {Record<string, number>} */ stats, /** @type {string[]} */ extra = []) {
  const full = { STR: 'Strength', AGI: 'Agility', VIT: 'Vitality', INT: 'Intelligence', WIS: 'Wisdom', PER: 'Perception', CHA: 'Charisma', MAN: 'Mana' };
  return ['[Status]', `Name: ${name}`, '---', ...STAT_IDS.map(id => `${/** @type {any} */ (full)[id]}: ${stats[id]}`), ...(extra.length ? ['---', ...extra] : [])].join('\n');
}

module.exports = { BASELINE, REGION_WEIGHTS, SOUL_STATS, MAX_INTEGRATION_PENALTY, hybridMods, chimeraBodyMods, isChimera, mismatch, sourceOf, resolve, statBlock };
