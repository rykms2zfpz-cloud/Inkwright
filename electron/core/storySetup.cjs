// The Story Setup Wizard library (ADR 057): shipped JSON in resources/story-setup/, its own folder because the builder
// loader fails on kinds it does not know. Every file is validated, ids must be unique, and every link must resolve:
// builder ids (power systems, law presets, cosmologies), genre modules (M_* in workflow.md), catalog fields and lists
// the item seeds, and other library ids. One readable error lists every problem, so a broken file never half-loads.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { StoryItem, StoryItemsFile, StoryStepsFile, StoryRulesFile, STORY_FILE_KINDS } = require('../builders/schemas.cjs');
const catalog = require('./catalog.cjs');

const DEFAULT_DIR = path.join(__dirname, '..', '..', 'resources', 'story-setup');

/** @typedef {{ powerSystems: Set<string>, lawPresets: Set<string>, cosmologies: Set<string> }} BuilderIds */

/** Ids the library may link to, from the shipped builder templates and workflow.md. @returns {{ builders: BuilderIds, modules: Set<string> }} */
function defaultLinks() {
  const lib = require('../builders/templates.cjs').loadAll();
  const knowledge = require('./knowledge.cjs');
  return {
    builders: { powerSystems: new Set(lib.powerSystems.keys()), lawPresets: new Set(lib.lawPresets.keys()), cosmologies: new Set(lib.cosmologies.keys()) },
    modules: new Set(String(knowledge.genreModules()).match(/M_[a-z_]+/g) || []),
  };
}

/** JSON with sorted keys, so the hash ignores key order and line endings. @param {unknown} v @returns {string} */
function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canonical(/** @type {any} */ (v)[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

/**
 * @param {string} [dir]
 * @param {{ builders: BuilderIds, modules: Set<string> }} [links] defaults to the shipped builder library and workflow.md
 */
function load(dir = DEFAULT_DIR, links) {
  /** @type {string[]} */
  const problems = [];
  /** @type {any[]} */ const items = [];
  /** @type {any[]} */ const steps = [];
  /** @type {any[]} */ const rules = [];
  /** @type {Map<string, string>} id → file */
  const fileOf = new Map();
  /** @type {Record<string, unknown>} */
  const raw = {};
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort();
  for (const f of files) {
    let data;
    try { data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (e) { problems.push(`${f}: not valid JSON (${/** @type {Error} */ (e).message})`); continue; }
    raw[f] = data;
    const kind = data?.kind;
    const schema = kind === 'step' ? StoryStepsFile : kind === 'rule' ? StoryRulesFile : kind in STORY_FILE_KINDS ? StoryItemsFile : null;
    if (!schema) { problems.push(`${f}: unknown kind "${kind}"`); continue; }
    /** @type {any} the three file schemas differ; each item is checked below */
    const r = schema.safeParse(data);
    if (!r.success) {
      for (const i of r.error.issues.slice(0, 20)) {
        const id = typeof i.path[1] === 'number' ? data.items?.[i.path[1]]?.id : undefined;
        problems.push(`${f}: ${id ? `${id}: ` : ''}${i.path.join('.')}: ${i.message}`);
      }
      continue;
    }
    for (const it of r.data.items) {
      if (fileOf.has(it.id)) problems.push(`${f}: ${it.id}: id is already used in ${fileOf.get(it.id)}`);
      fileOf.set(it.id, f);
    }
    if (kind === 'step') steps.push(...r.data.items);
    else if (kind === 'rule') rules.push(...r.data.items);
    else {
      const allowed = /** @type {Record<string, string[]>} */ (STORY_FILE_KINDS)[kind] || [];
      for (const it of r.data.items) if (!allowed.includes(it.kind)) problems.push(`${f}: ${it.id}: ${/^[aeiou]/.test(it.kind) ? "an" : "a"} ${it.kind} does not belong in a "${kind}" file`);
      items.push(...r.data.items);
    }
  }
  if (!problems.length) problems.push(...crossCheck(items, steps, rules, fileOf, links || defaultLinks()));
  if (problems.length) throw new Error(`Story setup library has ${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  /** @type {Map<string, any>} */
  const byId = new Map(items.map(it => [it.id, it]));
  /** @type {Record<string, any[]>} */
  const byKind = {};
  for (const it of items) (byKind[it.kind] ||= []).push(it);
  steps.sort((a, b) => a.order - b.order);
  const hash = crypto.createHash('sha256').update(canonical(raw)).digest('hex');
  return { items, byId, byKind, steps, rules, hash };
}

/** Step slots whose key names a Blueprint field instead of a stored value (the renderer keeps the same list). */
const BP_FIELDS = ['romance.heat', 'romance.promise', 'cast.ages'];

/** Problems with one slot: options, labels and default must agree. @param {any} slot @param {string} where @param {string[]} out */
function checkSlot(slot, where, out) {
  const choice = slot.type === 'select' || slot.type === 'multiselect';
  if (choice && !slot.options?.length) out.push(`${where}: slot "${slot.key}" needs options`);
  if (slot.labels && slot.labels.length !== slot.options?.length) out.push(`${where}: slot "${slot.key}" needs one label per option`);
  const defaults = slot.default === undefined ? [] : Array.isArray(slot.default) ? slot.default : [String(slot.default)];
  if (choice) for (const d of defaults) if (!slot.options?.includes(d)) out.push(`${where}: slot "${slot.key}" default "${d}" is not one of its options`);
}

/**
 * @param {any[]} items @param {any[]} steps @param {any[]} rules @param {Map<string, string>} fileOf
 * @param {{ builders: BuilderIds, modules: Set<string> }} links @returns {string[]}
 */
function crossCheck(items, steps, rules, fileOf, links) {
  /** @type {string[]} */
  const out = [];
  const at = (/** @type {any} */ x) => `${fileOf.get(x.id)}: ${x.id}`;
  const ids = new Set(fileOf.keys());
  const stepIds = new Set(steps.map(s => s.id));
  const range = (/** @type {any} */ w, /** @type {string} */ what, /** @type {any} */ x) => {
    if (!w) return;
    if (w.min != null && w.max != null && w.min > w.max) out.push(`${at(x)}: ${what} min is larger than max`);
    if (w.typical != null && ((w.min != null && w.typical < w.min) || (w.max != null && w.typical > w.max))) out.push(`${at(x)}: ${what} typical is outside min–max`);
  };
  for (const x of [...items, ...rules]) if (x.evidence === 'research' && !x.sources.length) out.push(`${at(x)}: marked "research" but has no source`);
  for (const it of items) {
    const l = it.links;
    if (l) {
      for (const m of l.modules) if (!links.modules.has(m)) out.push(`${at(it)}: unknown genre module "${m}"`);
      if (l.lawPreset && !links.builders.lawPresets.has(l.lawPreset)) out.push(`${at(it)}: unknown law preset "${l.lawPreset}"`);
      for (const p of l.powerSystems) if (!links.builders.powerSystems.has(p)) out.push(`${at(it)}: unknown power system "${p}"`);
      for (const c of l.cosmologies) if (!links.builders.cosmologies.has(c)) out.push(`${at(it)}: unknown cosmology "${c}"`);
    }
    for (const ref of [...it.requires, ...it.excludes]) {
      if (!/^(tag|id):./.test(ref)) out.push(`${at(it)}: "${ref}" must start with "tag:" or "id:"`);
      else if (ref.startsWith('id:') && !ids.has(ref.slice(3))) out.push(`${at(it)}: refers to unknown id "${ref.slice(3)}"`);
    }
    for (const g of it.genres) if (!ids.has(g)) out.push(`${at(it)}: unknown genre "${g}"`);
    for (const s of it.seeds) if (!catalog.field(s.field)) out.push(`${at(it)}: seeds unknown catalog field "${s.field}"`);
    for (const s of it.listSeeds) {
      const list = catalog.list(s.list);
      if (!list) { out.push(`${at(it)}: seeds unknown catalog list "${s.list}"`); continue; }
      const keys = new Set(list.fields.map(f => f.key));
      for (const kv of s.fields) if (kv.key !== 'name' && !keys.has(kv.key)) out.push(`${at(it)}: list "${s.list}" has no field "${kv.key}"`);
    }
    range(it.words, 'words', it);
    if (it.kind === 'genre') {
      if (it.parent && !ids.has(it.parent)) out.push(`${at(it)}: unknown parent "${it.parent}"`);
      for (const s of it.steps) if (!stepIds.has(s)) out.push(`${at(it)}: unknown step "${s}"`);
    }
    if (it.kind === 'arc' && !(it.placement.from <= it.placement.typical && it.placement.typical <= it.placement.to)) out.push(`${at(it)}: placement must be from ≤ typical ≤ to`);
    if (it.kind === 'length') { range(it.settings, 'settings', it); range(it.arcs, 'arcs', it); range(it.wordsPerTier, 'wordsPerTier', it); }
  }
  for (const it of items) for (const slot of it.slots || []) checkSlot(slot, at(it), out);
  for (const st of steps) for (const slot of st.slots || []) {
    checkSlot(slot, `steps.json: ${st.id}`, out);
    if (slot.key.includes('.') && !BP_FIELDS.includes(slot.key)) out.push(`steps.json: ${st.id}: slot "${slot.key}" names no Blueprint field (use one of ${BP_FIELDS.join(', ')})`);
  }
  for (const r of rules) for (const s of r.suggest) if (!ids.has(s)) out.push(`${at(r)}: suggests unknown id "${s}"`);
  return out;
}

// ---------- the author's own templates (PR A16, ADR 058): shared by all novels, in <userData>/story-setup/ ----------
// The decisions (the Blueprint) stay per novel; a template is only the starting point the author can pick again.
const USER_FILE = path.join('story-setup', 'templates.json');
/** Kinds an author can save as their own template: the cards with editable parts. */
const USER_KINDS = ['system', 'ladder', 'universe'];

/**
 * The author's own templates from `<userData>/story-setup/templates.json`. A damaged file is moved aside (never
 * deleted); an invalid entry is skipped and reported. @param {string} userData @returns {{ items: any[], problems: string[] }}
 */
function loadUser(userData) {
  const file = path.join(userData, USER_FILE);
  if (!fs.existsSync(file)) return { items: [], problems: [] };
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {
    const aside = `${file}.corrupt-${new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '')}`;
    fs.renameSync(file, aside);
    return { items: [], problems: [`Your templates file was damaged. It was moved aside to ${path.basename(aside)} and nothing was deleted.`] };
  }
  /** @type {any[]} */ const items = [];
  /** @type {string[]} */ const problems = [];
  for (const it of Array.isArray(raw?.items) ? raw.items : []) {
    const r = StoryItem.safeParse(it);
    if (r.success && r.data.source === 'user' && USER_KINDS.includes(r.data.kind)) items.push(r.data);
    else problems.push(`Template "${it?.name || it?.id || '?'}" could not be read and is skipped.`);
  }
  return { items, problems };
}

/** Writes the templates file through a temporary file, so a crash never leaves half a file. @param {string} userData @param {any[]} items */
function writeUser(userData, items) {
  const file = path.join(userData, USER_FILE);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify({ version: 1, items }, null, 2));
  fs.renameSync(`${file}.tmp`, file);
}

/**
 * The library with the author's templates added ("Mine"). The hash stays the shipped library's, so Blueprints don't
 * count a template change as a library update. @param {any} lib @param {any[]} user
 */
function withUser(lib, user) {
  if (!user.length) return lib;
  const items = [...lib.items, ...user.filter(u => !lib.byId.has(u.id))];
  /** @type {Record<string, any[]>} */ const byKind = {};
  for (const it of items) (byKind[it.kind] ||= []).push(it);
  return { ...lib, items, byId: new Map(items.map(it => [it.id, it])), byKind };
}

/**
 * Saves (or updates) one of the author's templates. Ids start with "mine."; saving again raises the version, so a
 * Blueprint that used the old one shows "Template updated". @param {string} userData @param {any} item @param {any} lib shipped library
 */
function saveUser(userData, item, lib) {
  const id = String(item?.id || '');
  if (!id.startsWith('mine.') || lib.byId.has(id)) throw new Error('A template id must start with "mine." and not be a library id.');
  const { items } = loadUser(userData);
  const old = items.find(x => x.id === id);
  const r = StoryItem.safeParse({ ...item, source: 'user', version: old ? old.version + 1 : 1 });
  if (!r.success || !USER_KINDS.includes(r.data.kind)) {
    const i = r.success ? null : r.error.issues[0];
    throw new Error(`The template could not be saved${i ? `: ${i.path.join('.')} (${i.message})` : ': only a System, a power ladder or a universe can be a template'}.`);
  }
  writeUser(userData, [...items.filter(x => x.id !== id), r.data]);
  return r.data;
}

/** Deletes one of the author's templates (Blueprints keep what they copied from it). @param {string} userData @param {string} id */
function removeUser(userData, id) {
  const { items } = loadUser(userData);
  writeUser(userData, items.filter(x => x.id !== id));
}

module.exports = { load, crossCheck, canonical, DEFAULT_DIR, BP_FIELDS, USER_FILE, USER_KINDS, loadUser, withUser, saveUser, removeUser };
