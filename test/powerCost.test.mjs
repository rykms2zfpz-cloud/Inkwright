// Power without a cost (F5, ADR 174): nobody asks for a price, suggests one or misses one, unless the author wants it.
import { describe, expect, test } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as G from '../src/suggest.js';
import { pick, toggleGenre } from '../src/storySetup.js';
import { dealStory, keptOf, random } from '../src/storyCards.js';
const require = createRequire(import.meta.url);
const blueprint = require('../electron/core/blueprint.cjs'), planner = require('../electron/core/planner.cjs'), checks = require('../electron/core/checks.cjs'), cost = require('../electron/core/cost.cjs');
const knowledge = require('../electron/core/knowledge.cjs'), catalog = require('../electron/core/catalog.cjs'), ol = require('../electron/core/outline.cjs'), scenes = require('../electron/core/outlineScenes.cjs'), director = require('../electron/core/director.cjs');
const { Blueprint } = require('../electron/builders/schemas.cjs'), { createNovel } = require('../electron/core/novel.cjs');

const lib = blueprint.defaultLib(), view = blueprint.library(lib), byId = lib.byId;
const step = (/** @type {string} */ id) => lib.steps.find((/** @type {any} */ s) => s.id === id);
const o = (/** @type {any} */ bp, seed = 'a') => { const c = blueprint.check(bp, lib); return { lib: view, byId, scores: c.scores, tags: c.facts.story, basis: c.basis, rnd: random(seed) }; };
/** A whole setup, every page filled, with the answer given before. */
function whole(/** @type {string} */ genre, /** @type {string} */ answer, seed = 'a') {
  let bp = toggleGenre(blueprint.fresh(lib), byId.get(genre));
  if (answer) bp = { ...bp, powerCost: answer };
  for (const s of lib.steps) {
    const c = blueprint.check(bp, lib);
    if (!c.visibleSteps.includes(s.id)) continue;
    if (s.id === 'step.ladder') bp = pick(bp, s.id, byId.get(c.scores.ladder[0].id));
    bp = G.suggestStep(bp, s, o(bp, seed));
  }
  return bp;
}
const planOf = (/** @type {any} */ bp) => { const s = planner.fresh('T'); blueprint.applySeeds(s, blueprint.seeds(bp, lib), planner); return s; };
/** What says that power or winning takes something. "The price of rope" and "a paid job" are a story's own business. */
const PRICE = /power(?: [a-z]+){0,3} (?:costs|has a cost|has a price)|costs? on power|cost-scaling|costs? (?:and|or) limits?|every win costs|victor(?:y|ies) costs?|with(?:out)? (?:a )?costs?\b|costs? of (?:power|magic)|has a (?:price|cost)\b|what (?:it|magic|power) costs/i;
const GENRES = lib.byKind.genre.map((/** @type {any} */ g) => g.id);

describe('no price, or no answer', () => {
  test.each(['', 'no'])('answer "%s": nothing in any genre asks for a cost, warns about it or puts one in', answer => {
    for (const genre of GENRES) {
      const bp = whole(genre, answer), at = `${genre} ${answer || 'open'}`;
      expect(Blueprint.safeParse(bp).success, at).toBe(true);
      expect(bp.ladder?.tiers.some((/** @type {any} */ t) => t.cost) || false, at).toBe(false);
      expect(keptOf(bp, 'world-cost'), at).toEqual([]);
      const s = planOf(bp), sd = blueprint.seeds(bp, lib);
      for (const list of Object.values(sd.lists)) for (const e of /** @type {any[]} */ (list)) expect(e.fields.cost, `${at}: ${e.name}`).toBeUndefined();
      const picked = [...(bp.arcs || []).map((/** @type {any} */ a) => a.fromTemplate?.id), ...bp.people.map((/** @type {any} */ p) => p.fromTemplate?.id), ...bp.tropes.map((/** @type {any} */ t) => t.fromTemplate?.id)].filter(Boolean);
      for (const id of picked) expect(byId.get(id).tags.some((/** @type {string} */ t) => ['cost', 'hard-wins'].includes(t)), `${at}: ${id}`).toBe(false);
      const texts = { seeds: JSON.stringify(sd), prompt: planner.system(s, blueprint.compile(bp, lib, { budget: 100000 }).text), start: blueprint.startBlock(bp, lib), digest: planner.digest(s), issues: JSON.stringify(checks.planIssues(s)) };
      for (const [k, t] of Object.entries(texts)) { expect(t.match(PRICE)?.[0], `${at}: ${k}`).toBeUndefined(); expect(t, `${at}: ${k}`).not.toMatch(/\[\[|\]\]/); }
      expect(checks.planIssues(s).some((/** @type {any} */ i) => i.id === 'power-limit'), at).toBe(false);
    }
  });

  test('the check of the plan and the list of what is missing do not know the word', () => {
    for (const s of [{ powerCost: 'no' }, {}]) {
      for (const a of knowledge.areas(cost.marks(s))) expect(`${a.focus}\n${a.reference}`.match(PRICE)?.[0], a.title).toBeUndefined();
    }
    expect(catalog.list('rules').required).toEqual(['rule']);
    expect(catalog.compact(true)).not.toMatch(/\bcosts?\b/i);
    const s = planner.fresh('T');
    planner.upsert(s, 'rules', 'Two sources', undefined, { rule: 'Nobody holds two powers.' });
    expect(planner.digest(s)).not.toMatch(/cost/i);
  });

  test('the scene plan and the chapter prompts: the rule is there, a cost is not', async () => {
    const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-cost-')), 'Cost'), bp = whole('genre.progression', 'no'), s = planOf(bp);
    novel.store('setup.json', s); planner.writeDocs(novel, s);
    ol.save(novel, { version: 2, story: { text: 'The hero climbs.', rev: 1 }, arcs: [], chapters: [{ number: 1, title: 'One', summary: 'The first step.', happens: ['They train.'], purpose: '' }], follow: true, total: 1 });
    /** @type {string[]} */ const sent = [];
    await scenes.make(novel, { plan: planner.digest(s), words: 2000, numbers: [1] }, { by: 'test', ask: async r => { sent.push(r.system, r.prompt); return { scenes: [{ title: 'A', summary: 'They train.' }] }; } });
    const told = [...sent, JSON.stringify(director.context(novel, []))].join('\n');
    expect(sent.length).toBeGreaterThan(1);
    expect(told.match(PRICE)?.[0]).toBeUndefined();
    expect(told).toContain('Power is simply good here');
  });
});

describe('with an answer', () => {
  test('"Yes, always" is what it was: a cost on every step above the first, cards about it, the prompt, the warning, the audit', () => {
    const bp = whole('genre.progression', 'always'), s = planOf(bp);
    expect(bp.ladder.tiers.slice(1).every((/** @type {any} */ t) => t.cost) && !bp.ladder.tiers[0].cost).toBe(true);
    expect(keptOf(bp, 'world-cost').length).toBeGreaterThan(0);
    expect(s.lists.rules.some((/** @type {any} */ r) => r.fields.cost)).toBe(true);
    expect(planner.system(s)).toMatch(/required rule, cost/);
    expect(blueprint.compile(bp, lib, { budget: 100000 }).text).toMatch(/put costs on power/);
    expect(knowledge.areas(cost.marks(s)).map((/** @type {any} */ a) => a.reference).join()).toMatch(/costs that scale/i);
    const bare = planner.fresh('T'); Object.assign(bare, { powerCost: 'always' }); planner.set(bare, 'world.power', 'Light, drawn from the sea.');
    expect(checks.planIssues(bare).some((/** @type {any} */ i) => i.id === 'power-limit')).toBe(true);
  });

  test('"Sometimes" is for the big steps, "Only effort" is work and time and never a part of somebody', () => {
    const some = whole('genre.progression', 'sometimes').ladder.tiers.map((/** @type {any} */ t) => !!t.cost), n = some.length, from = Math.ceil((n * 2) / 3);
    expect(some).toEqual(some.map((/** @type {any} */ _x, /** @type {number} */ i) => i >= from));
    const work = view.parts.ladder.costs.filter((/** @type {any} */ c) => c.lean?.includes('effort')).map((/** @type {any} */ c) => c.title), bp = whole('genre.progression', 'effort');
    expect(work.length).toBeGreaterThanOrEqual(15);
    for (const t of bp.ladder.tiers.slice(1)) expect(work).toContain(t.cost);
    expect(keptOf(bp, 'world-cost')).toEqual([]);
    expect(blueprint.compile(bp, lib, { budget: 100000 }).text).not.toMatch(/put costs on power/);
  });

  test('changing the answer takes the wizard’s own costs along and leaves the author’s', () => {
    let bp = whole('genre.progression', 'always');
    bp = { ...bp, ladder: { ...bp.ladder, tiers: bp.ladder.tiers.map((/** @type {any} */ t, /** @type {number} */ i) => (i === 2 ? { ...t, cost: 'A promise to the river' } : t)) }, cards: [...bp.cards.filter((/** @type {any} */ p) => p.deck !== 'world-cost'), { deck: 'world-cost', items: [{ title: 'It hums', text: 'All night.' }, { title: 'It shortens life', text: '', auto: true }] }] };
    const no = G.setPrice(bp, 'no', view, o(bp));
    expect(no.ladder.tiers.map((/** @type {any} */ t) => t.cost).filter(Boolean)).toEqual(['A promise to the river']);
    expect(keptOf(no, 'world-cost').map((/** @type {any} */ c) => c.title)).toEqual(['It hums']);
    expect(no.ladder.tiers.map((/** @type {any} */ t) => t.feat)).toEqual(bp.ladder.tiers.map((/** @type {any} */ t) => t.feat));
    const open = G.setPrice(no, '', view, o(no));
    expect('powerCost' in open).toBe(false);
    const again = G.setPrice(open, 'always', view, o(open)).ladder.tiers;
    expect([again[2].cost, again.slice(1).every((/** @type {any} */ t) => t.cost)]).toEqual(['A promise to the river', true]);
  });

  test('a limit is no cost: what power can never do is asked in every case, and lands in the rule itself', () => {
    for (const answer of ['', 'no', 'always']) {
      const bp = whole('genre.epic', answer), limit = keptOf(bp, 'world-limit');
      expect(limit.length, answer).toBeGreaterThan(0);
      const rule = blueprint.seeds(bp, lib).lists.rules.find((/** @type {any} */ r) => r.name === limit[0].title);
      expect(rule.fields.rule).toContain(limit[0].title);
      expect(rule.fields.cost).toBeUndefined();
    }
  });

  test('the answer is part of the story so far; no kept card can set it', () => {
    const bp = whole('genre.epic', 'always');
    expect(blueprint.check(bp, lib).facts.because.cost.text).toBe('because power costs something here');
    const kept = { ...bp, powerCost: undefined, cards: bp.cards.map((/** @type {any} */ p) => ({ ...p, items: p.items.map((/** @type {any} */ { auto: _a, ...c }) => c) })) };
    expect(blueprint.check(kept, lib).facts.story).not.toContain('cost');
    expect(blueprint.check(bp, lib).basis[step('step.arcs').id]).toContain('tag:hard-wins');
  });

  test('a setup from before keeps its texts: costs on the steps, cards about costs, and the plan', () => {
    const { powerCost: _p, ...old } = whole('genre.progression', 'always');
    const bp = Blueprint.parse(JSON.parse(JSON.stringify(old))), s = planOf(bp);
    expect(bp.ladder.tiers.map((/** @type {any} */ t) => t.cost)).toEqual(old.ladder.tiers.map((/** @type {any} */ t) => t.cost));
    expect(keptOf(bp, 'world-cost')).toEqual(keptOf(old, 'world-cost'));
    expect(s.lists.rules.some((/** @type {any} */ r) => r.fields.cost)).toBe(true);
    expect(s.lists.tiers.at(-1).fields.limit).toBeTruthy();
  });
});

test('the story cards alone: "Fill the rest for me" answers no question about a price nobody asked for', () => {
  const acts = view.acts.filter((/** @type {any} */ a) => !a.more), bp = blueprint.fresh(lib);
  const priced = (/** @type {any} */ b) => b.cards.flatMap((/** @type {any} */ p) => p.items.map((/** @type {any} */ i) => view.acts.flatMap((/** @type {any} */ a) => a.decks).find((/** @type {any} */ d) => d.id === p.deck).cards.find((/** @type {any} */ c) => c.id === i.id))).filter((/** @type {any} */ c) => c.lean?.some((/** @type {string} */ t) => ['cost', 'hard-wins'].includes(t)));
  for (let i = 0; i < 40; i++) {
    const open = dealStory(bp, G.asked(bp, acts), [], random(`d${i}`));
    expect([keptOf(open, 'world-cost').length, keptOf(open, 'world-limit').length > 0, priced(open)]).toEqual([0, true, []]);
  }
  const paid = { ...bp, powerCost: 'always' };
  expect(keptOf(dealStory(paid, G.asked(paid, acts), ['cost', 'hard-wins'], random('x')), 'world-cost').length).toBeGreaterThan(0);
});
