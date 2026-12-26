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

/** @type {ReturnType<typeof load> | null} */
let library = null;
/** The modules that come with Inkwright, read once. @param {any} [setup] the setup library, when it is loaded already */
const shipped = setup => (library ||= load(undefined, setup));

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
      if (f.secret !== (f.writer === 'never')) say(`"${f.id}": a secret has "writer": "never", and only a secret, because every call that writes prose keeps to that mark`);
      if (f.stateOnly && !f.tracked) say(`"${f.id}" is only a state, so it must be tracked`);
      if (f.type === 'select' && !f.options?.length) say(`"${f.id}" needs options`);
      if (f.start !== undefined && f.options && !f.options.includes(f.start)) say(`"${f.id}" starts with "${f.start}", which is not one of its options`);
    }
    if (!m.activateIf) say('"activateIf" is missing');
    for (const c of m.activateIf ? leaves(m.activateIf) : []) {
      if (!rules.known(c.fact)) { say(`the condition uses the unknown fact "${c.fact}"`); continue; }
      const allowed = values[c.fact];
      for (const v of allowed ? [c.value].flat() : []) if (typeof v === 'string' && !allowed?.has(v)) say(`the condition asks for "${v}", which "${c.fact}" can never be`);
    }
  }
  return out;
}

/** The modules a story setup calls for. They are only suggested: the author switches them on. @param {{ modules: Module[] }} lib @param {import('./setupRules.cjs').Facts} facts */
const suggested = (lib, facts) => lib.modules.filter(m => m.activateIf && rules.evaluate(m.activateIf, facts));

// ---------- which modules a novel uses ----------
const STORE = 'inkwright/bible-modules.json';
/** @typedef {{ id: string, version: number, status: 'active' | 'resting', since: number, full?: boolean }} Used `since`: the chapter from which it is on or rests; `full`: ask for everything, not only the basics */

/** What the author switched on (or put to rest). Entries this version does not know stay in the file. @param {any} novel @returns {Used[]} */
function used(novel) { return (novel.load(STORE, null)?.modules || []).filter((/** @type {any} */ x) => typeof x.id === 'string'); }

/** @typedef {{ modules: Module[], byId: Map<string, Module> }} Lib */
/** The author's own modules of this novel; one that this version can't read is left alone in the file. @param {any} novel @returns {Module[]} */
const own = novel => (novel.load(STORE, null)?.own || []).flatMap((/** @type {any} */ x) => { const r = BibleModule.safeParse(x); return r.success && r.data.id.startsWith('mine.') ? [r.data] : []; });
/** The library with the author's own modules. @param {any} novel @param {Lib} lib @returns {Lib} */
function withOwn(novel, lib) {
  const mine = own(novel), modules = [...lib.modules, ...mine];
  return mine.length ? { modules, byId: new Map(modules.map(m => [m.id, m])) } : lib;
}

/** @param {any} novel @param {Lib} lib @returns {{ module: Module, full: boolean, since: number }[]} the modules that are on, in their order */
const active = (novel, lib) => used(novel).filter(x => x.status === 'active').flatMap(x => { const module = withOwn(novel, lib).byId.get(x.id); return module ? [{ module, full: x.full === true, since: Number(x.since) || 0 }] : []; })
  .sort((a, b) => a.module.order - b.module.order);

/**
 * Notes the author's switch; what it does to the Story Bible is in bibleRest.cjs. `rests`: its text is still there, asleep.
 * @param {any} novel @param {Lib} lib @param {string} id @param {{ on?: boolean, full?: boolean, rests?: boolean }} o @returns {Used[]}
 */
function set(novel, lib, id, o) {
  const m = withOwn(novel, lib).byId.get(id), all = used(novel), old = all.find(x => x.id === id);
  if (!m && !old) throw new Error('These sections are not in this version of Inkwright.');
  const status = o.on === undefined ? old?.status : o.on ? 'active' : o.rests || old?.status === 'resting' ? 'resting' : undefined;
  const { full: before, ...rest } = old || {}, full = o.full ?? before;
  const next = status ? [{ ...rest, id, version: old?.version ?? m?.version ?? 1, status, since: old?.status === status ? old.since : novel.chapters().length, ...(full ? { full } : {}) }] : [];
  novel.store(STORE, { ...novel.load(STORE, null), schemaVersion: 1, modules: [...all.filter(x => x.id !== id), ...next] });
  return used(novel);
}

/** After an export: the questions of this version have been offered. @param {any} novel */
function seen(novel) {
  const all = used(novel), lib = all.length ? withOwn(novel, shipped()) : { byId: new Map() }, version = (/** @type {Used} */ x) => (x.status === 'active' && lib.byId.get(x.id)?.version) || x.version;
  if (all.some(x => version(x) > x.version)) novel.store(STORE, { ...novel.load(STORE, null), modules: all.map(x => ({ ...x, version: Math.max(x.version, version(x)) })) });
}

const HEADINGS = /** @type {Record<number, string>} */ ({ 2: 'World rules', 3: 'Characters', 7: 'Factions', 8: 'Timeline', 17: 'Genre and trope notes' });
/** The list for the author: what fits the story, what is on, and what each one adds. @param {any} novel @param {Lib} shippedLib @param {import('./setupRules.cjs').Facts} facts */
function list(novel, shippedLib, facts) {
  const lib = withOwn(novel, shippedLib);
  const now = used(novel), fits = new Set(suggested(lib, facts).map(m => m.id)), on = active(novel, lib);
  const later = new Set(on.flatMap(x => x.module.suggests)), put = on.length && novel.exists('Story Bible.md') ? require('../builders/storyBible.cjs').exportedKeys(novel) : null;
  return lib.modules.map(m => {
    const u = now.find(x => x.id === m.id), full = u?.full === true;
    const shown = (/** @type {{ level: string }} */ x) => full || x.level === 'core';
    return { id: m.id, title: m.title, summary: m.summary, ...(m.id.startsWith('mine.') ? { mine: form(m) } : {}), fits: fits.has(m.id), goesWith: later.has(m.id), on: u?.status === 'active', waiting: u?.status === 'active' && !!put && m.sections.some(shown) && !m.sections.some(s => put.has(`module:${s.id}`)), full, since: u?.since || 0, rests: u?.status === 'resting', newer: u?.status === 'active' && m.version > u.version,
      adds: [...m.sections.filter(shown).map(s => `${s.title} (${HEADINGS[s.section]})`), ...m.person.filter(f => shown(f) && !f.stateOnly).map(f => `${f.label} (${f.who === 'hero' ? 'your hero' : 'each character'})`)],
      follows: m.person.concat(m.sections.flatMap(s => (s.item ? [s.item] : []))).filter(f => f.tracked && shown(f)).map(f => f.label),
      more: m.sections.some(s => s.level !== 'core' || s.fields.some(f => f.level !== 'core')) || m.person.some(f => f.level !== 'core'),
      clash: on.filter(x => x.module.id !== m.id && (x.module.conflictsWith.includes(m.id) || m.conflictsWith.includes(x.module.id))).map(x => x.module.title) };
  });
}

// ---------- the author's own sections ----------
/** @typedef {{ id?: string, label: string, ask?: string, about?: string, secret?: boolean, tracked?: boolean }} Line `about`: 'section', or a person: 'hero', 'others', 'all' */
/** A module as the author's form shows it. @param {Module} m @returns {{ title: string, lines: Line[] }} */
const form = m => ({ title: m.title, lines: [...m.sections.flatMap(s => s.fields.map(f => ({ ...f, about: 'section' }))), ...m.person.map(f => ({ ...f, about: f.who }))]
  .map(({ id, label, ask, about, secret, tracked }) => ({ id, label, ask, about, secret, tracked })) });

/** The labels an export writes about a person anyway. */
const TAKEN = ['role in story', 'age', 'race', 'appearance', 'traits', 'handicaps', 'skills', 'relationships', 'want', 'need', 'wound', 'secret', 'to fill', 'name'];
const tidy = (/** @type {any} */ t) => String(t || '').replace(/[:*_#()]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Makes or changes a section of the author's own. It belongs to this novel and starts switched off, like every other.
 * @param {any} novel @param {Lib} shippedLib @param {{ id?: string, title: string, lines: Line[] }} o @returns {string} its id
 */
function saveOwn(novel, shippedLib, o) {
  const lib = withOwn(novel, shippedLib), old = own(novel).find(m => m.id === o.id), others = lib.modules.filter(m => m !== old && m.id !== old?.id);
  const title = tidy(o.title), lines = (Array.isArray(o.lines) ? o.lines : []).map(l => ({ ...l, label: tidy(l.label) })).filter(l => l.label);
  const no = (/** @type {string} */ text) => { throw new Error(text); };
  if (title.length < 2) no('Give your section a name.');
  if (!lines.length) no('Write at least one line, such as “Mood of the city”.');
  if (others.some(m => m.title.toLowerCase() === title.toLowerCase() || m.sections.some(s => s.title.toLowerCase() === title.toLowerCase()))) no(`There is a section called “${title}” already. Please take another name.`);
  const seenLabels = new Set();
  for (const l of lines) {
    const k = l.label.toLowerCase(), person = l.about !== 'section';
    if (l.label.length < 2) no(`“${l.label}” is too short for a line.`);
    if (seenLabels.has(k)) no(`Two lines are called “${l.label}”.`);
    if (person && (TAKEN.includes(k) || others.some(m => m.person.some(f => f.label.toLowerCase() === k)))) no(`Your characters have a line called “${l.label}” already. Please take another name.`);
    seenLabels.add(k);
  }
  const plain = title.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'section', ids = new Set(lib.modules.map(m => m.id));
  let id = old?.id || `mine.${plain}`;
  for (let i = 2; !old && ids.has(id); i++) id = `mine.${plain}-${i}`;
  const known = new Set(old ? fieldsOf(old).map(f => f.id) : []);
  let n = Math.max(0, ...[...known].map(x => Number(x.match(/\.q(\d+)$/)?.[1]) || 0));
  const field = (/** @type {Line} */ l) => {
    const ask = String(l.ask || '').replace(/\s+/g, ' ').trim().replace(/[?.!\s]+$/, '');
    return { id: l.id && known.has(l.id) ? l.id : `${id}.q${++n}`, label: l.label.slice(0, 60), ask: `${ask.length > 3 ? ask.slice(0, 155) : 'what should Inkwright know about it'}?`, level: 'core',
      ...(l.about !== 'section' ? { who: ['hero', 'others'].includes(String(l.about)) ? l.about : 'all' } : {}), secret: !!l.secret, tracked: !!l.tracked, writer: l.secret ? 'never' : 'mentioned' };
  };
  const about = lines.filter(l => l.about === 'section').map(field), person = lines.filter(l => l.about !== 'section').map(field);
  const m = BibleModule.parse({ kind: 'bible-module', id, version: (old?.version || 0) + 1, order: 1000, title: title.slice(0, 60), summary: 'Your own section.', person,
    sections: about.length ? [{ id: `${id}.s`, section: 17, title: title.slice(0, 60), level: 'core', fields: about }] : [] });
  const store = novel.load(STORE, null) || {};
  novel.store(STORE, { schemaVersion: 1, modules: [], ...store, own: [...(store.own || []).filter((/** @type {any} */ x) => x?.id !== id), m] });
  return id;
}

/** Forgets a section of the author's own; what they wrote in the Story Bible stays there. @param {any} novel @param {string} id */
function removeOwn(novel, id) {
  const all = used(novel);
  if (all.some(x => x.id === id && x.status === 'active')) throw new Error('Untick the section first. Then you can delete it.');
  const store = novel.load(STORE, null) || {};
  novel.store(STORE, { ...store, modules: all.filter(x => x.id !== id), own: (store.own || []).filter((/** @type {any} */ x) => x?.id !== id) });
}

module.exports = { withOwn, saveOwn, removeOwn, DEFAULT_DIR, STORE, load, shipped, crossCheck, fieldsOf, suggested, used, active, set, seen, list };
