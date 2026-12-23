'use strict';
// The figure in the Cast view (M15 item 17, ADR 110): what the built-in 3D view needs to know of a sheet. The body itself is
// built in the window (src/figure). Fails closed: only a character whose sheet says 18 or older is drawn.
const { baseRace, tonesOf, bodyConstraints } = require('./metahuman.cjs');

const clamp = (/** @type {number} */ x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const num = (/** @type {any[]} */ ...xs) => xs.find(x => typeof x === 'number' && Number.isFinite(x));

/** Hair colours as the eye sees them. Dyes and fur have their own in tonesOf. */
const HAIR = { black: '#17130f', brown: '#4a3020', blonde: '#c9a566', blond: '#c9a566', red: '#8a3a1c', auburn: '#6b2e1a', grey: '#8d8a86', gray: '#8d8a86', white: '#e8e4dc', silver: '#c8ccd2' };

/** How old a body looks, 0 (young) to 1: the last half of the race's usual life. @param {number} age @param {any} race */
function oldOf(age, race) {
  const life = num(race?.lifespan?.typical, 80);
  return clamp((age / life - 0.5) * 2);
}

/**
 * @param {any} sheet @param {any} lib
 * @returns {{ ok: false, why: string } | { ok: true, male: number, old: number, muscle: number, weight: number, heightCm: number,
 *   proportions: Record<string, number>, colours: { skin: string, eyes: string, hair: string }, hair: 'none' | 'short' | 'long', note: string }}
 */
function figureOf(sheet, lib) {
  const age = sheet?.age;
  if (typeof age !== 'number' || !Number.isFinite(age)) return { ok: false, why: 'Give the character an age to see a figure here. Only adults (18 or older) are drawn.' };
  if (age < 18) return { ok: false, why: 'No figure here. Only adults (18 or older) are drawn.' };
  const id = baseRace(sheet), race = id ? lib.races.get(id) ?? null : null;
  const preset = race?.presets?.[sheet.sex === 'male' ? 'male' : 'female'] || {};
  const body = sheet.body || {}, mh = { ...preset.makehuman, ...body.makehuman };
  const heightCm = num(body.heightCm, bodyConstraints(sheet, race).Height, 170);
  // The weight a body of this height would have by the race's preset, against the weight on the sheet
  const usual = preset.weightKg && preset.heightCm ? preset.weightKg * (heightCm / preset.heightCm) ** 3 : 0;
  const heavier = usual && num(body.weightKg) ? body.weightKg / usual - 1 : 0;
  const fatter = num(body.bodyFat) !== undefined && num(preset.bodyFat) !== undefined ? body.bodyFat - preset.bodyFat : 0;
  // MakeHuman draws fat as "heavy, with little muscle", so weight that muscle doesn't explain takes muscle away
  const muscle = num(body.muscle, mh['macrodetails-universal/Muscle'], 0.5), soft = Math.max(0, heavier - Math.max(0, muscle - num(preset.muscle, 0.5)) * 0.6);
  const parts = [...(race?.parts || []), ...(sheet.parts || [])].map(p => (typeof p === 'string' ? p : p?.id));
  const look = require('./hair.cjs').hairFor(sheet, race, parts), tones = tonesOf(sheet, race, lib);
  const words = `${sheet.look?.hair || ''} ${sheet.look?.description || ''}`.toLowerCase();
  const other = parts.filter(p => p && !/^(leaf|flame)-hair$/.test(p)).length > 0, shape = ['custom-body', 'not-supported'].includes(race?.render?.metahuman);
  const said = Object.keys(HAIR).find(w => new RegExp(`\\b${w}\\b`).test(words)) || Object.keys(HAIR).find(w => (race?.look?.hair || []).some((/** @type {string} */ x) => x.toLowerCase().includes(w)));
  return {
    ok: true, male: sheet.sex === 'male' ? 1 : sheet.sex === 'female' ? 0 : 0.5, old: oldOf(age, race), heightCm: clamp(heightCm, 30, 600),
    muscle: clamp(muscle - soft * 0.75 - Math.max(0, fatter) * 1.5),
    weight: clamp(num(mh['macrodetails-universal/Weight'], 0.5) + heavier * 0.8 + fatter * 0.8),
    proportions: Object.fromEntries(Object.entries({ ...preset.proportions, ...body.proportions }).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, clamp(v, 0.6, 1.6)])),
    colours: { skin: tones.skin, eyes: tones.eyes, hair: look?.dye || (said ? /** @type {any} */ (HAIR)[said] : HAIR.brown) },
    hair: !look?.slots?.Hair ? 'none' : /_L_|_M_/.test(look.slots.Hair) ? 'long' : 'short',
    note: shape ? `A ${race.name.toLowerCase()} is not built like a human. This shows the nearest human shape; Studio shows more.` : other ? 'Ears, horns, tails and other race parts show in Studio.' : '',
  };
}
module.exports = { figureOf, oldOf };
