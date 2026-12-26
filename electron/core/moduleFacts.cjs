// What the writer gets from the Story Bible's sections for the genre (ADR 171): the few lines that matter to a scene, as
// they stand at the end of the chapter before it. A share of the codex budget; a secret is never among them.
const { estTokens, head } = require('../ai/promptBuilder.cjs');
const { automaton, scan } = require('./names.cjs');

const FILE = 'Story Bible.md';
const LIMIT = 450, ONE = 110;   // tokens: all of them, and one line
const LEVEL = { core: 0, recommended: 1, optional: 2 };
/** "Pills" and "pill" are one word. @param {string} t @param {number} min */
const words = (t, min) => (t.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(w => w.length >= min).map(w => (w.length > 4 ? w.replace(/(?:ies|es|s)$/, '') : w));
const DULL = new Set(words('what when where which with from that this they their them hero story original known much still each other every does have been into than then works work rule rules line name kind first people person changed changes things thing world', 3));

/**
 * One line the writer may get. `who`: the person it is about; `id`: the module's line.
 * @typedef {{ id: string, asStarted: boolean, subject: string, label: string, text: string, who?: string, hero: boolean, level: 'core' | 'recommended' | 'optional', always: boolean, strong: Set<string>, weak: Set<string> }} Entry
 */

/** The block of a section or a person, without what rests. @param {any} novel */
function reader(novel) {
  const { parts, peopleOf } = require('../builders/storyBible.cjs'), { RESTING } = require('./canon.cjs');
  const text = novel.exists(FILE) ? String(novel.read(FILE)).replace(/\r\n/g, '\n') : '', lines = text.split('\n');
  return { parts, ...peopleOf(novel, text), block: (/** @type {number} */ n, /** @type {string} */ title) => { const at = parts.blockOf(lines, n, [title]); return at && !RESTING.test(lines[at.from] || '') ? lines.slice(at.from + 1, parts.mainOf(lines, at).to) : []; } };
}

/** All lines that are not secret. @param {any} novel @param {number} [chapter] as they stand at its end; without it only what never changes @param {{ secrets?: boolean }} [o] never for a call that writes prose @returns {Entry[]} */
function entries(novel, chapter, { secrets = false } = {}) {
  const on = require('../builders/bibleSections.cjs').on(novel);
  if (!on.length) return [];
  const { parts, people, hero, block } = reader(novel), bare = (/** @type {string} */ n) => n.replace(/\s*\(\d{1,4}\)\s*$/, '');
  const states = chapter === undefined ? [] : require('./moduleState.cjs').stateAt(novel, chapter);
  /** @param {{ field: import('./bibleModules.cjs').Field, subject: string, label: string, value: string, who?: string, asStarted?: boolean }} o @returns {Entry[]} */
  const entry = ({ field: f, subject, label, value, who, asStarted = false }) => (value && (secrets || (!f.secret && f.writer !== 'never')) ? [{ id: `${f.id}|${who || label}`, asStarted, subject, label, text: head(`${label}: ${value}`, ONE), ...(who ? { who } : {}), hero: !!who && who === bare(hero?.name || ''),
    level: f.level, always: f.writer === 'always', strong: new Set([...words(`${subject} ${label}`, 4), ...words((value.match(/(?<=[^.!?:]\s)\p{Lu}[\p{L}\p{N}'’-]+/gu) || []).join(' '), 4)].filter(w => !DULL.has(w))), weak: new Set(words(value, 5).filter(w => !DULL.has(w))) }] : []);
  return on.flatMap(({ module, full }) => {
    const want = (/** @type {{ level: string }} */ x) => full || x.level === 'core';
    return [
      ...module.sections.filter(want).flatMap(s => block(s.section, s.title).flatMap(l => [...s.fields.filter(want), ...(s.item ? [s.item] : [])].filter(f => !f.tracked)
        .flatMap(field => entry({ field, subject: s.title, label: field.label, value: parts.valueOf(l, field) })))),
      ...module.person.filter(f => want(f) && !f.tracked).flatMap(field => people.filter(p => field.who === 'all' || (hero && (field.who === 'hero') === (p === hero)))
        .flatMap(p => entry({ field, subject: bare(p.name), who: bare(p.name), label: field.label, value: block(3, p.name).map(l => parts.valueOf(l, field)).find(Boolean) || '' }))),
      ...states.filter(x => x.module === module.id).flatMap(x => entry({ field: x.field, subject: x.who || x.title, label: x.field.label, asStarted: !x.since && x.field.type === 'select', value: x.about && x.value !== x.written ? `${x.about}: ${x.value}` : x.value, ...(x.who ? { who: x.who } : {}) })),
    ];
  });
}

/** Who of these people a text names, by any of their names, and how often. @param {string[]} people @param {string} text @param {{ name: string, aliases?: string[] }[]} [names] the codex */
function present(people, text, names = []) {
  const known = (/** @type {string} */ who) => { const e = names.find(n => String(n.name).toLowerCase() === who.toLowerCase()); return [who, ...(e?.aliases || []), ...(who.includes(' ') ? [who.split(' ')[0] || ''] : [])].filter(t => t.length > 1); };
  return scan(automaton(people.flatMap(p => known(p).map(t => /** @type {[string, string]} */ ([t, p])))), text);
}

/**
 * Which lines go into one call, and why. Basics come before the rest; what does not fit is left out, never cut off in the middle.
 * @param {Entry[]} all @param {{ text: string, names?: { name: string, aliases?: string[] }[], budget?: number }} o `names`: the codex, for people's other names
 */
function select(all, { text, names = [], budget = LIMIT }) {
  if (!all.length) return { rows: [], codex: [], tokens: 0 };
  const hits = present([...new Set(all.flatMap(e => e.who || []))], text, names), has = new Set(words(text, 3));
  const rows = all.map(e => {
    const strong = [...e.strong].filter(w => has.has(w)), weak = [...e.weak].filter(w => has.has(w)), here = !!e.who && hits.has(e.who);
    const reason = e.who ? (here ? `${e.who} is in this scene` : e.hero && e.always ? 'about your hero' : `${e.who} is not in this scene`)
      : e.always ? 'always given' : strong.length ? `the scene speaks of “${strong[0]}”` : weak.length > 1 ? `the scene speaks of “${weak[0]}” and “${weak[1]}”` : 'not what this scene is about';
    const wanted = e.who ? here || (e.hero && e.always) : e.always || strong.length > 0 || weak.length > 1;
    return { e, reason, wanted, rank: LEVEL[e.level] * 100 + (e.always && (!e.who || e.hero) ? 0 : e.asStarted ? 90 : 50) - Math.min(40, strong.length * 5 + weak.length + (hits.get(e.who || '')?.count || 0)) };
  }).sort((a, b) => a.rank - b.rank);
  let left = budget;
  /** @type {Map<string, string[]>} */
  const by = new Map();
  const out = rows.map(({ e, reason, wanted }) => {
    const tokens = estTokens(`${e.text}\n`) + (by.has(e.subject) ? 0 : estTokens(`### ${e.subject}, as things stand\n`)), row = { id: e.id, name: `${e.subject}: ${e.label}`, kind: 'section', tokens, reason };
    if (!wanted) return { ...row, included: false };
    if (tokens > left) return { ...row, included: false, reason: `${reason}; left out: over the budget for sections (${budget} tokens)` };
    left -= tokens;
    by.set(e.subject, [...(by.get(e.subject) || []), e.text]);
    return { ...row, included: true };
  });
  return { rows: out, codex: [...by].map(([subject, lines]) => ({ name: `${subject}, as things stand`, text: lines.join('\n') })), tokens: budget - left };
}

/** Whether a fact of the Story Bible (canon.facts) is an answer to a module's question, so that it does not reach the writer twice. @param {any} novel @returns {(f: { where: string, line: string }) => boolean} */
function isOurs(novel) {
  const on = require('../builders/bibleSections.cjs').on(novel), low = (/** @type {string} */ t) => t.toLowerCase();
  const titles = new Set(on.flatMap(({ module }) => module.sections.map(s => low(s.title)))), labels = on.flatMap(({ module }) => module.person.map(f => `${low(f.label)}:`));
  return f => low(f.where).split(' › ').some(t => titles.has(t)) || labels.some(l => low(f.line).startsWith(l));
}

/** What changed since the Story Bible was written, for a call that reads the whole of it. @param {any} novel @param {number} chapter @param {{ secrets?: boolean }} [o] a call that writes prose never gets secrets @returns {string} */
function changed(novel, chapter, { secrets = false } = {}) {
  return require('./moduleState.cjs').stateAt(novel, chapter).filter(x => x.since && (secrets || (!x.secret && x.field.writer !== 'never'))).map(x => `- ${x.label}: ${x.value} (since chapter ${x.since})`).join('\n');
}

module.exports = { LIMIT, entries, present, select, isOurs, changed };
