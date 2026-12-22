// "Fill from a description" (Builders M13 item 6, ADR 072): the author describes a character in their own words, the AI
// sorts it into the fields of the sheet, and this module turns the answer into checked changes. Nothing is applied here:
// the Cast view shows every change next to what is there now, and the author takes or leaves each one.
//
// The answer is never trusted: numbers are clamped, and a race, overlay, part or trait has to be in the library. What
// isn't is left out and named. The AI call comes in as `ask(o)` → parsed JSON, so tests replay recorded answers;
// `o.explicit` says that the text may only go to a model on this PC.
const { z } = require('zod');
const { BodyPreset } = require('./schemas.cjs');
const stats = require('./stats.cjs');
const minorGate = require('../ai/minorGate.cjs');

const PURPOSE = 'cast-from-description';
const MAX_TEXT = 6000;
const BUILDS = BodyPreset.shape.build.options;
const err = (/** @type {string} */ m, code = 'CAST') => Object.assign(new Error(m), { code });

const SYSTEM = `You sort a novelist's description of one character into the fields of a character sheet. Answer with JSON only.
Use only what the description says or clearly implies. Go through every field. One the description says nothing about is null, or an empty list; never invent, never fill in what is typical.
races, overlays, parts, traits: only ids from the lists in the message. A mix of races has a share for each (a half-elf: human 0.5, high-elf 0.5). parts only for body parts the race does not already have.
traits: at most 8, strengths and handicaps alike, only where the description really shows them.
skin, eyes, hair: a colour word or two, each only if the description gives the colour of that very thing (grey eyes say nothing about the skin). look: one to three plain sentences on what others see, in the description's own words. role: a few words.
Heights in cm, weights in kg. muscle and bodyFat from 0 to 1 (0.5 and 0.25 are average), null unless the description speaks of muscle or fat.`;

const str = { type: 'string' }, number = { type: 'number' }, strings = { type: 'array', items: str };
const PROPERTIES = {
  aliases: strings, role: str, age: number, sex: { type: 'string', enum: ['male', 'female', 'other'] },
  races: { type: 'array', items: { type: 'object', properties: { race: str, share: number }, required: ['race', 'share'] } },
  overlays: strings, heightCm: number, weightKg: number, build: { type: 'string', enum: BUILDS }, muscle: number, bodyFat: number,
  skin: str, eyes: str, hair: str, look: str, parts: strings, traits: strings,
};
/** Every field is required and may be null: a model on this PC leaves most optional fields out, even those it was told. */
const SCHEMA = {
  type: 'object', required: Object.keys(PROPERTIES),
  properties: Object.fromEntries(Object.entries(PROPERTIES).map(([k, v]) => [k, v.type === 'array' ? v : { anyOf: [v, { type: 'null' }] }])),
};

const words = (/** @type {number} */ max) => z.string().transform(t => t.replace(/\s+/g, ' ').trim().slice(0, max)).pipe(z.string().min(1));
/** A number, also written as "183 cm". */
const num = z.union([z.number(), z.string().regex(/^\D{0,8}\d/).transform(t => parseFloat(/** @type {any} */ (t.match(/-?\d+(?:\.\d+)?/))[0]))]).pipe(z.number().finite());
const share = num.transform(n => Math.min(1, Math.max(0, Math.round(n * 100) / 100)));
const lines = z.array(z.string().trim().min(1)).max(60);
/** Each field on its own, so one bad field does not cost the others. */
const FIELDS = {
  aliases: lines, role: words(120), age: num.pipe(z.number().min(0).max(1e6)).transform(Math.round), sex: z.enum(['male', 'female', 'other']),
  races: z.array(z.object({ race: z.string(), share: num.catch(1) })).min(1).max(12), overlays: lines,
  heightCm: num.pipe(z.number().min(1).max(1e5)), weightKg: num.pipe(z.number().min(0.1).max(1e8)), build: BodyPreset.shape.build, muscle: share, bodyFat: share,
  skin: words(60), eyes: words(60), hair: words(60), look: words(900), parts: lines, traits: lines,
};

const slug = (/** @type {string} */ t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** The library's id for what the AI wrote: the id itself, or the name. @param {Map<string, any>} m @param {string} t */
const idOf = (m, t) => (m.has(t) ? t : m.has(slug(t)) ? slug(t) : [...m.values()].find(x => x.name.toLowerCase() === t.trim().toLowerCase())?.id) ?? null;
const ids = (/** @type {Iterable<any>} */ xs) => [...xs].map(x => (slug(x.name) === x.id ? x.id : `${x.id} (${x.name})`)).join(', ');

/** @param {any} sheet @param {string} text @param {any} lib */
function prompt(sheet, text, lib) {
  const traits = [...lib.traits.values()];
  return `RACES: ${ids(lib.races.values())}
OVERLAYS (on top of a race): ${ids(lib.overlays.values())}
PARTS: ${ids(lib.parts.values())}
TRAITS: ${ids(traits.filter(t => t.kind === 'trait'))}
HANDICAPS (they go into "traits" too): ${ids(traits.filter(t => t.kind === 'handicap'))}

THE CHARACTER: ${sheet.name}
THE AUTHOR'S DESCRIPTION:
${text}`;
}

/**
 * The answer as changes to the sheet, and what was left out. Fields that already say the same are not listed.
 * @param {any} sheet @param {any} value @param {any} lib
 * @returns {{ changes: import('../../src/castDescribe.js').Change[], leftOut: string[] }}
 */
function changes(sheet, value, lib) {
  /** @type {import('../../src/castDescribe.js').Change[]} */
  const out = [];
  /** @type {string[]} */
  const leftOut = [];
  /** @type {Record<string, any>} */
  const a = {};
  const raw = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  for (const [k, field] of Object.entries(FIELDS)) {
    if (raw[k] == null || raw[k] === '') continue;
    const r = field.safeParse(raw[k]);
    if (r.success) a[k] = r.data;
    else if ((k === 'build' || k === 'sex') && typeof raw[k] === 'string') a[`bad:${k}`] = raw[k].slice(0, 40);
  }
  if (!Object.keys(a).some(k => !k.startsWith('bad:'))) throw err('The AI\'s answer had nothing that fits a character sheet. Try again, or say more about age, race, body and look.', 'CAST_ANSWER');
  const named = (/** @type {string} */ kind, /** @type {string} */ what) => { leftOut.push(`${kind} “${what.slice(0, 40)}”`); };
  const field = (/** @type {string} */ id, /** @type {string} */ title, /** @type {any} */ now, /** @type {any} */ next, /** @type {Record<string, any>} */ set, unit = '') => {
    if (next === undefined || String(now ?? '').toLowerCase() === String(next).toLowerCase()) return;
    out.push({ id, title, now: now == null || now === '' ? '' : `${now}${unit}`, next: `${next}${unit}`, set });
  };
  const adds = (/** @type {string} */ list, /** @type {string} */ title, /** @type {string} */ id, /** @type {string} */ name) => {
    if (!(sheet[list] || []).includes(id) && !out.some(c => c.id === `${list}:${id}`)) out.push({ id: `${list}:${id}`, title, now: '', next: name, add: { [list]: [id] } });
  };

  const known = new Set([sheet.name, ...(sheet.aliases || [])].map(x => String(x).toLowerCase()));
  const aliases = (a.aliases || []).filter((/** @type {string} */ x) => !known.has(x.toLowerCase())).slice(0, 8);
  if (aliases.length) out.push({ id: 'aliases', title: 'Aliases', now: (sheet.aliases || []).join(', '), next: `add ${aliases.join(', ')}`, add: { aliases } });
  field('role', 'Role in the story', sheet.role, a.role, { role: a.role });
  field('age', 'Age', sheet.age, a.age, { age: a.age });
  field('sex', 'Sex', sheet.sex === 'other' ? '' : sheet.sex, a.sex === 'other' && sheet.sex === 'other' ? undefined : a.sex, { sex: a.sex });

  // A chimera's races carry its body parts, which only the author can sort out: not touched
  if (a.races && !stats.isChimera(sheet.ancestry)) {
    /** @type {Map<string, number>} */
    const mix = new Map();
    for (const r of a.races) { const id = idOf(lib.races, r.race); if (id) mix.set(id, (mix.get(id) || 0) + Math.max(0, r.share)); else named('race', r.race); }
    const total = [...mix.values()].reduce((s, n) => s + n, 0);
    if (mix.size) {
      const ancestry = [...mix].map(([race, n]) => ({ race, share: Math.round((total ? n / total : 1 / mix.size) * 100) / 100, regions: [] }));
      const label = (/** @type {any[]} */ xs) => xs.map(x => `${lib.races.get(x.race)?.name || x.race}${xs.length > 1 ? ` ${Math.round(x.share * 100)}%` : ''}`).join(', ');
      field('races', 'Race', label(sheet.ancestry), label(ancestry), { ancestry });
    }
  }
  for (const t of a.overlays || []) { const id = idOf(lib.overlays, t); if (id) adds('overlays', 'Overlay', id, lib.overlays.get(id).name); else named('overlay', t); }
  const body = sheet.body || {}, look = sheet.look || {};
  field('heightCm', 'Height', body.heightCm, a.heightCm, { body: { heightCm: a.heightCm } }, ' cm');
  field('weightKg', 'Weight', body.weightKg, a.weightKg, { body: { weightKg: a.weightKg } }, ' kg');
  field('build', 'Build', body.build, a.build, { body: { build: a.build } });
  field('muscle', 'Muscle (0 to 1)', body.muscle, a.muscle, { body: { muscle: a.muscle } });
  field('bodyFat', 'Body fat (0 to 1)', body.bodyFat, a.bodyFat, { body: { bodyFat: a.bodyFat } });
  for (const [k, title] of [['skin', 'Skin'], ['eyes', 'Eyes'], ['hair', 'Hair']]) field(String(k), String(title), look[String(k)], a[String(k)], { look: { [String(k)]: a[String(k)] } });
  field('look', 'Look', look.description, a.look, { look: { description: a.look } });
  for (const t of a.parts || []) { const id = idOf(lib.parts, t); if (id) adds('parts', 'Body part', id, lib.parts.get(id).name); else named('body part', t); }
  if (a['bad:build']) named('build', a['bad:build']);
  if (a['bad:sex']) named('sex', a['bad:sex']);
  for (const t of a.traits || []) {
    const id = idOf(lib.traits, t);
    if (!id) { named('trait', t); continue; }
    const hard = lib.traits.get(id).kind === 'handicap';
    adds(hard ? 'handicaps' : 'traits', hard ? 'Handicap' : 'Trait', id, lib.traits.get(id).name);
  }
  return { changes: out, leftOut };
}

/** Sexual wording about anyone who is, or may be, under 18 is refused, by either AI. @param {string} text @param {(number | undefined)[]} ages */
function refuseMinor(text, ages) {
  if (!minorGate.isSexual(text)) return;
  if (ages.some(a => a != null && a < 18) || minorGate.scan(text).length) throw err('This description has sexual wording and signs of someone under 18. Inkwright does not work with it.', 'MINOR_GATE');
}

/**
 * @param {any} sheet the sheet being edited @param {string} text the author's description @param {any} lib the template library
 * @param {{ by: string, ask: (q: any) => Promise<any>, signal?: AbortSignal | undefined }} deps `by`: 'claude' or 'local'
 */
async function describe(sheet, text, lib, { by, ask, signal }) {
  const t = String(text || '').trim();
  if (!t) throw err('Describe the character first: age, race, body, look, whatever you know.');
  if (t.length > MAX_TEXT) throw err(`This description is too long (${t.length} characters; at most ${MAX_TEXT}). Keep what describes the character.`);
  refuseMinor(t, [sheet.age]);
  const explicit = minorGate.isSexual(t);
  if (by === 'claude' && explicit) throw err('This description has explicit wording, which never goes to Claude. Pick your local model for it, or leave that part out.', 'CLAUDE_BLOCKED');
  const value = await ask({ purpose: PURPOSE, system: SYSTEM, prompt: prompt(sheet, t, lib), schema: SCHEMA, explicit, signal });
  const r = changes(sheet, value, lib);
  refuseMinor(`${t}\n${value.look || ''}\n${value.role || ''}`, [sheet.age, r.changes.find(c => c.id === 'age')?.set?.age]);
  return r;
}

module.exports = { PURPOSE, SCHEMA, SYSTEM, describe, changes, prompt };
