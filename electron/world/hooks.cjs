// Story ideas for a place (Builders M17 item 26, ADR 085): eight openings for the main character, picked from the patterns in
// `hooks.json` by what is true at the place. Which ones are possible is decided here; an AI may only word them for the place.
const { z } = require('zod');
const minorGate = require('../ai/minorGate.cjs');
const { rng, childSeed } = require('./rng.cjs');
const W = require('./store.cjs');

const CARDS = 8, PURPOSE = 'place-ideas';
/** The sizes of story that suit a place, by its scale. */
const SUITS = /** @type {Record<string, string[]>} */ ({
  universe: ['cosmic', 'world'], plane: ['cosmic', 'world'], galaxy: ['cosmic', 'world'], sector: ['cosmic', 'world'], system: ['world', 'cosmic'],
  body: ['world', 'regional'], region: ['regional', 'local'], settlement: ['local', 'personal'], site: ['personal', 'local'],
});
const CROWNS = ['feudal-kingdom', 'absolute-monarchy', 'empire', 'elective-monarchy', 'dragon-dominion', 'undead-kingdom', 'fey-court', 'system-empire', 'galactic-empire'];
const HOSTILE = ['at-war', 'cold-war', 'enemy', 'rival', 'betrayed'];

/**
 * What is known about a place. @typedef {{ scale: string, laws: Set<string>, cosmology: string, planes: number, peopled: boolean, states: string[], quarrels: boolean,
 *   orgs: Set<string>, magic: boolean, souls: boolean, enemies: boolean, rivals: boolean, cast: number }} Facts
 */
const some = (/** @type {Set<string>} */ s, /** @type {string[]} */ xs) => xs.some(x => s.has(x));
const known = (/** @type {boolean} */ yes) => (yes ? true : null);   // not known is not "no"
/** What a pattern needs: true, false, or null when the novel doesn't say. @type {Record<string, (f: Facts) => boolean | null>} */
const NEEDS = {
  'ruins or wilds nearby': f => known(f.scale !== 'settlement'),
  'academy or sect in reach': f => known(some(f.orgs, ['mages-academy', 'righteous-sect', 'demonic-sect'])),
  'academy or ruins': f => known(some(f.orgs, ['mages-academy']) || f.scale === 'region'),
  'city or sect': f => known(f.peopled || some(f.orgs, ['righteous-sect', 'demonic-sect'])),
  'dungeon near a settlement': f => known(f.laws.has('dungeon-cores')),
  'cosmology with pocket realms': f => known(f.laws.has('space-can-be-folded') || ['layered-realms', 'multiverse-gates', 'dream-and-waking'].includes(f.cosmology)),
  'high energy density zone': f => f.magic, 'rich energy zone': f => f.magic, 'magical world': f => f.magic, 'curses exist': f => f.magic,
  'noble house nearby': f => known(f.orgs.has('noble-house') || f.states.some(s => CROWNS.includes(s))),
  monarchy: f => (f.states.length ? f.states.some(s => CROWNS.includes(s)) : null),
  'two hostile polities': f => (f.states.length ? f.quarrels : null),
  'spirits or fiends exist': f => known(f.souls || f.planes > 1),
  'ancestral site': f => known(f.peopled), 'race homeland on the map': f => known(f.peopled), 'trade routes': f => known(f.peopled), towns: f => known(f.peopled), city: f => known(f.peopled),
  'frontier or fief': f => known(f.states.length > 0), 'rich biome': f => known(['region', 'body'].includes(f.scale)),
  guild: f => known(some(f.orgs, ['adventurer-guild', 'merchants-guild', 'thieves-guild', 'alchemists-association'])),
  'enemies with motive': f => known(f.enemies), 'rival character': f => known(f.rivals), 'someone who needs a teacher': f => known(f.cast > 1),
  'ancient civilisation': () => null,
  'theocracy or inquisition': f => known(f.states.includes('theocracy') || some(f.orgs, ['inquisition', 'holy-church'])),
  'vessel makers organisation': f => known(f.orgs.has('vessel-makers')), 'donor races exist': f => (f.magic ? null : false),
  'soul-centred world or temple': f => known(f.souls || f.orgs.has('holy-church')),
  'multiverse or cosmic cosmology': f => ['multiverse-gates', 'cosmic-sky', 'mirror-worlds'].includes(f.cosmology), 'layered cosmology': f => ['layered-realms', 'tower-world', 'world-tree'].includes(f.cosmology),
  'gates in the world': f => known(f.cosmology === 'multiverse-gates' || f.planes > 1), 'active gods': f => known(f.laws.has('gods-need-faith')),
  'beast habitat': f => known(f.scale !== 'settlement'),
};

/** @param {any} novel @param {any[]} nodes @param {any} node @param {any} lib @returns {Promise<Facts & { names: any }>} */
async function facts(novel, nodes, node, lib) {
  const up = [node]; for (let n = node; (n = nodes.find(x => x.id === n.parent)) && !up.includes(n);) up.push(n);
  const top = up[up.length - 1], laws = new Set(W.lawsAt(nodes, node.id, lib).laws.map(l => l.id)), body = up.find(n => n.scale === 'body');
  const people = body ? (await require('./peoples.cjs').view(novel, body.id, lib)).people : null;
  const factions = require('./factions.cjs').list(novel), cast = require('../builders/sheets.cjs').list(novel).filter((/** @type {any} */ s) => !s.draft), ties = cast.flatMap((/** @type {any} */ s) => (s.relations || []).map((/** @type {any} */ r) => r.type));
  const has = (/** @type {string} */ c) => [...laws].some(l => lib.laws.get(l)?.category === c);
  return {
    scale: node.scale, laws, cosmology: String(top.template || ''), planes: nodes.filter(n => n.scale === 'plane').length, peopled: !!people?.states.length || node.scale === 'settlement',
    states: [...(people?.states || []).map((/** @type {any} */ s) => s.type), ...factions.map(f => f.kind)], quarrels: [...(people?.relations || []), ...factions.flatMap(f => f.relations)].some((/** @type {any} */ r) => HOSTILE.includes(r.type)),
    orgs: new Set([...(people?.towns || []).flatMap((/** @type {any} */ t) => t.orgs), ...factions.map(f => f.kind)]), magic: has('magical'),
    souls: some(laws, ['souls-are-real', 'souls-carry-memory', 'afterlife-exists', 'reincarnation-cycle', 'soul-rejection']), enemies: ties.some((/** @type {string} */ t) => ['enemy', 'betrayed'].includes(t)), rivals: ties.includes('rival'), cast: cast.length,
    names: { up, people, factions, cast, who: require('./path.cjs').read(novel).who },
  };
}

/**
 * Eight patterns that can happen at the place, not eight of a kind. The same place and round give the same ones.
 * @param {any} node @param {Facts} f @param {any} lib @param {string[]} powers the templates the novel's power system came from @param {number} round @param {string[]} [taken] kept already
 */
function pick(node, f, lib, powers, round, taken = []) {
  const r = rng(childSeed(node.seed, `ideas:${round}`)), suits = SUITS[f.scale] || [];
  const all = [...lib.hooks.values()].filter(h => !taken.includes(h.id)).map(h => {
    const needs = h.needs.map((/** @type {string} */ n) => ({ text: n, ok: NEEDS[n]?.(f) ?? null }));
    return { h, needs, score: (suits.indexOf(h.scale) === 0 ? 2.5 : suits.includes(h.scale) ? 2 : 0) + needs.reduce((/** @type {number} */ s, /** @type {any} */ n) => s + (n.ok ? 1 : 0), 0) + (h.fitsPowerSystems.some((/** @type {string} */ p) => powers.includes(p)) ? 1 : 0) + r() * 2.5 };
  }).filter(x => x.needs.every((/** @type {any} */ n) => n.ok !== false));
  /** @type {any[]} */
  const out = [];
  while (out.length < CARDS && all.length) {
    const used = new Set(out.flatMap(x => x.h.tags)), worth = (/** @type {any} */ x) => x.score - (x.h.tags.some((/** @type {string} */ t) => used.has(t)) ? 1.5 : 0);
    all.sort((a, b) => worth(b) - worth(a)); out.push(all.shift());
  }
  return out.map(({ h, needs }) => ({ hook: h.id, title: h.name, text: h.premise, growth: h.growth, risk: h.risk, missing: needs.filter((/** @type {any} */ n) => !n.ok).map((/** @type {any} */ n) => n.text) }));
}

/** @param {any} novel @param {string} id @param {any} lib */
async function here(novel, id, lib) {
  const { nodes } = W.list(novel), node = nodes.find(n => n.id === id);
  if (!node) throw new Error('This place is no longer there.');
  const system = require('../builders/powers.cjs').get(novel).system;
  return { node, system, f: await facts(novel, nodes, node, lib), powers: (system?.from || []).map((/** @type {any} */ x) => (typeof x === 'string' ? x : x.id)) };
}
/** @param {any} novel @param {string} id @param {number} round @param {any} lib */
async function ideas(novel, id, round, lib) {
  const { node, f, powers } = await here(novel, id, lib);
  return pick(node, f, lib, powers, round, (node.hooks || []).map((/** @type {any} */ h) => h.hook));
}

const SYSTEM = `You help a novelist. You get a place of their story and up to ${CARDS} story patterns. Turn each pattern into a concrete idea for this place. Answer with JSON only.
Keep to what is given: use the names of the place, its states and factions, and never go against a law of the place. Don't invent a second main character, and don't decide how it ends.
hook: the id of the pattern, unchanged. title: at most 8 words. text: two or three plain sentences: what happens, who wants what, and why it concerns the main character.`;
const str = { type: 'string' };
const SCHEMA = { type: 'object', properties: { cards: { type: 'array', items: { type: 'object', properties: { hook: str, title: str, text: str }, required: ['hook', 'title', 'text'] } } }, required: ['cards'] };
const line = (/** @type {number} */ max) => z.string().transform(t => t.replace(/\s+/g, ' ').trim().slice(0, max)).pipe(z.string().min(1));
const Card = z.object({ hook: z.string(), title: line(90), text: line(700) });

/** @param {any} node @param {any} f @param {any} system @param {any[]} cards @param {any} lib @param {boolean} lean without the author's free text */
function prompt(node, f, system, cards, lib, lean) {
  const { up, people, factions, cast } = f.names, name = (/** @type {Map<string, any>} */ m, /** @type {string} */ id) => m.get(id)?.name || id;
  const states = people?.states || [], quarrels = (people?.relations || []).filter((/** @type {any} */ r) => r.type !== 'neutral').slice(0, 10);
  const mc = cast.find((/** @type {any} */ c) => c.id === f.names.who);
  return [
    `THE PLACE: ${node.name} (${node.scale}${node.template ? `, ${name(lib.celestial, node.template)}` : ''})`, up.length > 1 && `Inside: ${up.slice(1).map((/** @type {any} */ n) => n.name).join(' < ')}`, !lean && node.notes && `Notes: ${node.notes.slice(0, 800)}`,
    `Laws: ${[...f.laws].map(l => lib.laws.get(l)?.statement || l).join(' ')}`,
    states.length && `States: ${states.slice(0, 12).map((/** @type {any} */ s) => `${s.name} (${name(lib.polities, s.type)})`).join(', ')}`,
    quarrels.length && `Between them: ${quarrels.map((/** @type {any} */ r) => `${states[r.a]?.name} and ${states[r.b]?.name}: ${name(lib.relations, r.type)}`).join('; ')}`,
    factions.length && `Factions of the story: ${factions.slice(0, 12).map((/** @type {any} */ x) => `${x.name}${x.kind ? ` (${name(lib.polities.has(x.kind) ? lib.polities : lib.organizations, x.kind)})` : ''}`).join(', ')}`,
    !lean && mc && `The main character: ${mc.name}${mc.role ? `, ${mc.role}` : ''}`, !lean && system && `Power system: ${system.name}. ${String(system.summary || '').slice(0, 400)}`,
    `\nPATTERNS (id: name. what it is; what it gives; what it risks):\n${cards.map(c => `${c.hook}: ${c.title}. ${c.text} Gives: ${c.growth}. Risk: ${c.risk}.`).join('\n')}`,
  ].filter(Boolean).join('\n');
}

/**
 * The same ideas, worded for the place by Claude or a local model. A pattern it leaves out or spoils keeps its plain words.
 * @param {any} novel @param {string} id @param {number} round @param {any} lib @param {{ ask: (q: any) => Promise<any>, by: string, signal?: AbortSignal | undefined, onCards?: (cards: any[]) => void }} deps `onCards`: all patterns, with the ideas that are there already (ADR 177)
 */
async function worded(novel, id, round, lib, { ask, by, signal, onCards }) {
  const { node, f, system, powers } = await here(novel, id, lib), cards = pick(node, f, lib, powers, round, (node.hooks || []).map((/** @type {any} */ h) => h.hook));
  const text = [false, true].map(lean => prompt(node, f, system, cards, lib, lean)).find(t => !minorGate.isSexual(t));
  if (!text) throw Object.assign(new Error('The names of this place or its factions have sexual wording, so no ideas are made for it.'), { code: 'CLAUDE_BLOCKED' });
  const given = new Map(), now = () => cards.map(c => { const g = given.get(c.hook); return g ? { ...c, title: g.title, text: g.text, own: true } : c; });
  const take = (/** @type {any} */ raw) => { const r = Card.safeParse(raw); if (!r.success || given.has(r.data.hook) || minorGate.isSexual(`${r.data.title} ${r.data.text}`)) return false; given.set(r.data.hook, r.data); return true; };
  const value = await ask({ purpose: PURPOSE, system: SYSTEM, prompt: text, schema: SCHEMA, by, signal, ...(onCards ? { onItem: (/** @type {any} */ raw) => { if (take(raw)) onCards(now()); } } : {}) });
  for (const raw of Array.isArray(value?.cards) ? value.cards : []) take(raw);
  const out = now();
  if (!out.some(c => /** @type {any} */ (c).own)) throw new Error('The AI gave no idea that can be used. Try again, or keep one of the patterns.');
  return out;
}

module.exports = { NEEDS, SCHEMA, facts, pick, ideas, worded };
