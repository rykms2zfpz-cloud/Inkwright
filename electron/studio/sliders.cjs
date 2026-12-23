// Body sliders moved in MetaHuman Creator → the character sheet (step 5.4, ADR 095). The other direction is
// electron/studio/metahuman.cjs. Pure, so it is tested without Unreal; link.cjs asks Studio and saves.
const { bodyConstraints, FAT_AVG, FAT_STEP, MUSCLE_AVG, MUSCLE_STEP } = require('./metahuman.cjs');
const { METAHUMAN_BODY } = require('../builders/schemas.cjs');

const near = (/** @type {number | undefined} */ a, /** @type {number} */ b) => typeof a === 'number' && Math.abs(a - b) <= 0.05;
const share = (/** @type {number} */ v, /** @type {number} */ avg, /** @type {number} */ step) => Math.round(Math.min(1, Math.max(0, v / step + avg)) * 1000) / 1000;

/**
 * The sheet with the moved sliders. Height, muscle and body fat become the sheet's own height, muscle and fat; every other slider is kept as an exact
 * value (`body.metahuman`). The sheet works out other measurements from its height, so those are pinned to what Studio shows: a sent character looks
 * the way the author left it.
 * @param {any} sheet @param {any} race its base race's template, or null
 * @param {Record<string, number>} changes the sliders moved @param {Record<string, number>} [values] every slider in use, after the change
 * @returns {any} the same sheet object when nothing Inkwright knows has changed
 */
function applySliders(sheet, race, changes, values = changes) {
  const known = (/** @type {Record<string, unknown>} */ o) => /** @type {Record<string, number>} */ (Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => METAHUMAN_BODY.includes(k) && Number.isFinite(v))));
  const moved = known(changes), now = { ...known(values), ...moved }, before = bodyConstraints(sheet, race);
  if (!Object.keys(moved).length) return sheet;
  const body = { ...(sheet.body || {}) }, own = { ...(body.metahuman || {}) };
  for (const k of Object.keys(moved)) delete own[k];
  if (moved.Height !== undefined && moved.Height > 0) body.heightCm = Math.round(moved.Height * 10) / 10;
  if (moved.Muscularity !== undefined) body.muscle = share(moved.Muscularity, MUSCLE_AVG, MUSCLE_STEP);
  if (moved.Fat !== undefined) body.bodyFat = share(moved.Fat, FAT_AVG, FAT_STEP);
  const after = bodyConstraints({ ...sheet, body: { ...body, metahuman: own } }, race);
  for (const [k, v] of Object.entries(now)) if ((k in moved || !near(before[k], after[k] ?? NaN)) && !near(after[k], v)) own[k] = v;
  if (Object.keys(own).length || body.metahuman) body.metahuman = own;
  return { ...sheet, body };
}

module.exports = { applySliders };
