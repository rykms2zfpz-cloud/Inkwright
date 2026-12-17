// The template library (ADR 049): shipped JSON in resources/templates/, validated by kind, cross-checked (a race's
// traits, parts, habitats and affinities must exist; a skill's rank must belong to its power system), and copied into
// a novel when the author applies one. The copy is the author's: shipped files are never edited at run time.
const fs = require('node:fs');
const path = require('node:path');
const { TEMPLATE_KINDS } = require('./schemas.cjs');

const DEFAULT_DIR = path.join(__dirname, '..', '..', 'resources', 'templates');

/**
 * Reads and validates every *.json in the folder (skills in skills/). Throws one readable error listing every
 * problem, so a broken template never half-loads.
 * @param {string} [dir]
 */
function loadAll(dir = DEFAULT_DIR) {
  /** @type {string[]} */
  const problems = [];
  /** @type {any[]} */
  const files = [];
  const walk = (/** @type {string} */ d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.json')) files.push(p);
    }
  };
  walk(dir);
  /** @type {Record<string, any[]>} */
  const byKind = {};
  for (const f of files.sort()) {
    let raw;
    try { raw = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { problems.push(`${path.relative(dir, f)}: not valid JSON (${/** @type {Error} */ (e).message})`); continue; }
    const schema = /** @type {any} */ (TEMPLATE_KINDS)[raw?.kind];
    if (!schema) { problems.push(`${path.relative(dir, f)}: unknown kind "${raw?.kind}"`); continue; }
    const r = schema.safeParse(raw);
    if (!r.success) {
      for (const i of r.error.issues.slice(0, 20)) problems.push(`${path.relative(dir, f)}: ${i.path.join('.')}: ${i.message}`);
      continue;
    }
    (byKind[raw.kind] ||= []).push({ file: path.relative(dir, f), data: r.data });
  }
  if (problems.length) throw new Error(`Template library has ${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  return index(byKind);
}

/** Builds id maps and cross-checks references. @param {Record<string, { file: string, data: any }[]>} byKind */
function index(byKind) {
  const one = (/** @type {string} */ k) => (byKind[k] || []).map(x => x.data);
  /** @type {(items: any[], label: string) => Map<string, any>} */
  const map = (items, label) => {
    const m = new Map();
    for (const it of items) {
      if (m.has(it.id)) dupes.push(`${label} "${it.id}" is defined twice`);
      m.set(it.id, it);
    }
    return m;
  };
  /** @type {string[]} */
  const dupes = [];
  const lib = {
    stats: one('stats')[0],
    traits: map(one('traits').flatMap(f => f.traits), 'trait'),
    parts: map(one('parts').flatMap(f => f.parts), 'part'),
    organs: map(one('anatomy').flatMap(f => f.organs), 'organ'),
    skeletons: map(one('anatomy').flatMap(f => f.skeletons), 'skeleton'),
    manaLayouts: map(one('anatomy').flatMap(f => f.manaLayouts), 'mana layout'),
    races: map(one('races').flatMap(f => f.races), 'race'),
    overlays: map(one('races').flatMap(f => f.overlays), 'overlay'),
    powerSystems: map(one('power-systems').flatMap(f => f.systems), 'power system'),
    /** @type {Map<string, any[]>} system id → skills */
    skills: new Map(one('skills').map(f => [f.system, f.skills])),
    laws: map(one('laws').flatMap(f => f.laws), 'law'),
    lawPresets: map(one('laws').flatMap(f => f.presets), 'law preset'),
    cosmologies: map(one('cosmologies').flatMap(f => f.cosmologies), 'cosmology'),
    biomes: map(one('space').flatMap(f => f.biomes), 'biome'),
    celestial: map(one('space').flatMap(f => f.celestial), 'celestial type'),
    energyDensity: one('space').flatMap(f => f.energyDensity),
    settlements: map(one('population').flatMap(f => f.settlements), 'settlement tier'),
    polities: map(one('population').flatMap(f => f.polities), 'polity'),
    organizations: map(one('population').flatMap(f => f.organizations), 'organization'),
    relations: map(one('population').flatMap(f => f.relations), 'relation'),
    hooks: map(one('hooks').flatMap(f => f.hooks), 'hook'),
    outfits: map(one('outfits').flatMap(f => f.outfits), 'outfit'),
    psychology: map(one('psychology').flatMap(f => f.items), 'psychology item'),
    psychRules: {
      cues: map(one('psych-rules').flatMap(f => f.cues), 'psychology cue'),
      rules: map(one('psych-rules').flatMap(f => f.rules), 'psychology rule'),
    },
    psychPresets: map(one('psych-presets').flatMap(f => f.presets), 'psychology preset'),
  };
  const problems = [...dupes, ...crossCheck(lib)];
  if (problems.length) throw new Error(`Template library has ${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  return lib;
}

/**
 * Psychology (ADR 059): dimensions say what their low and high ends look like; typical leanings name dimensions;
 * fiction types name real analogues that exist and are real; research items cite a source; checks only use psych
 * facts. @param {Map<string, any>} psy @returns {string[]}
 */
function psychCheck(psy) {
  /** @type {string[]} */
  const out = [];
  /** @param {any} c @returns {string[]} */
  const facts = c => (c.all || c.any) ? (c.all || c.any).flatMap(facts) : c.not ? facts(c.not) : [c.fact];
  for (const p of psy.values()) {
    const w = `psychology ${p.id}`;
    if (p.kind === 'dimension' && (!p.low || !p.high)) out.push(`${w}: a dimension needs low and high`);
    for (const d of p.dims) if (psy.get(d.dim)?.kind !== 'dimension') out.push(`${w}: unknown dimension "${d.dim}"`);
    for (const a of p.realAnalogues) { const r = psy.get(a); if (!r) out.push(`${w}: unknown real analogue "${a}"`); else if (r.kind === 'fiction') out.push(`${w}: real analogue "${a}" is itself fiction`); }
    if (p.kind === 'fiction' && (p.realism !== 'fiction' || !p.realAnalogues.length)) out.push(`${w}: a fiction type is realism "fiction" and names its real analogues`);
    if (p.kind !== 'fiction' && p.realism === 'fiction') out.push(`${w}: only fiction types have realism "fiction"`);
    if (p.evidence === 'research' && !p.sources.length) out.push(`${w}: research needs a source`);
    for (const c of p.conflicts) for (const f of facts(c.when)) if (!/^(psych\.|age$|cause$)/.test(f)) out.push(`${w}: a check may only use psych facts, age and cause, not "${f}"`);
  }
  return out;
}

/**
 * Cross-item psychology rules (B3): facts are psych facts only, every id a rule names in `psych.ids` exists, every cue
 * it names exists, and every cue pattern is a working regular expression.
 * @param {{ cues: Map<string, any>, rules: Map<string, any> }} pr @param {Map<string, any>} psy @returns {string[]}
 */
function psychRulesCheck(pr, psy) {
  /** @type {string[]} */
  const out = [];
  /** @param {any} c @returns {any[]} */
  const leaves = c => (c.all || c.any) ? (c.all || c.any).flatMap(leaves) : c.not ? leaves(c.not) : [c];
  const vals = (/** @type {any} */ v) => (Array.isArray(v) ? v : [v]);
  for (const c of pr.cues.values()) for (const p of c.patterns) { try { new RegExp(p, 'i'); } catch { out.push(`psychology cue ${c.id}: "${p}" is not a valid pattern`); } }
  for (const r of pr.rules.values()) {
    const w = `psychology rule ${r.id}`;
    for (const l of leaves(r.when)) {
      if (!/^(psych\.|age$|cause$)/.test(l.fact)) out.push(`${w}: a check may only use psych facts, age and cause, not "${l.fact}"`);
      if (l.fact === 'psych.ids') for (const v of vals(l.value)) if (!psy.has(v)) out.push(`${w}: unknown psychology item "${v}"`);
      if (l.fact === 'psych.cues') for (const v of vals(l.value)) if (!pr.cues.has(v)) out.push(`${w}: unknown cue "${v}"`);
      if (l.fact.startsWith('psych.dims.') && psy.get(l.fact.slice(11))?.kind !== 'dimension') out.push(`${w}: unknown dimension "${l.fact.slice(11)}"`);
    }
  }
  return out;
}

/** Every reference between templates must resolve. @param {any} lib @returns {string[]} */
function crossCheck(lib) {
  /** @type {string[]} */
  const out = [];
  const allAffinities = new Set([...lib.powerSystems.values()].flatMap(s => s.affinities.map((/** @type {any} */ a) => a.id)));
  const need = (/** @type {Map<string, any>} */ m, /** @type {string} */ id, /** @type {string} */ where, /** @type {string} */ what) => {
    if (!m.has(id)) out.push(`${where}: unknown ${what} "${id}"`);
  };
  for (const r of lib.races.values()) {
    const w = `race ${r.id}`;
    for (const t of r.traits) { need(lib.traits, t, w, 'trait'); if (lib.traits.get(t)?.kind === 'handicap') out.push(`${w}: "${t}" is a handicap, list it under handicaps`); }
    for (const t of r.handicaps) { need(lib.traits, t, w, 'handicap'); if (lib.traits.get(t)?.kind === 'trait') out.push(`${w}: "${t}" is a trait, list it under traits`); }
    for (const p of r.parts) need(lib.parts, p, w, 'part');
    for (const h of r.habitats) need(lib.biomes, h, w, 'biome');
    for (const a of r.affinities) if (!allAffinities.has(a)) out.push(`${w}: unknown affinity "${a}"`);
    need(lib.skeletons, r.anatomy.skeleton, w, 'skeleton');
    for (const o of r.anatomy.organs) need(lib.organs, o.id, w, 'organ');
    if (r.anatomy.manaLayout) need(lib.manaLayouts, r.anatomy.manaLayout, w, 'mana layout');
    if (r.lifespan.adultAt > r.lifespan.typical || r.lifespan.typical > r.lifespan.max) out.push(`${w}: lifespan must be adultAt ≤ typical ≤ max`);
  }
  for (const o of lib.overlays.values()) {
    const w = `overlay ${o.id}`;
    for (const t of [...o.traits, ...o.handicaps]) need(lib.traits, t, w, 'trait');
    for (const p of [...o.partsAdd, ...o.partsRemove]) need(lib.parts, p, w, 'part');
    for (const g of o.organs) need(lib.organs, g.id, w, 'organ');
    if (Array.isArray(o.appliesTo)) for (const r of o.appliesTo) need(lib.races, r, w, 'race');
  }
  for (const t of lib.traits.values()) for (const c of t.conflictsWith) need(lib.traits, c, `trait ${t.id}`, 'trait');
  out.push(...psychCheck(lib.psychology));
  if (lib.psychRules) out.push(...psychRulesCheck(lib.psychRules, lib.psychology));
  for (const p of lib.psychPresets?.values() || []) {
    for (const id of p.ids) { const it = lib.psychology.get(id); if (!it) out.push(`psychology preset ${p.id}: unknown psychology item "${id}"`); else if (it.kind === 'dimension') out.push(`psychology preset ${p.id}: "${id}" is a dimension, set it under dims`); }
    for (const d of Object.keys(p.dims)) if (lib.psychology.get(d)?.kind !== 'dimension') out.push(`psychology preset ${p.id}: unknown dimension "${d}"`);
  }
  for (const g of lib.organs.values()) for (const r of g.typicalFor) need(lib.races, r, `organ ${g.id}`, 'race');
  for (const s of lib.skeletons.values()) for (const r of s.typicalFor) need(lib.races, r, `skeleton ${s.id}`, 'race');
  for (const l of lib.manaLayouts.values()) {
    const w = `mana layout ${l.id}`;
    need(lib.powerSystems, l.powerSystem, w, 'power system');
    const nodes = new Set(l.nodes.map((/** @type {any} */ n) => n.id));
    for (const c of l.channels) for (const end of [c.from, c.to]) if (!nodes.has(end)) out.push(`${w}: channel ${c.id} ends at unknown node "${end}"`);
  }
  for (const s of lib.powerSystems.values()) {
    const w = `power system ${s.id}`;
    if (s.manaLayout) need(lib.manaLayouts, s.manaLayout, w, 'mana layout');
    for (const c of s.combinesWellWith) need(lib.powerSystems, c, w, 'power system');
    const orders = s.ranks.map((/** @type {any} */ r) => r.order);
    if (new Set(orders).size !== orders.length) out.push(`${w}: two ranks share an order number`);
    const aff = new Set(s.affinities.map((/** @type {any} */ a) => a.id));
    for (const a of s.affinities) for (const o of [...a.opposes, ...a.combines.map((/** @type {any} */ c) => c.with)]) if (!aff.has(o)) out.push(`${w}: affinity ${a.id} refers to unknown affinity "${o}"`);
    if (!lib.skills.has(s.id)) out.push(`${w}: has no skill library (resources/templates/skills/${s.id}.json)`);
  }
  for (const [sys, skills] of lib.skills) {
    const s = lib.powerSystems.get(sys);
    if (!s) { out.push(`skills/${sys}: unknown power system`); continue; }
    const ranks = new Set(s.ranks.map((/** @type {any} */ r) => r.id));
    const ids = new Set();
    for (const k of skills) {
      if (ids.has(k.id)) out.push(`skills/${sys}: skill "${k.id}" is defined twice`);
      ids.add(k.id);
    }
    for (const k of skills) {
      const w = `skills/${sys} ${k.id}`;
      if (!ranks.has(k.rank)) out.push(`${w}: rank "${k.rank}" is not a rank of ${sys}`);
      if (!s.skillTypes.includes(k.type)) out.push(`${w}: type "${k.type}" is not used by ${sys}`);
      for (const a of k.affinities) if (!allAffinities.has(a)) out.push(`${w}: unknown affinity "${a}"`);
      for (const p of k.prerequisites.skills) if (!ids.has(p)) out.push(`${w}: prerequisite skill "${p}" is not in this library`);
      for (const e of k.evolvesInto) if (!ids.has(e)) out.push(`${w}: evolves into unknown skill "${e}"`);
      for (const t of k.prerequisites.traits) need(lib.traits, t, w, 'trait');
    }
  }
  for (const p of lib.lawPresets.values()) for (const l of p.laws) need(lib.laws, l, `law preset ${p.id}`, 'law');
  for (const c of lib.cosmologies.values()) {
    const layers = new Set(c.layers.map((/** @type {any} */ l) => l.id));
    for (const l of c.layers) for (const law of l.laws) need(lib.laws, law, `cosmology ${c.id}`, 'law');
    for (const k of c.connections) for (const end of [k.from, k.to]) if (!layers.has(end)) out.push(`cosmology ${c.id}: connection to unknown layer "${end}"`);
    for (const ps of c.fitsPowerSystems) need(lib.powerSystems, ps, `cosmology ${c.id}`, 'power system');
  }
  for (const h of lib.hooks.values()) for (const ps of h.fitsPowerSystems) need(lib.powerSystems, ps, `hook ${h.id}`, 'power system');
  for (const r of lib.relations.values()) if (r.opposite) need(lib.relations, r.opposite, `relation ${r.id}`, 'relation');
  if (!lib.outfits.has('base-layer') || lib.outfits.get('base-layer').removable) out.push('outfits: a non-removable "base-layer" outfit must exist (coverage rule, 2026-12-15)');
  return out;
}

/**
 * A copy of one template for a novel: deep-cloned, stamped with where it came from, so the author's edits never touch
 * the shipped file and "reset to template" can find the original.
 * @param {any} item @param {string} kind
 */
function applyCopy(item, kind) {
  return { ...structuredClone(item), fromTemplate: { kind, id: item.id, appliedAt: new Date().toISOString() } };
}

/** Counts per category, for the library's index page and the test. @param {any} lib */
function summary(lib) {
  return {
    races: lib.races.size, overlays: lib.overlays.size, traits: [...lib.traits.values()].filter(t => t.kind === 'trait').length,
    handicaps: [...lib.traits.values()].filter(t => t.kind === 'handicap').length, parts: lib.parts.size, organs: lib.organs.size,
    skeletons: lib.skeletons.size, manaLayouts: lib.manaLayouts.size, powerSystems: lib.powerSystems.size,
    skills: [...lib.skills.values()].reduce((n, s) => n + s.length, 0), laws: lib.laws.size, lawPresets: lib.lawPresets.size,
    cosmologies: lib.cosmologies.size, biomes: lib.biomes.size, celestial: lib.celestial.size, settlements: lib.settlements.size,
    polities: lib.polities.size, organizations: lib.organizations.size, relations: lib.relations.size, hooks: lib.hooks.size,
    outfits: lib.outfits.size,
  };
}

module.exports = { DEFAULT_DIR, loadAll, index, crossCheck, applyCopy, summary };
