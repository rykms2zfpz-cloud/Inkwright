// The author's Story Blueprint (ADR 057): what the Story Setup Wizard decided, in .margin/inkwright/blueprint.json.
// Inkwright-only data, so setup.json and Margin never see it. Reads never lose a file: a damaged one is moved aside by
// the storage layer (and restored from a backup when one is good); one from another version is copied aside before
// anything new is saved. `seeds` and `compile` (what reaches the planner and the brainstorm) come in PR A11.
const { Blueprint, SCHEMA_VERSION } = require('../builders/schemas.cjs');
const rules = require('./setupRules.cjs');

const FILE = 'inkwright/blueprint.json';
const DEFAULT_WORDS = 2000000;      // a long serial: the most common shape in the research
const DEFAULT_CHAPTER = 2600;       // Western serial chapters; webnovel style is about 1,800

const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const stamp = () => now().replace(/[-:]/g, '').replace('T', '-').replace('Z', '');

/** A new, empty Blueprint at the first step. @param {{ hash: string }} lib */
function fresh(lib) {
  return Blueprint.parse({
    schemaVersion: SCHEMA_VERSION, libraryHash: lib.hash, status: 'draft', step: 'step.start', updatedAt: now(),
    length: { words: DEFAULT_WORDS, chapterWords: DEFAULT_CHAPTER, volumes: Math.round(DEFAULT_WORDS / 220000) },
  });
}

/**
 * The novel's Blueprint, or null when there is none. `problem` is a sentence for the author when the file could not
 * be used; the file itself is never deleted.
 * @param {any} novel @returns {{ blueprint: any, problem: string | null }}
 */
function load(novel) {
  let damaged = false;
  const raw = novel.load(FILE, null, () => { damaged = true; return null; });
  if (damaged) return { blueprint: null, problem: 'Your story setup file was damaged and no good backup was found. It was moved aside next to it (blueprint.json.corrupt-…) and nothing was deleted. You can start the setup again.' };
  if (raw == null) return { blueprint: null, problem: null };
  const r = Blueprint.safeParse(raw);
  if (r.success) return { blueprint: r.data, problem: null };
  const copy = `inkwright/blueprint.unreadable-${stamp()}.json`;
  novel.writeData(copy, JSON.stringify(raw, null, 2));
  return { blueprint: null, problem: `Your story setup file could not be read (it may come from a newer Inkwright). A copy is kept as .margin/${copy}; starting again will not delete it.` };
}

/**
 * Validates and stores the Blueprint; returns what was stored.
 * @param {any} novel @param {any} bp @param {{ hash: string }} lib
 */
function save(novel, bp, lib) {
  const r = Blueprint.safeParse({ ...bp, schemaVersion: SCHEMA_VERSION, libraryHash: lib.hash, updatedAt: now() });
  if (!r.success) {
    const i = r.error.issues[0];
    throw Object.assign(new Error(`The story setup could not be saved: ${i?.path.join('.') || 'the setup'} is not valid (${i?.message}).`), { code: 'BLUEPRINT_INVALID' });
  }
  novel.store(FILE, r.data);
  return r.data;
}

/**
 * Everything the wizard shows next to the cards: warnings, the steps that apply, card scores per kind, the facts.
 * @param {any} bp @param {any} lib @param {string[]} [touched] settings the author changed by hand (auto rules leave them)
 */
function check(bp, lib, touched = []) {
  const facts = rules.facts(bp, lib);
  /** @type {Record<string, any[]>} */
  const scores = {};
  for (const kind of Object.keys(lib.byKind)) scores[kind] = rules.scores(lib, kind, facts);
  return { warnings: rules.run(lib.rules, facts, Array.isArray(bp?.dismissed) ? bp.dismissed : [], touched), visibleSteps: rules.visibleSteps(lib.steps, facts), scores, facts };
}

/** What the renderer needs from the library: the cards and steps (rules stay in main; check() runs them). @param {any} lib */
function library(lib) {
  return { hash: lib.hash, items: lib.items, steps: lib.steps };
}

module.exports = { FILE, fresh, load, save, check, library };
