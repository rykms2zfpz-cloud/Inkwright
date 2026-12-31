// The chooser of the story setup (ADR 122): what it picks fits, what the author touched stays, and it all reaches the plan.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as G from '../src/suggest.js';
import { pick, toggleGenre } from '../src/storySetup.js';
import { keptOf, random } from '../src/storyCards.js';
const require = createRequire(import.meta.url);
const blueprint = require('../electron/core/blueprint.cjs');
const planner = require('../electron/core/planner.cjs');
const minorGate = require('../electron/ai/minorGate.cjs');
const knowledge = require('../electron/core/knowledge.cjs');
const { Blueprint } = require('../electron/builders/schemas.cjs');

const lib = blueprint.defaultLib(), view = blueprint.library(lib), byId = lib.byId, P = view.parts;
const story = (/** @type {string[]} */ ...genres) => genres.reduce((b, g) => toggleGenre(b, byId.get(g)), blueprint.fresh(lib));
const step = (/** @type {string} */ id) => lib.steps.find((/** @type {any} */ s) => s.id === id);
const ctx = (/** @type {any} */ bp, seed = 'a') => { const c = blueprint.check(bp, lib); return { lib: view, byId, scores: c.scores, tags: /** @type {string[]} */ (c.facts.tags), rnd: random(seed) }; };
/** Every page that applies, filled. */
const whole = (/** @type {any} */ bp, seed = 'a') => { for (const s of lib.steps) { const c = blueprint.check(bp, lib); if (!c.visibleSteps.includes(s.id)) continue; if (s.id === 'step.ladder') bp = pick(bp, s.id, byId.get(c.scores.ladder[0].id)); bp = G.suggestStep(bp, s, ctx(bp, seed)); } return bp; };

test('the libraries: every arc has ideas, every part has plenty, nothing sexual, no banned names', () => {
  const have = new Set(P.families.flatMap((/** @type {any} */ f) => f.arcs));
  for (const a of lib.byKind.arc) assert.ok(have.has(a.id), `${a.id} has no ideas`);
  for (const a of have) assert.ok(byId.has(a), `${a} is no arc`);
  for (const f of P.families) if (f.arcs.length) for (const p of ['places', 'questions', 'events', 'foes', 'climaxes', 'hooks']) assert.ok(f.parts[p]?.length >= 4, `${f.id}: ${p}`);
  const tags = new Set(lib.items.flatMap((/** @type {any} */ i) => i.tags));
  const all = [...P.families.flatMap((/** @type {any} */ f) => Object.values(f.parts).flat()), ...Object.values(P.cast.parts).flat(), ...P.cast.names, ...P.ladder.namings, ...P.ladder.signs, ...P.ladder.costs, ...P.character.causes, ...view.acts.flatMap((/** @type {any} */ a) => a.decks.flatMap((/** @type {any} */ d) => d.cards))];
  for (const c of all) for (const t of c.tags) assert.ok(tags.has(t), `no genre, System or arc has the tag "${t}" (${c.title || c.id})`);
  assert.ok(all.length > 3500, String(all.length));
  const text = JSON.stringify(P);
  assert.equal(minorGate.isSexual(text), false);
  for (const n of knowledge.bannedNames) assert.ok(!new RegExp(`\\b${n}\\b`, 'i').test(text), n);
  for (let level = 1; level <= 12; level++) assert.ok(P.ladder.feats.filter((/** @type {any} */ f) => f.level === level).length >= 6);
});

test('choosing: what fits comes first, a cozy story gets no horror, the same chance gives the same pick', () => {
  const pool = view.acts.flatMap((/** @type {any} */ a) => a.decks.flatMap((/** @type {any} */ d) => d.cards));
  const cozy = G.choose(pool, { tags: ['cozy', 'slice-of-life'], n: 60, rnd: random('x') });
  assert.ok(cozy.filter(c => c.tags?.includes('cozy')).length > 20);
  assert.ok(cozy.filter(c => c.tags?.length && !c.tags.includes('cozy') && c.tags.some(t => ['grimdark', 'horror'].includes(t))).length <= 2);
  assert.deepEqual(G.choose(pool, { tags: ['space'], n: 5, rnd: random('y') }), G.choose(pool, { tags: ['space'], n: 5, rnd: random('y') }));
  assert.ok(!G.choose(pool, { tags: [], n: pool.length, rnd: random('z'), not: [pool[0].title] }).some(c => c.title === pool[0].title));
});

test('a page is filled once; "again" only replaces what the author has not touched', () => {
  const s = step('step.world'), bp = G.suggestStep(story('genre.epic'), s, ctx(story('genre.epic')));
  for (const d of s.decks) assert.ok(keptOf(bp, d).length >= 1 && keptOf(bp, d).every((/** @type {any} */ c) => c.auto), d);
  assert.deepEqual(bp.suggested, ['step.world']);
  const mine = [{ title: 'My own law', text: '' }], kept = G.setIdeas(bp, 'wr-law', mine);
  const again = G.suggestStep(kept, s, ctx(kept, 'b'), true);
  assert.deepEqual(keptOf(again, 'wr-law')[0], mine[0]);
  assert.notDeepEqual(keptOf(again, 'wr-food'), keptOf(bp, 'wr-food'));
  assert.ok(G.hasAuto(again, s) && !G.hasAuto(G.keepAll(again, s), s));
  assert.deepEqual(G.clearStep(again, s).cards, []);
  assert.equal(Blueprint.safeParse(again).success, true);
});

test('a ladder: names over the whole list, stronger step by step, more people below than above', () => {
  const o = { naming: 'metals', count: 5, style: 'magic', top: 9, tags: ['litrpg'], price: 'always' };
  const t = G.buildLadder(P.ladder, o, random('a'));
  assert.deepEqual([t[0].name, t[4].name, t.length], ['Copper', 'Starmetal', 5]);
  assert.ok(t.every(x => x.feat && x.share && x.sign) && !t[0].cost && t[1].cost);
  assert.equal(P.ladder.feats.find((/** @type {any} */ f) => f.text === t[4].feat).level, 9);
  assert.equal(new Set(t.map(x => x.sign)).size, 5);
  const kept = G.fillTiers([{ name: 'A', feat: 'Mine' }, { name: 'B' }], P.ladder, o, random('b'));
  assert.deepEqual([kept[0].feat, !!kept[1].feat], ['Mine', true]);
});

test('arcs: a whole story in story order, as long as the target, each with a place, events in order and an end', () => {
  let bp = story('genre.cultivation'); bp = { ...bp, length: { ...bp.length, words: 3000000, tier: 'length.serial' } };
  const next = G.suggestStep(bp, step('step.arcs'), ctx(bp));
  assert.ok(next.arcs.length >= 3 && next.arcs.length <= 12, String(next.arcs.length));
  const at = next.arcs.map((/** @type {any} */ a) => byId.get(a.fromTemplate.id).placement.typical);
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
  const total = next.arcs.reduce((/** @type {number} */ n, /** @type {any} */ a) => n + a.words, 0);
  assert.ok(Math.abs(total - 3000000) < 100000, String(total));
  for (const a of next.arcs) {
    for (const p of G.ARC_PARTS) assert.ok(a.parts[p.key]?.length >= 1, `${a.name}: ${p.key}`);
    const phases = a.parts.events.map((/** @type {any} */ e) => P.families.flatMap((/** @type {any} */ f) => f.parts.events || []).find((/** @type {any} */ x) => x.id === e.id).phase);
    assert.deepEqual(phases, [...phases].sort());
  }
  const titles = G.arcTitles(next);
  assert.ok(new Set(titles).size > titles.length * 0.9, 'hardly anything twice');
});

test('the cast: a friend, a challenge and an enemy; names nobody has twice; the youngest are never somebody to love', () => {
  for (const [genre, seed] of [['genre.epic', 'a'], ['genre.romantasy', 'b'], ['genre.cultivation', 'c'], ['genre.cozy', 'd'], ['genre.academy', 'e']]) {
    const bp0 = story(genre), bp = G.suggestStep(bp0, step('step.cast'), ctx(bp0, seed));
    assert.equal(bp.company.length, G.castSize(bp.length.words));
    assert.ok(bp.company.some((/** @type {any} */ m) => m.side === 'foe') && bp.company.some((/** @type {any} */ m) => m.side === 'ally'));
    assert.equal(new Set(bp.company.map((/** @type {any} */ m) => m.name)).size, bp.company.length);
    for (const role of P.cast.parts.roles.filter((/** @type {any} */ r) => r.tags.includes('romance'))) for (let i = 0; i < 8; i++) {
      const p = G.newPerson(bp, P.cast, role, { tags: ['romance', 'academy'], rnd: random(`${role.id}${i}`) });
      assert.ok(!/10|16/.test(p.parts.age[0].title), `${role.id}: ${p.parts.age[0].title}`);
    }
    const mine = { ...bp, company: [{ ...bp.company[0], auto: undefined, name: 'Mine' }, ...bp.company.slice(1)] };
    const again = G.suggestCast(mine, P.cast, { tags: [], rnd: random('q') }, true);
    assert.equal(again.company[0].name, 'Mine');
    assert.notEqual(again.company[1].name, bp.company[1].name);
  }
});

test('a whole story without AI: every page filled, valid, and nearly all of it lands in the plan', () => {
  for (const genres of [['genre.litrpg', 'genre.academy', 'genre.crafting-litrpg', 'genre.epic'], ['genre.romantasy'], ['genre.mystery-horror'], ['genre.cozy'], ['genre.space-opera'], ['genre.superhero', 'genre.time-loop'], ['genre.sea', 'genre.comic'], ['genre.sports'], ['genre.second-life', 'genre.villain-lead'], ['genre.exploration-sf', 'genre.steampunk']]) {
    const bp = whole(story(...genres));
    const r = Blueprint.safeParse(bp);
    assert.ok(r.success, r.success ? '' : JSON.stringify(r.error.issues.slice(0, 3)));
    const s = planner.fresh('T');
    blueprint.applySeeds(s, blueprint.seeds(r.data, lib), planner);
    for (const k of ['core.tone', 'world.power', 'world.society', 'world.everyday', 'world.calendar', 'plan.start', 'plan.finale', 'plan.fixed', 'plan.resolutions', 'style.voice', 'style.description']) assert.ok(s.values[k], `${genres}: ${k}`);
    for (const l of ['characters', 'cast', 'rules', 'places', 'factions', 'arcs', 'history', 'interludes', 'banned', 'mysteries', 'threads']) assert.ok(s.lists[l]?.length, `${genres}: ${l}`);
    const arc = s.lists.arcs[0].fields;
    assert.match(arc.goal, /What happens: 1\. /);
    for (const k of ['question', 'antagonist', 'newworld', 'climax', 'hook']) assert.ok(arc[k], `${genres}: ${k}`);
    if (s.lists.tiers?.length) assert.ok(s.lists.tiers[1].fields.abilities && !s.lists.tiers[1].fields.limit);   // no answer about costs, no costs (F5)
    const people = r.data.company.filter((/** @type {any} */ m) => m.important).map((/** @type {any} */ m) => m.name);
    const told = JSON.stringify(s.lists.arcs);
    for (const n of people) assert.ok(told.includes(n), `${n} has a part in an arc`);
    assert.ok(s.lists.relationships.some((/** @type {any} */ x) => x.name.endsWith(`& ${people[0]}`)) && s.lists.antagonists.length >= 3);
    const must = require('../electron/core/checks.cjs').planIssues(s).filter((/** @type {any} */ c) => c.level === 'error' || c.severity === 'error');
    assert.deepEqual(must.map((/** @type {any} */ c) => c.text), [], genres.join());
    assert.ok(blueprint.compile(r.data, lib, { audience: 'claude' }).tokens <= blueprint.BUDGET.claude);
  }
});
