// The skills of a novel (Builders M14 item 10, ADR 075): the ready-made skills of the templates its power system was
// started from, plus the author's own in `.margin/inkwright/powers/skills.json`. An own skill with the id of a
// ready-made one replaces it. What a character can do stands on the sheet (`skills[]`), by skill id.
const fs = require('fs');
const path = require('path');
const { NovelSkill, NovelSkillsFile, SCHEMA_VERSION } = require('./schemas.cjs');
const powers = require('./powers.cjs');
const sheets = require('./sheets.cjs');

const FILE = 'inkwright/powers/skills.json';
const err = (/** @type {string} */ m) => Object.assign(new Error(m), { code: 'SKILLS' });

/** The author's own skills. @param {any} novel @returns {{ skills: any[], problem: string | null, locked: boolean }} */
function own(novel) {
  /** @type {string | null} */
  let problem = null;
  const raw = novel.load(FILE, null, () => { problem = 'The file with your own skills is damaged and has no backup. A copy of the damaged file was kept next to it.'; });
  if (!raw) return { skills: [], problem, locked: false };
  const r = NovelSkillsFile.safeParse(raw);
  return r.success ? { skills: r.data.skills, problem, locked: false } : { skills: [], locked: true, problem: 'The file with your own skills has something this version of Inkwright can\'t read, so it is left alone. Is it from a newer version?' };
}

/**
 * Ready-made skills of these systems. Two systems can have a skill with the same id: every system but the first in the
 * library (not in the novel, so an id never changes its meaning) gets its own name in front.
 * @param {string[]} from @param {any} lib
 */
function readyMade(from, lib) {
  /** @type {Map<string, string>} */
  const owner = new Map();
  for (const [sys, list] of lib.skills) for (const k of list) if (!owner.has(k.id)) owner.set(k.id, sys);
  return from.flatMap(sys => {
    const id = (/** @type {string} */ x) => (owner.get(x) === sys ? x : `${sys}-${x}`);
    return (lib.skills.get(sys) || []).map((/** @type {any} */ k) => ({
      ...structuredClone(k), id: id(k.id), system: sys, evolvesInto: k.evolvesInto.map(id), prerequisites: { ...structuredClone(k.prerequisites), skills: k.prerequisites.skills.map(id) },
    }));
  });
}

/**
 * Everything the pickers and the tree need. A skill whose rank or affinities the novel's system does not have keeps
 * them in `was`, so nothing is hidden. @param {any} novel @param {any} lib
 */
function library(novel, lib) {
  const { system, problem: broken } = powers.get(novel);
  const mine = own(novel);
  /** @type {Map<string, any>} */
  const all = new Map((system ? readyMade(system.from, lib) : []).map(k => [k.id, k]));
  for (const k of mine.skills) all.set(k.id, { ...k, own: true, ...(all.has(k.id) ? { changed: true, system: all.get(k.id).system } : {}) });
  const ranks = (system?.ranks || []).map((/** @type {any} */ r) => ({ id: r.id, name: r.name }));
  const has = new Set(ranks.map((/** @type {any} */ r) => r.id));
  const order = new Map(ranks.map((/** @type {any} */ r, /** @type {number} */ i) => [r.id, i]));
  const oldRank = (/** @type {any} */ k) => lib.powerSystems.get(k.system)?.ranks.find((/** @type {any} */ r) => r.id === k.rank)?.name || k.rank;
  const skills = [...all.values()].map(k => (has.has(k.rank) || !k.rank ? k : { ...k, rank: '', was: oldRank(k) }));
  skills.sort((a, b) => Number(order.get(a.rank) ?? 999) - Number(order.get(b.rank) ?? 999) || a.name.localeCompare(b.name));
  return {
    system: system ? system.name || 'Your power system' : null, problem: broken || mine.problem, locked: mine.locked, ranks,
    affinities: (system?.affinities || []).map((/** @type {any} */ a) => ({ id: a.id, name: a.name, opposes: a.opposes })), types: system?.skillTypes?.length ? system.skillTypes : ['skill'], skills,
  };
}

/** @param {any} novel @param {any[]} skills */
function store(novel, skills) { novel.store(FILE, { schemaVersion: SCHEMA_VERSION, skills }); }

/** Saves one skill of the author's; without an id it is new. @param {any} novel @param {any} input @param {any} lib */
function save(novel, input, lib) {
  const mine = own(novel);
  if (mine.locked) throw err(mine.problem || 'Your own skills can\'t be saved.');
  const name = String(input?.name || '').trim();
  if (!name) throw err('Give the skill a name.');
  const all = library(novel, lib).skills;
  let id = input.id;
  if (!id) {
    const base = name.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'skill';
    const taken = new Set([...all.map(k => k.id), ...[...lib.skills.values()].flat().map((/** @type {any} */ k) => k.id)]);
    for (let n = 1; !id || taken.has(id); n++) id = n === 1 ? `own-${base}` : `own-${base}-${n}`;
  }
  const { own: _o, changed: _c, system: _s, was: _w, ...rest } = input;
  const r = NovelSkill.safeParse({ ...rest, id, name, limits: (input.limits || []).map((/** @type {string} */ x) => x.trim()).filter(Boolean) });
  if (!r.success) { const i = r.error.issues[0]; throw err(`The skill can't be saved: ${i?.path.join('.') || 'it'}: ${i?.message}.`); }
  if (r.data.prerequisites.skills.includes(id) || r.data.evolvesInto.includes(id)) throw err('A skill can\'t need itself or turn into itself.');
  store(novel, [...mine.skills.filter(k => k.id !== id), r.data]);
  return r.data;
}

/** Removes an own skill (a changed ready-made one goes back to how it was). Refused while someone has it. @param {any} novel @param {string} id @param {any} lib */
function remove(novel, id, lib) {
  const mine = own(novel);
  if (mine.locked) throw err(mine.problem || 'Your own skills can\'t be changed.');
  const readyToo = library(novel, lib).skills.find(k => k.id === id)?.changed;
  const users = readyToo ? [] : sheets.list(novel).map((/** @type {any} */ s) => sheets.get(novel, s.id)).filter((/** @type {any} */ s) => s?.skills?.some((/** @type {any} */ k) => k.skill === id)).map((/** @type {any} */ s) => s.name);
  if (users.length) throw err(`${users.join(', ')} ${users.length === 1 ? 'has' : 'have'} this skill. Take it off the sheet first.`);
  const abs = path.join(novel.dir, ...FILE.split('/'));
  if (fs.existsSync(abs)) store(novel, mine.skills.filter(k => k.id !== id).map(k => ({ ...k, evolvesInto: readyToo ? k.evolvesInto : k.evolvesInto.filter((/** @type {string} */ x) => x !== id),
    prerequisites: { ...k.prerequisites, skills: readyToo ? k.prerequisites.skills : k.prerequisites.skills.filter((/** @type {string} */ x) => x !== id) } })));
}

module.exports = { FILE, own, readyMade, library, save, remove };
