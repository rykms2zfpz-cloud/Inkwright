// Start anywhere, in any order (F2, ADR 174): what the author has decides the first page, a tick means answered, pages can
// be moved, and the genre can wait and is suggested later from what was kept.
import { test, expect } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BEGIN, begin, edited, genreFit, hasContent, isAnswered, movePage, nextOpen, orderOf, passed, withFit } from '../src/setupOrder.js';
import { suggestStep } from '../src/suggest.js';
import { toggleCard, random, setKept } from '../src/storyCards.js';
import { toggleGenre } from '../src/storySetup.js';
const require = createRequire(import.meta.url);
const blueprint = require('../electron/core/blueprint.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
const lib = blueprint.defaultLib(), view = blueprint.library(lib), byId = new Map(view.items.map((/** @type {any} */ i) => [i.id, i]));
const steps = view.steps;
const step = (/** @type {string} */ id) => steps.find((/** @type {any} */ s) => s.id === id);
const deck = (/** @type {string} */ id) => view.acts.flatMap((/** @type {any} */ a) => a.decks).find((/** @type {any} */ d) => d.id === id);
const visible = (/** @type {any} */ bp) => { const v = blueprint.check(bp, lib).visibleSteps; return orderOf(steps, bp).filter((/** @type {string} */ id) => v.includes(id) && id !== 'step.cards'); };
const suggested = (/** @type {any} */ bp, /** @type {string} */ id) => { const c = blueprint.check(bp, lib); return suggestStep(bp, step(id), { lib: view, byId, scores: c.scores, tags: /** @type {string[]} */ (c.facts.tags), rnd: random('o') }); };
const keep = (/** @type {any} */ bp, /** @type {string} */ id, /** @type {string} */ title) => toggleCard(bp, deck(id), deck(id).cards.find((/** @type {any} */ c) => c.title === title));
const novel = () => createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-order-')));

test('what the author already has decides the first page; no choice puts the genre before it, except the genre itself and nothing yet', () => {
  expect(BEGIN.map(b => b.title)).toEqual(['A character', 'A feel', 'A world', 'A genre', 'A scene or an ending', 'Nothing yet']);
  const first = Object.fromEntries(BEGIN.map(b => [b.id, begin(blueprint.fresh(lib), steps, b.id).step]));
  expect(first).toEqual({ hero: 'step.hero', feel: 'step.promise', world: 'step.world', genre: 'step.genre', scene: 'step.road', nothing: 'step.genre' });
  const bp = begin(blueprint.fresh(lib), steps, 'hero'), v = visible(bp);
  expect(v.slice(0, 2)).toEqual(['step.start', 'step.hero']);
  expect(v.indexOf('step.genre')).toBeGreaterThan(1);
  expect(v.at(-1)).toBe('step.review');
  expect([...orderOf(steps, bp)].sort()).toEqual(steps.map((/** @type {any} */ s) => s.id).sort());
});

test('start with the hero, skip the genre, go out of order, close, reopen: everything is as it was', () => {
  const n = novel();
  let bp = begin(blueprint.fresh(lib), steps, 'hero');
  bp = suggested(bp, 'step.hero');
  expect(isAnswered(bp, step('step.hero'))).toBe(false);          // suggested, but the author has not said anything yet
  bp = edited(keep(bp, 'hero-want', 'To go home'), steps, 'step.hero');
  expect(isAnswered(bp, step('step.hero'))).toBe(true);
  bp = passed(bp, steps, 'step.genre');                           // "Continue" on the genre page without a genre
  expect(isAnswered(bp, step('step.genre'))).toBe(false);         // no tick: nothing was answered
  expect(nextOpen(bp, steps, visible(bp), 'step.hero')).not.toBe('step.genre');   // and it is not asked again and again
  bp = edited(keep({ ...bp, step: 'step.road' }, 'ending', 'A quiet life'), steps, 'step.road');
  bp = movePage(bp, steps, visible(bp), 'step.road', -1);
  const saved = blueprint.save(n, bp, lib);
  const again = blueprint.load(n).blueprint;
  expect(again).toEqual(saved);
  expect(again.step).toBe('step.road');
  expect(visible(again)).toEqual(visible(bp));
  expect(steps.filter((/** @type {any} */ s) => isAnswered(again, s)).map((/** @type {any} */ s) => s.id)).toEqual(['step.hero', 'step.road']);
  expect(blueprint.seeds(again, lib).lists.characters[0].fields.want).toMatch(/To go home/);   // and planning works without a genre
  expect(blueprint.compile(again, lib, {}).text).not.toMatch(/Genre/);
});

test('Continue goes to the next page in the author\'s order that is not answered, comes back to those before, and ends at the review', () => {
  let bp = begin(blueprint.fresh(lib), steps, 'genre');
  bp = edited(toggleGenre(bp, byId.get('genre.epic'), byId), steps, 'step.genre');
  const v = visible(bp);
  expect(nextOpen(bp, steps, v, 'step.genre')).toBe('step.promise');
  bp = edited(keep(bp, 'feel', deck('feel').cards[0].title), steps, 'step.promise');
  expect(nextOpen(bp, steps, v, 'step.genre')).not.toBe('step.promise');
  const seen = [];
  let at = 'step.arcs';
  for (let i = 0; i < 40 && at !== 'step.review'; i++) { bp = passed(bp, steps, at); at = nextOpen(bp, steps, v, at); seen.push(at); }
  expect(seen.at(-1)).toBe('step.review');
  expect(seen).toContain('step.world');                                        // skipped on the way to the arcs, asked at the end
  expect(new Set(seen).size).toBe(seen.length);
  expect(nextOpen({ ...bp, answered: [], unresolved: ['step.promise'] }, steps, v, 'step.genre')).not.toBe('step.promise');   // left to the brainstorm
});

test('clearing a page takes its tick away; a page is moved among the visible ones, never before the start or after the review', () => {
  let bp = begin(blueprint.fresh(lib), steps, 'hero');
  bp = edited(keep(bp, 'hero-want', 'To go home'), steps, 'step.hero');
  bp = edited({ ...bp, cards: [] }, steps, 'step.hero');
  expect(isAnswered(bp, step('step.hero'))).toBe(false);
  const v = visible(bp), at = v.indexOf('step.length');
  const up = movePage(bp, steps, v, 'step.length', -1);
  expect(visible(up).indexOf('step.length')).toBe(at - 1);
  expect(visible(movePage(up, steps, visible(up), 'step.length', 1))).toEqual(v);
  expect(movePage(bp, steps, v, v[1], -1)).toBe(bp);
  expect(movePage(bp, steps, v, v.at(-2), 1)).toBe(bp);
  expect(movePage(bp, steps, v, 'step.review', -1)).toBe(bp);
});

test('pages that need a genre come when they apply, at their place in the author\'s order, and nobody is moved', () => {
  let bp = begin(blueprint.fresh(lib), steps, 'world');
  expect(visible(bp)).not.toContain('step.system');
  const before = visible(bp);
  const now = toggleGenre({ ...bp, step: 'step.genre' }, byId.get('genre.litrpg'), byId);
  expect(now.step).toBe('step.genre');
  expect(visible(now)).toContain('step.system');
  expect(visible(now).filter((/** @type {string} */ id) => before.includes(id))).toEqual(before.filter((/** @type {string} */ id) => visible(now).includes(id)));
});

test('an old setup, saved before there was an order, opens unchanged: the library order, and what it holds counts as answered', () => {
  let old = toggleGenre({ ...blueprint.fresh(lib), step: 'step.promise' }, byId.get('genre.epic'), byId);
  old = keep(old, 'feel', deck('feel').cards[0].title);
  const n = novel(); blueprint.save(n, old, lib);
  const bp = blueprint.load(n).blueprint;
  expect(Object.keys(bp).filter(k => ['order', 'answered', 'begin'].includes(k))).toEqual([]);
  expect(orderOf(steps, bp)).toEqual(steps.map((/** @type {any} */ s) => s.id));
  expect(isAnswered(bp, step('step.genre')) && isAnswered(bp, step('step.promise'))).toBe(true);
  expect(isAnswered(bp, step('step.world'))).toBe(false);
  // and the first change keeps those ticks
  expect(isAnswered(edited(keep(bp, 'world-gods', deck('world-gods').cards[0].title), steps, 'step.world'), step('step.promise'))).toBe(true);
});

test('a page the library adds later gets its place next to its neighbour, also in an order of one\'s own', () => {
  const bp = { ...begin(blueprint.fresh(lib), steps, 'hero') };
  bp.order = bp.order.filter((/** @type {string} */ id) => id !== 'step.plan').concat('step.gone');
  const o = orderOf(steps, bp);
  expect(o[o.indexOf('step.plan') - 1]).toBe('step.road');
  expect(o).not.toContain('step.gone');
});

test('every page knows when it has something on it', () => {
  const bp = blueprint.fresh(lib);
  for (const s of steps) expect(hasContent(bp, s), s.id).toBe(false);
  expect(hasContent({ ...bp, romance: { heat: 2, promise: 'none' } }, step('step.romance'))).toBe(true);
  expect(hasContent({ ...bp, picks: [{ step: 'step.stakes', items: [{ fromTemplate: null, values: [{ key: 'shape', value: 'episodic' }], mode: 'chosen' }] }] }, step('step.stakes'))).toBe(true);
});

test('the genre is suggested from what the author kept, with the reason; what the wizard suggested by itself does not count', () => {
  const bp = begin(blueprint.fresh(lib), steps, 'hero');
  expect(genreFit(bp, view)).toEqual([]);
  expect(genreFit(suggested(suggested(bp, 'step.hero'), 'step.people'), view)).toEqual([]);
  const ship = keep(keep(bp, 'hero-start', "A ship's cook"), 'opening', 'A ship without a crew comes into the harbour');
  const fit = genreFit(ship, view);
  expect(fit[0].id).toBe('genre.sea');
  expect(fit[0].why).toContain("A ship's cook");
  const cards = withFit(blueprint.check(ship, lib).scores.genre, fit, ship);
  expect(cards.filter(c => c.recommended).map(c => c.id)).toEqual(fit.slice(0, 3).map(f => f.id).sort((a, b) => cards.findIndex(c => c.id === a) - cards.findIndex(c => c.id === b)));
  expect(cards.some(c => c.unusual)).toBe(false);                      // no size is chosen, so none is unusual for it
  const villain = { ...bp, people: [{ fromTemplate: { id: 'protagonist.villain-protagonist', version: 1 }, values: [], mode: 'chosen' }] };
  expect(genreFit(villain, view).slice(0, 3).map(f => f.id)).toContain('genre.villain-lead');
  // words of one's own count, too
  expect(genreFit(setKept(bp, 'hero-start', [{ title: 'A steampunk tinkerer', text: '' }]), view)[0].id).toBe('genre.steampunk');
});
