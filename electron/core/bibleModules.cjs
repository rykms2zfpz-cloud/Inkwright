// Bible modules (ADR 171): what a Story Bible needs besides its 16 sections depends on the genre and the tropes. One file per
// module in resources/story-bible/modules/. They say which lines belong into the bible and what to ask for them; the text
// itself lives only in the author's Story Bible.md. Every file is checked, and one readable error lists every problem.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { BibleModule } = require('../builders/schemas.cjs');
const { canonical } = require('./storySetup.cjs');
const rules = require('./setupRules.cjs');

const DEFAULT_DIR = path.join(__dirname, '..', '..', 'resources', 'story-bible', 'modules');
/** @typedef {import('zod').infer<typeof BibleModule>} Module */
/** @typedef {Module['person'][number]} Field */

/** Every field of a module: about a person, of a section, or the repeated line of a list. @param {Module} m @returns {Field[]} */
const fieldsOf = m => [...m.person, ...m.sections.flatMap(s => [...s.fields, ...(s.item ? [s.item] : [])])];

/** The conditions of a condition, one by one. @param {any} c @returns {any[]} */
const leaves = c => (c.all || c.any ? (c.all || c.any).flatMap(leaves) : c.not ? leaves(c.not) : [c]);

/** What a value of a fact can be, from the setup library; a fact that is not here takes anything. @param {any} setup @returns {Record<string, Set<string>>} */
function valuesOf(setup) {
  const step = setup.steps.find((/** @type {any} */ s) => s.id === 'step.crossover');
  const slot = (/** @type {string} */ key) => new Set(step?.slots.find((/** @type {any} */ s) => s.key === key)?.options || []);
  const ids = (/** @type {string} */ kind) => new Set((setup.byKind[kind] || []).map((/** @type {any} */ i) => i.id));
  return { 'arrival.kind': slot('crossover'), 'arrival.knows': slot('knowledge'), 'genre.all': ids('genre'), 'genre.primary': ids('genre'),
    'tropes.want': new Set([...ids('trope'), ...ids('theme')]), 'tropes.avoid': new Set([...ids('trope'), ...ids('theme')]),
    selected: new Set(setup.byId.keys()), tags: new Set(setup.items.flatMap((/** @type {any} */ i) => i.tags)) };
}

/**
 * Reads modules from their files. @param {string} [dir] @param {any} [setup] the setup library the conditions speak of
 * @returns {{ modules: Module[], byId: Map<string, Module>, hash: string }}
 */
function load(dir = DEFAULT_DIR, setup = require('./storySetup.cjs').load()) {
  /** @type {string[]} */
  const problems = [];
  /** @type {{ file: string, m: Module }[]} */
  const read = [];
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
    let data;
    try { data = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')); } catch (e) { problems.push(`${file}: not valid JSON (${/** @type {Error} */ (e).message})`); continue; }
    const r = BibleModule.safeParse(data);
    if (r.success) read.push({ file, m: r.data });
    else for (const i of r.error.issues.slice(0, 20)) problems.push(`${file}: ${i.path.join('.') || 'the file'}: ${i.message}`);
  }
  if (!problems.length) problems.push(...crossCheck(read, valuesOf(setup)));
  if (problems.length) throw new Error(`Story Bible modules have ${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  const modules = read.map(x => x.m).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  return { modules, byId: new Map(modules.map(m => [m.id, m])), hash: crypto.createHash('sha256').update(canonical(modules)).digest('hex') };
}

/** @param {{ file: string, m: Module }[]} read @param {Record<string, Set<string>>} values @returns {string[]} */
function crossCheck(read, values) {
  /** @type {string[]} */
  const out = [];
  /** @type {Map<string, string>} */
  const ids = new Map(), titles = new Map(), labels = new Map(), modules = new Set(read.map(x => x.m.id));
  for (const { file, m } of read) {
    const say = (/** @type {string} */ text) => out.push(`${file}: ${text}`);
    const once = (/** @type {Map<string, string>} */ seen, /** @type {string} */ key, /** @type {string} */ what) => { if (seen.has(key)) say(`${what} is already used in ${seen.get(key)}`); else seen.set(key, file); };
    for (const id of [m.id, ...m.sections.map(s => s.id), ...fieldsOf(m).map(f => f.id), ...m.checks.map(c => c.id)]) once(ids, id, `id "${id}"`);
    // blocks are found by their title and lines by their label, so two of one name would be mixed up
    for (const s of m.sections) once(titles, `${s.section} ${s.title.toLowerCase()}`, `title "${s.title}" in section ${s.section}`);
    for (const f of m.person) once(labels, f.label.toLowerCase(), `label "${f.label}"`);
    for (const ref of [...m.suggests, ...m.conflictsWith]) if (!modules.has(ref)) say(`speaks of the unknown module "${ref}"`);
    for (const s of m.sections) {
      if (!s.fields.length === !s.item) say(`section "${s.id}" needs either fields or one repeated line ("item")`);
      if (new Set(s.fields.map(f => f.label.toLowerCase())).size < s.fields.length) say(`section "${s.id}" has two lines with one label`);
    }
    for (const f of fieldsOf(m)) {
      if (f.secret && f.writer !== 'never') say(`"${f.id}" is a secret, so "writer" must be "never"`);
      if (f.stateOnly && !f.tracked) say(`"${f.id}" is only a state, so it must be tracked`);
      if (f.type === 'select' && !f.options?.length) say(`"${f.id}" needs options`);
      if (f.start !== undefined && f.options && !f.options.includes(f.start)) say(`"${f.id}" starts with "${f.start}", which is not one of its options`);
    }
    for (const c of leaves(m.activateIf)) {
      if (!rules.known(c.fact)) { say(`the condition uses the unknown fact "${c.fact}"`); continue; }
      const allowed = values[c.fact];
      for (const v of allowed ? [c.value].flat() : []) if (typeof v === 'string' && !allowed?.has(v)) say(`the condition asks for "${v}", which "${c.fact}" can never be`);
    }
  }
  return out;
}

/** The modules a story setup calls for. They are only suggested: the author switches them on. @param {{ modules: Module[] }} lib @param {import('./setupRules.cjs').Facts} facts */
const suggested = (lib, facts) => lib.modules.filter(m => rules.evaluate(m.activateIf, facts));

module.exports = { DEFAULT_DIR, load, crossCheck, fieldsOf, suggested };
