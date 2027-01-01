// The names that belong to a novel (ADR 134). The style checks leave them alone: the author chose
// "Storm Step" once, for good, so using it twice is no weak writing.
const { STORE } = require('./codex.cjs');

const LITTLE = new Set(['the', 'of', 'and', 'von', 'van', 'der', 'den', 'del', 'los', 'las']);

/**
 * Every name and alias in the codex, the plan, the roadmap and the cast, and the skills: the author's own and those on a sheet.
 * Of a person's full name each part counts too ("Thornwood").
 * @param {any} novel @param {() => any} [templates] the ready-made skills, only read when a sheet has one
 * @param {any[]} [sheets] the character sheets, when they are read already
 * @returns {string[]}
 */
function ownNames(novel, templates = () => require('../builders/templates.cjs').loadAll(), sheets = require('../builders/sheets.cjs').list(novel)) {
  /** @type {Set<string>} */
  const out = new Set();
  const add = (/** @type {any} */ e, /** @type {boolean} */ person = false) => {
    for (const x of [e?.name, ...(Array.isArray(e?.aliases) ? e.aliases : [])]) {
      const name = String(x || '').trim();
      if (!name) continue;
      out.add(name);
      if (person) for (const [part] of name.matchAll(/[\p{L}'’-]+/gu)) if (part.length > 2 && /^\p{Lu}/u.test(part) && !LITTLE.has(part.toLowerCase())) out.add(part);
    }
  };
  for (const e of novel.load(STORE, []) || []) add(e, e.kind === 'character');
  const lists = novel.load('setup.json', null)?.lists || {};
  for (const k of ['characters', 'cast', 'places', 'factions', 'terms']) for (const e of lists[k] || []) add(e, k === 'characters' || k === 'cast');
  for (const e of novel.load('roadmap.json', null)?.nodes || []) if (!e.proposed && ['character', 'place', 'item', 'lore'].includes(e.kind)) add({ name: e.title, aliases: e.aliases }, e.kind === 'character');
  const skills = require('../builders/skills.cjs');
  for (const s of sheets) add(s, true);
  const mine = skills.own(novel).skills, have = new Set(mine.map(k => k.id));
  for (const k of mine) add(k);
  const learned = new Set(sheets.flatMap((/** @type {any} */ s) => (s.skills || []).map((/** @type {any} */ k) => k.skill)).filter((/** @type {string} */ id) => !have.has(id)));
  if (learned.size) for (const k of skills.library(novel, templates()).skills) if (learned.has(k.id)) add(k);
  return [...out];
}

module.exports = { ownNames };
