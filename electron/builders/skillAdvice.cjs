// Skill suggestions and the "used too early" facts (Builders M14 item 11, ADR 075).
//
// Which skills are possible is decided here, from the data; the AI only chooses among them and says why, when and at
// what risk. An answer that names anything else is dropped. Nothing is written: the author plans what they like.
const { z } = require('zod');
const minorGate = require('../ai/minorGate.cjs');
const skills = require('./skills.cjs');
const sheets = require('./sheets.cjs');
const powers = require('./powers.cjs');

const PURPOSE = 'skill-suggestions';
const CARDS = 8, OFFERED = 70;
const err = (/** @type {string} */ m, code = 'SKILLS') => Object.assign(new Error(m), { code });

/** Does the character have this skill in this chapter? @param {any} s a skill of the sheet @param {number} chapter */
const has = (s, chapter) => s.status === 'known' && (s.fromChapter ?? 0) <= chapter && (s.untilChapter ?? Infinity) >= chapter;

/**
 * The skills this character could learn now: rank, stats, traits, element and the skills needed first all fit. Skills
 * already on the sheet are not offered, whatever their status.
 * @param {any} sheet @param {any} library `skills.library` @param {Record<string, number>} stats resolved @param {number} chapter the next one
 */
function eligible(sheet, library, stats, chapter) {
  const rankAt = new Map(library.ranks.map((/** @type {any} */ r, /** @type {number} */ i) => [r.id, i]));
  const own = rankAt.get(sheet.rank);
  if (library.ranks.length && own === undefined) throw err(`Choose the rank ${sheet.name} has now, so only skills that fit are suggested.`, 'SKILLS_RANK');
  const mine = sheet.skills || [], on = new Set(mine.map((/** @type {any} */ s) => s.skill));
  const known = new Set(mine.filter((/** @type {any} */ s) => has(s, chapter)).map((/** @type {any} */ s) => s.skill));
  const traits = new Set([...(sheet.traits || []), ...(sheet.handicaps || [])]), elements = new Set(sheet.affinities || []);
  return library.skills.filter((/** @type {any} */ k) => !on.has(k.id) && !k.was
    && (!k.rank || Number(rankAt.get(k.rank)) <= Number(own))
    && Object.entries(k.prerequisites.stats).every(([st, n]) => (stats[st] ?? 0) >= Number(n))
    && k.prerequisites.traits.every((/** @type {string} */ t) => traits.has(t))
    && (!elements.size || !k.affinities.length || k.affinities.some((/** @type {string} */ a) => elements.has(a)))
    && k.prerequisites.skills.every((/** @type {string} */ p) => known.has(p)));
}

const SYSTEM = `You help a novelist choose the next skills of one character. Answer with JSON only.
Choose up to ${CARDS} skills from the list, by id. Never name a skill that is not in the list.
Choose what makes a better story, not the strongest skills: what fits who they are, what gives them a new way to solve or to cause trouble, and at least one the reader won't expect.
why: one or two plain sentences on what it adds to this character's story. chapter: the chapter in which they could learn it. risk: one sentence on what it could break or cheapen, or how it strains a handicap or a rule of the power system.`;
const str = { type: 'string' };
const SCHEMA = { type: 'object', properties: { cards: { type: 'array', items: { type: 'object', properties: { skill: str, why: str, chapter: { type: 'integer' }, risk: str }, required: ['skill', 'why', 'risk'] } } }, required: ['cards'] };
const line = (/** @type {number} */ max) => z.string().transform(t => t.replace(/\s+/g, ' ').trim().slice(0, max));
const Card = z.object({ skill: z.string(), why: line(400).pipe(z.string().min(1)), chapter: z.number().catch(0), risk: line(300).catch('') });

/** @param {any} sheet @param {any[]} offered @param {any} system @param {{ name?: string, from: number, to: number, summary?: string }[]} arcs @param {number} chapter @param {any} lib @param {any} library @param {boolean} lean without the author's free text */
function prompt(sheet, offered, system, arcs, chapter, lib, library, lean) {
  const names = (/** @type {string[]} */ ids, /** @type {Map<string, any>} */ m) => ids.map(i => m.get(i)?.name || i).join(', ');
  const byId = new Map(library.skills.map((/** @type {any} */ k) => [k.id, k]));
  const rank = sheet.rank && (library.ranks.find((/** @type {any} */ r) => r.id === sheet.rank)?.name || (library.ranks.length ? '' : sheet.rank));
  const rows = [
    `THE CHARACTER: ${sheet.name}${sheet.sex === 'female' ? ' (she)' : sheet.sex === 'male' ? ' (he)' : ' (sex not given: write "they")'}`, !lean && sheet.role && `Role: ${sheet.role}`, `Race: ${names(sheet.ancestry.map((/** @type {any} */ a) => a.race), lib.races)}`,
    rank && `Rank: ${rank}`,
    sheet.traits?.length && `Traits: ${names(sheet.traits, lib.traits)}`, sheet.handicaps?.length && `Handicaps: ${names(sheet.handicaps, lib.traits)}`,
    sheet.skills?.length && `Skills so far: ${sheet.skills.map((/** @type {any} */ s) => `${byId.get(s.skill)?.name || s.skill} (${s.status})`).join(', ')}`,
    !lean && system && `\nTHE POWER SYSTEM: ${system.name}\n${system.rules.filter((/** @type {any} */ r) => r.kind === 'hard').map((/** @type {any} */ r) => `- ${r.text}`).join('\n')}${system.costs.length ? `\nCosts: ${system.costs.join('; ')}` : ''}`,
    `\nThe next chapter is ${chapter}.`,
    !lean && arcs.length && `ARCS AHEAD:\n${arcs.map(a => `- ${a.name || 'Arc'} (chapters ${a.from} to ${a.to}): ${String(a.summary || '').slice(0, 300)}`).join('\n')}`,
    `\nSKILLS TO CHOOSE FROM (id: name, kind, what it does):\n${offered.map(k => `${k.id}: ${k.name}, ${k.type}, ${String(k.effect).slice(0, 160)}`).join('\n')}`,
  ];
  return rows.filter(Boolean).join('\n');
}

/**
 * @param {any} novel @param {any} sheet the sheet being edited @param {any} lib the template library
 * @param {{ by: string, ask: (q: any) => Promise<any>, signal?: AbortSignal | undefined }} deps `by`: 'claude' or 'local'
 * @returns {Promise<{ cards: { skill: string, name: string, effect: string, why: string, chapter: number, risk: string }[], possible: number }>}
 */
async function suggest(novel, sheet, lib, { by, ask, signal }) {
  const library = skills.library(novel, lib), next = novel.chapters().length + 1;
  const fits = eligible(sheet, library, sheets.preview(novel, sheet, null, lib).stats, next);
  if (!fits.length) throw err(library.skills.length ? `No skill fits ${sheet.name} right now. A higher rank, another affinity or a skill others build on would open some.` : 'There are no skills to choose from yet. Start a power system first, or add skills of your own.', 'SKILLS_NONE');
  const offered = [...fits].reverse().slice(0, OFFERED);   // the highest ranks first
  const arcs = (require('../core/outline.cjs').load(novel)?.arcs || []).filter((/** @type {any} */ a) => a.to >= next).slice(0, 4);
  const system = powers.get(novel).system;
  // The author's free text is left out when it is sexual: suggestions don't need it, and it must not leave this PC
  const text = [false, true].map(lean => prompt(sheet, offered, system, arcs, next, lib, library, lean)).find(t => !minorGate.isSexual(t));
  if (!text) throw err('The names on this sheet or in its skills have sexual wording, so no suggestions are made for it.', 'CLAUDE_BLOCKED');
  const value = await ask({ purpose: PURPOSE, system: SYSTEM, prompt: text, schema: SCHEMA, by, signal });
  const byId = new Map(offered.map(k => [k.id, k])), end = arcs.length ? Math.max(...arcs.map((/** @type {any} */ a) => a.to)) : next + 100;   // no outline: any chapter not absurdly far away
  /** @type {any[]} */
  const cards = [];
  for (const raw of Array.isArray(value?.cards) ? value.cards : []) {
    const r = Card.safeParse(raw), k = r.success ? byId.get(r.data.skill) : null;
    if (!r.success || !k || cards.some(c => c.skill === k.id) || cards.length >= CARDS) continue;
    const at = Math.round(r.data.chapter);
    cards.push({ skill: k.id, name: k.name, effect: k.effect, why: r.data.why, risk: r.data.risk, chapter: at >= next && at <= end ? at : next });
  }
  if (!cards.length) throw err('The AI chose no skill that fits this character. Try again, or pick one yourself from the list.', 'SKILLS_ANSWER');
  return { cards, possible: fits.length };
}

/**
 * Skills with a first or last chapter, for the continuity check. The templates are only read when a sheet has one.
 * @param {any} novel @param {() => any} [templates]
 * @returns {{ skill: string, owner: string, names: string[], from: number, until: number }[]}
 */
function timed(novel, templates = () => require('./templates.cjs').loadAll()) {
  const all = sheets.list(novel).filter((/** @type {any} */ s) => !s.draft).map((/** @type {any} */ s) => sheets.get(novel, s.id)).filter(Boolean);
  if (!all.some((/** @type {any} */ s) => s.skills?.some((/** @type {any} */ k) => k.fromChapter > 1 || k.untilChapter != null))) return [];
  const byId = new Map(skills.library(novel, templates()).skills.map(k => [k.id, k.name]));
  return all.flatMap((/** @type {any} */ s) => (s.skills || []).filter((/** @type {any} */ k) => byId.has(k.skill)).map((/** @type {any} */ k) => ({
    skill: /** @type {string} */ (byId.get(k.skill)), owner: s.name, names: [s.name, ...(s.aliases || [])], from: k.fromChapter ?? 0, until: k.untilChapter ?? Infinity })));
}

module.exports = { PURPOSE, SCHEMA, SYSTEM, eligible, suggest, timed };
