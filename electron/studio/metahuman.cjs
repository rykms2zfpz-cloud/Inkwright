// Character sheet → MetaHuman values (M15 PR 14, ADR 050). Pure: Inkwright works the values out and Studio only sets
// them, so the mapping is tested here without Unreal.
// - Body: the base race's preset for the sex (constraint targets in cm, real MetaHuman names), scaled to the sheet's
//   height and weight; the sheet's own body.metahuman values win. Muscle and body fat (0..1 on the sheet) become
//   MetaHuman's Muscularity and Fat (about -2.7..2.7, 0 = average); the sex sets Masculine/Feminine.
// - Skin and eyes: the sheet's look.skin / look.eyes word (or the race's first one) → a palette position from
//   resources/studio/metahuman-colours.json. Words MetaHuman cannot paint are reported, and eyes get a tint.
// - Coverage: the base clothing layer (MetaHuman's top underwear) is always on (HANDOFF-BUILDERS Part 0).
const { METAHUMAN_BODY } = require('../builders/schemas.cjs');

/** @type {{ skin: Record<string, { u: number, v: number, out?: boolean, rgb: string }> & { fair: { u: number, v: number, rgb: string } }, eyes: Record<string, { u: number, v: number, out?: boolean, rgb: string }> }} */
const COLOURS = require('../../resources/studio/metahuman-colours.json');

// Spike day 2 (ADR 050): 0.25 body fat and 0.35 muscle are MetaHuman's average; one step of the sheet's 0..1 scale is
// this many MetaHuman units. Tuned by eye in Studio.
const FAT_AVG = 0.25, FAT_STEP = 8;
const MUSCLE_AVG = 0.35, MUSCLE_STEP = 6;
const SEX_AXIS = { female: 1.5, male: -1.5 };
const LENGTHS = new Set(['Height', 'Inseam', 'Upper Arm Length', 'Lower Arm Length', 'Across Shoulder', 'Neck Length', 'Rise', 'Neck to Waist', 'Shoulder Height', 'Front Interscye Length', 'Shoulder to Apex', 'Bust Span']);

const round = (/** @type {number} */ x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
const clamp = (/** @type {number} */ x, /** @type {number} */ lo, /** @type {number} */ hi) => Math.min(hi, Math.max(lo, x));

/** The ancestry entry with the largest share (the Cast view's base body). @param {any} sheet */
function baseRace(sheet) {
  const a = Array.isArray(sheet.ancestry) ? sheet.ancestry : [];
  let best = a[0];
  for (const x of a) if ((x.share || 0) > (best.share || 0)) best = x;
  return best?.race || null;
}

/**
 * Body constraint targets by real MetaHuman name. @param {any} sheet @param {any} race (template, or null)
 * @returns {Record<string, number>}
 */
function bodyConstraints(sheet, race) {
  const body = sheet.body || {};
  const preset = race?.presets?.[sheet.sex === 'male' ? 'male' : 'female'] || null;
  /** @type {Record<string, number>} */ const out = {};
  if (preset) {
    const hr = body.heightCm && preset.heightCm ? body.heightCm / preset.heightCm : 1;
    const wr = body.weightKg && preset.weightKg ? body.weightKg / preset.weightKg : hr ** 3;
    // A taller body scales every length; circumferences follow the weight for that height (∝ √(weight / height)).
    for (const [k, v] of Object.entries(/** @type {Record<string, number>} */ (preset.metahuman || {})))
      out[k] = round(k === 'Height' ? (body.heightCm || v) : LENGTHS.has(k) ? v * hr : v * Math.sqrt(wr / hr), 1);
  } else if (body.heightCm) out.Height = body.heightCm;
  const muscle = body.muscle ?? preset?.muscle, fat = body.bodyFat ?? preset?.bodyFat;
  if (typeof muscle === 'number') out.Muscularity = round(clamp((muscle - MUSCLE_AVG) * MUSCLE_STEP, -2.3, 2.3));
  if (typeof fat === 'number') out.Fat = round(clamp((fat - FAT_AVG) * FAT_STEP, -2.7, 2.7));
  const axis = /** @type {Record<string, number>} */ (SEX_AXIS)[sheet.sex];
  if (axis !== undefined) out['Masculine/Feminine'] = axis;
  for (const [k, v] of Object.entries(/** @type {Record<string, number>} */ (body.metahuman || {})))
    if (METAHUMAN_BODY.includes(k) && typeof v === 'number') out[k] = v;
  return out;
}

/** sRGB hex → linear 0..1, brightest channel 1 (an iris tint). @param {string} hex */
function tintOf(hex) {
  const c = /** @type {[number, number, number]} */ ([1, 3, 5].map(i => { const s = parseInt(hex.slice(i, i + 2), 16) / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }));
  const m = Math.max(...c, 1e-6);
  return { r: round(c[0] / m, 3), g: round(c[1] / m, 3), b: round(c[2] / m, 3) };
}

/**
 * The colour word to use: the sheet's own, else the race's first that MetaHuman knows. @param {string | undefined} own
 * @param {string[] | undefined} raceWords @param {Record<string, unknown>} known
 */
function pickWord(own, raceWords, known) {
  const w = String(own || '').trim().toLowerCase();
  if (w) return w;
  return (raceWords || []).map(x => x.toLowerCase()).find(x => x in known) || '';
}

/**
 * Everything Studio sets for one character. @param {any} sheet @param {{ races: Map<string, any> }} lib
 * @returns {{ constraints: Record<string, number>, skin: { u: number, v: number } | null, tint: string | null, iris: { u: number, v: number, tint?: { r: number, g: number, b: number } } | null,
 *   coverage: true, notes: string[] }}
 */
function toMetaHuman(sheet, lib) {
  const id = baseRace(sheet);
  const race = id ? lib.races.get(id) ?? null : null;
  /** @type {string[]} */ const notes = [];
  if (id && !race) notes.push(`The race "${id}" is not in the library, so the body is MetaHuman's average.`);
  if (race?.render?.metahuman === 'custom-body' || race?.render?.metahuman === 'not-supported')
    notes.push(`${race.name} bodies are not humanoid enough for MetaHuman alone; Studio shows the nearest humanoid body.`);
  const look = sheet.look || {};

  const skinWord = pickWord(look.skin, race?.look?.skin, COLOURS.skin);
  const s = skinWord ? COLOURS.skin[skinWord] : undefined;
  if (skinWord && !s) notes.push(`Skin "${skinWord}" is not a colour Studio knows yet; it keeps the default tone.`);

  const eyeWord = pickWord(look.eyes, race?.look?.eyes, COLOURS.eyes);
  const e = eyeWord ? COLOURS.eyes[eyeWord] : undefined;
  if (eyeWord && !e) notes.push(`Eyes "${eyeWord}" are not a colour Studio knows yet; they keep the default.`);

  return {
    constraints: bodyConstraints(sheet, race),
    // Green, blue, grey …: a pale tone, which Studio tints (skin_tint.py; ADR 105)
    skin: s ? (s.out ? { u: COLOURS.skin.fair.u, v: COLOURS.skin.fair.v } : { u: s.u, v: s.v }) : null,
    tint: s?.out && s.rgb ? s.rgb : null,
    iris: e ? { u: e.u, v: e.v, ...(e.out && e.rgb ? { tint: tintOf(e.rgb) } : {}) } : null,
    coverage: true,
    notes,
  };
}

// M15 step 15: the parts Studio builds now (static models from studio/Content/Python/make_parts.py, placed by
// studio/Content/Python/parts_stage.py). Keep the two lists the same.
const STUDIO_PARTS = new Set(['ram-horns', 'bull-horns', 'demon-horns', 'dragon-horns', 'oni-horns', 'antlers', 'unicorn-horn',
  'halo', 'mushroom-cap', 'tusks', 'claws', 'fins', 'visible-core',
  'long-elf-ears', 'short-elf-ears', 'goblin-ears', 'cat-ears', 'wolf-ears', 'fox-ears', 'rabbit-ears', 'round-beast-ears',
  'dog-ears', 'deer-ears', 'bat-ears', 'fin-ears',
  'cat-tail', 'tiger-tail', 'lion-tail', 'monkey-tail', 'mouse-tail', 'wolf-tail', 'dog-tail', 'fox-tail', 'horse-tail',
  'bear-tail', 'deer-tail', 'rabbit-tail', 'demon-tail', 'lizard-tail', 'dragon-tail', 'fox-tails-multiple',
  'bat-wings', 'dragon-wings', 'feathered-wings', 'angelic-wings', 'insect-wings',
  // 15d: drawn over the skin (studio/Content/Python/skin_layers.py) and eye discs
  'partial-scales', 'full-scales', 'bark-skin', 'stone-skin', 'crystal-skin', 'rune-seams', 'graft-seams',
  'glowing-markings', 'gills', 'water-body', 'slime-body', 'mechanical-joints', 'slit-pupils', 'glowing-eyes',
  // 15f: lower bodies in place of the legs (studio/Content/Python/body_cut.py) and feet
  'fish-tail', 'snake-body', 'horse-body', 'spider-body', 'hooves', 'talons', 'root-feet', 'arm-wings', 'digitigrade-legs',
  'full-fur', 'feathers', 'muzzle', 'beak', 'whiskers', 'mandibles', 'antennae', 'compound-eyes', 'extra-eyes', 'fangs', 'leaf-hair', 'extra-arms', 'flame-hair',
  'elemental-aura']);

// The body region a part slot belongs to (chimeras: a part comes from the race that supplies its region).
const SLOT_REGION = /** @type {Record<string, string>} */ ({
  ears: 'ears', horns: 'horns', tail: 'tail', wings: 'wings', skin: 'skin', fur: 'skin', glow: 'skin', hair: 'head',
  head: 'head', eyes: 'eyes', teeth: 'face', hands: 'hands', feet: 'feet', legs: 'legs', 'lower-body': 'legs',
  arms: 'arms', back: 'torso', extra: 'torso',
});

// Fur colour by hair word (animal ears take the hair colour). Words not here: the skin colour.
const FUR = /** @type {Record<string, string>} */ ({
  black: '#1c1816', 'jet black': '#121010', brown: '#5a3a24', 'dark brown': '#3a2618', 'stringy brown': '#4e3626',
  'chestnut': '#6a3a20', auburn: '#7a3420', red: '#8a3218', ginger: '#b0582a', orange: '#c0642a', copper: '#a0522d',
  blond: '#c8a868', blonde: '#c8a868', 'platinum blond': '#e0d4b4', gold: '#c89a48', golden: '#c89a48', tawny: '#a8783c',
  sandy: '#b89a6a', cream: '#e6dcc4', white: '#eeeae4', silver: '#c4c4c8', grey: '#8a8886', 'ash grey': '#9a9692',
  tabby: '#7a6248', calico: '#a8784a', spotted: '#9a7a50', striped: '#a0683a',
});

const MARK = '#7fd0ff', RUNES = '#ffc860';
/** The elemental aura's colour, by race (others: their marking colour). */
const AURA = { 'ember-kin': '#ff6a10', 'tide-kin': '#2a9cff', 'stone-kin': '#d89a3a', 'wind-kin': '#c8f0ff' };

/**
 * Colours for fantasy parts: skin parts take the skin word's colour, furred ones the hair word's (else the skin's),
 * glowing eyes the eye word's; marks (glowing markings, rune seams) the markings' colour, else rune gold.
 * @param {any} sheet @param {any} race @param {{ parts?: Map<string, any> }} [lib] @returns {{ skin: string, fur: string, eyes: string, mark: string, aura: string }}
 */
function tonesOf(sheet, race, lib) {
  const look = sheet.look || {};
  const skinWord = pickWord(look.skin, race?.look?.skin, COLOURS.skin);
  const skin = COLOURS.skin[skinWord]?.rgb ?? '#c8a088';
  const hairWord = pickWord(look.hair, race?.look?.hair, FUR);
  const eyeWord = pickWord(look.eyes, race?.look?.eyes, COLOURS.eyes);
  const parts = lib ? partsOf(sheet, /** @type {any} */ (lib)).parts : [];
  const mark = parts.includes('glowing-markings') ? String(lib?.parts?.get('glowing-markings')?.params?.colour || MARK) : RUNES;
  const aura = /** @type {Record<string, string>} */ (AURA)[race?.id] ?? mark;
  return { skin, fur: FUR[hairWord] ?? skin, eyes: COLOURS.eyes[eyeWord]?.rgb ?? '#e8d070', mark, aura };
}

/**
 * The parts a character has: each race's parts for the body regions it supplies (a hybrid without regions: the base
 * race's), then the overlays' parts, then the sheet's own parts, which replace race parts in the same slot.
 * @param {any} sheet @param {{ races: Map<string, any>, overlays?: Map<string, any>, parts?: Map<string, any> }} lib
 * @returns {{ parts: string[], studio: string[], later: string[] }}
 */
function partsOf(sheet, lib) {
  const P = lib.parts ?? new Map(), O = lib.overlays ?? new Map();
  const anc = Array.isArray(sheet.ancestry) ? sheet.ancestry : [];
  const base = baseRace(sheet);
  const chimera = anc.some((/** @type {any} */ a) => (a.regions || []).length);
  /** @param {string} region */
  const supplier = region => anc.find((/** @type {any} */ a) => (a.regions || []).includes(region))?.race ?? base;
  /** @type {string[]} */ const out = [];
  for (const a of anc) {
    if (!chimera && a.race !== base) continue;
    for (const pid of lib.races.get(a.race)?.parts ?? []) {
      const slot = P.get(pid)?.slot;
      if (!chimera || supplier(SLOT_REGION[slot] ?? 'torso') === a.race) out.push(pid);
    }
  }
  const removed = new Set();
  for (const oid of sheet.overlays || []) {
    const o = O.get(oid);
    if (!o) continue;
    out.push(...o.partsAdd);
    for (const pid of o.partsRemove) removed.add(pid);
  }
  const own = (sheet.parts || []).filter((/** @type {string} */ pid) => P.has(pid));
  const ownSlots = new Set(own.map((/** @type {string} */ pid) => P.get(pid).slot));
  const parts = [...new Set([...out.filter(pid => !removed.has(pid) && !ownSlots.has(P.get(pid)?.slot)), ...own])];
  return { parts, studio: parts.filter(p => STUDIO_PARTS.has(p)), later: parts.filter(p => !STUDIO_PARTS.has(p)) };
}

module.exports = { SLOT_REGION, toMetaHuman, bodyConstraints, baseRace, pickWord, tintOf, partsOf, tonesOf, FUR, COLOURS, FAT_AVG, FAT_STEP, MUSCLE_AVG, MUSCLE_STEP, STUDIO_PARTS };
