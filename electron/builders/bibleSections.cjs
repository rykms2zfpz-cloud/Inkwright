// The Story Bible's sections for the genre (ADR 171): what the modules the author switched on ask for, as blocks of
// "To fill" lines for the export (storyBible.cjs). The answers live only in the author's Story Bible.md.
const modules = require('../core/bibleModules.cjs');

/** @typedef {import('../core/bibleModules.cjs').Module} Module */
/** @typedef {import('../core/bibleModules.cjs').Field} Field */
/** @typedef {{ module: Module, full: boolean }} On */
/** @typedef {{ id?: string, name: string, role: string }} Person `id`: of a character sheet; without it only the Story Bible knows them */

/** The modules that are on; a novel without any reads no module file. @param {any} novel @returns {On[]} */
const on = novel => (modules.used(novel).length ? modules.active(novel, modules.shipped()) : []);

const wanted = (/** @type {{ level: string }} */ x, /** @type {boolean} */ full) => full || x.level === 'core';
/** "- **To fill:** Secret: Bad end: how could it end badly?" @param {Field} f */
const question = f => `- **To fill:** ${f.secret ? 'Secret: ' : ''}${f.label}: ${f.ask}${f.type === 'select' && !f.tracked ? ` (${(f.options || []).join(' / ')})` : ''}`;

/** One block per section of a module. @param {On[]} list @returns {{ key: string, section: number, title: string, lines: string[] }[]} */
const blocks = list => list.flatMap(({ module, full }) => module.sections.filter(s => wanted(s, full))
  .map(s => ({ key: `module:${s.id}`, section: s.section, title: s.title, lines: (s.item ? [s.item] : s.fields.filter(f => wanted(f, full))).map(question) }))).filter(b => b.lines.length);

/** What the modules ask about one person. `hero`: null when nobody knows who the hero is. @param {On[]} list @param {boolean | null} hero */
const personLines = (list, hero) => list.flatMap(({ module, full }) => module.person.filter(f => !f.stateOnly && wanted(f, full) && (f.who === 'all' || (hero !== null && (f.who === 'hero') === hero)))).map(question);
/** Whether a module asks something else about the hero than about the others. @param {On[]} list */
const needsHero = list => list.some(({ module, full }) => module.person.some(f => !f.stateOnly && wanted(f, full) && f.who !== 'all'));

const bare = (/** @type {any} */ n) => String(n || '').replace(/\s*\(\d{1,4}\)\s*$/, '').trim().toLowerCase();   // "Wren (30)" is Wren
const same = (/** @type {any} */ a, /** @type {any} */ b) => !!bare(a) && bare(a) === bare(b);
/** "the hero’s rival" is not the hero. */
const HERO = /^(?:the\s+)?(?:main\s+)?(?:protagonist|main character|hero|heroine|mc|lead)\b(?!['’-]| of\b| to\b)/i;
/** Who the story is about: the path's traveller, else the role, the ledger's main character or the plan's first person. @param {any} novel @param {Person[]} people @returns {Person | null} */
function heroOf(novel, people) {
  const ledger = require('../core/continuity.cjs').load(novel), path = require('../world/path.cjs').read(novel).who;
  const first = novel.load('setup.json', null)?.lists?.characters?.[0]?.name;
  return people.find(p => p.id && p.id === path) || people.find(p => HERO.test(p.role.trim())) || people.find(p => same(p.name, ledger.main && ledger.entities[ledger.main]?.name))
    || people.find(p => same(p.name, first)) || null;
}

/** Lines that may stand more than once, such as one per bad end: "title|label", in lower case. @param {any} novel @returns {Set<string>} */
const repeated = novel => new Set(on(novel).flatMap(({ module }) => module.sections.flatMap(s => (s.item ? [`${s.title}|${s.item.label}`.toLowerCase()] : []))));

module.exports = { on, blocks, personLines, needsHero, heroOf, repeated };
