// Story Setup Wizard (ADR 057): the renderer's pure helpers, run against the shipped library.
import { test, expect } from 'vitest';
import { createRequire } from 'node:module';
import { nav, nextLabel, backLabel, toggleGenre, pick, chosen, leaveOpen, preselect, history, debounce, summary } from '../src/storySetup.js';
const require = createRequire(import.meta.url);
const lib = require('../electron/core/storySetup.cjs').load();
const blueprint = require('../electron/core/blueprint.cjs');
const it = (/** @type {string} */ id) => lib.byId.get(id);
const fresh = () => blueprint.fresh(lib);

test('navigation and destination-named buttons', () => {
  const v = ['step.start', 'step.genre', 'step.review'];
  expect(nav(v, 'step.genre')).toEqual({ index: 1, prev: 'step.start', next: 'step.review', count: 3 });
  expect(nav(v, 'step.gone').index).toBe(0);
  expect(nextLabel({ title: 'Universe' })).toBe('Continue to Universe');
  expect(nextLabel(null)).toBe('Start planning');
  expect(backLabel({ title: 'Arcs' })).toBe('Back to Arcs');
});

test('genres: the first is the main one, at most 3, removing promotes the next', () => {
  let bp = fresh();
  for (const id of ['genre.litrpg', 'genre.tower', 'genre.progression', 'genre.gamelit']) bp = toggleGenre(bp, it(id));
  expect(bp.genres.map(g => [g.fromTemplate.id, g.role])).toEqual([['genre.litrpg', 'primary'], ['genre.tower', 'secondary'], ['genre.progression', 'secondary']]);
  bp = toggleGenre(bp, it('genre.litrpg'));
  expect(bp.genres[0]).toEqual({ fromTemplate: { id: 'genre.tower', version: 1 }, role: 'primary' });
});

test('picking copies the card and stamps fromTemplate; the result still saves', () => {
  let bp = fresh();
  bp = pick(bp, 'step.system', it('system.integrated-multiverse'));
  bp = pick(bp, 'step.ladder', it('ladder.grade-bands'));
  bp = pick(bp, 'step.universe', it('universe.tower'));
  bp = pick(bp, 'step.genre', it('length.serial'));
  bp = pick(bp, 'step.arcs', it('arc.tournament'));
  expect(chosen(bp, 'system', 'step.system')).toBe('system.integrated-multiverse');
  expect(bp.picks[0].items[0].values).toContainEqual({ key: 'crunch', value: 'balanced' });
  expect(bp.ladder.tiers).toEqual(it('ladder.grade-bands').tiers);
  expect(bp.ladder.tiers).not.toBe(it('ladder.grade-bands').tiers);        // a copy: editing it never changes the library
  expect(bp.universe).toMatchObject({ fromTemplate: { id: 'universe.tower' }, worlds: 1, floors: 0 });
  expect(bp.length).toMatchObject({ tier: 'length.serial', words: it('length.serial').words.typical });
  expect(bp.arcs[0]).toMatchObject({ name: 'Tournament', words: 120000 });
  expect(require('../electron/builders/schemas.cjs').Blueprint.safeParse(bp).success).toBe(true);
});

test('"Let the brainstorm decide" leaves the step open, and a later pick closes it', () => {
  let bp = leaveOpen(fresh(), 'step.system');
  expect(leaveOpen(bp, 'step.system')).toBe(bp);
  expect(bp.unresolved).toEqual(['step.system']);
  bp = pick(bp, 'step.system', it('system.hidden'));
  expect(bp.unresolved).toEqual([]);
});

test('pre-selection: the top recommended card, the size from the main genre; never genres, never open steps', () => {
  const steps = new Map(lib.steps.map(s => [s.id, s]));
  let bp = toggleGenre(fresh(), it('genre.litrpg'));
  const { scores } = blueprint.check(bp, lib);
  bp = preselect(bp, steps.get('step.genre'), scores, lib.byId);
  expect(bp.genres).toHaveLength(1);
  expect(bp.length.tier).toBe('length.serial');                              // LitRPG typical 2M
  const sys = preselect(bp, steps.get('step.system'), scores, lib.byId);
  expect(chosen(sys, 'system', 'step.system')).toBe(scores.system.find(s => s.recommended).id);
  expect(preselect(sys, steps.get('step.system'), scores, lib.byId)).toBe(sys);   // already chosen: unchanged
  expect(preselect(leaveOpen(bp, 'step.system'), steps.get('step.system'), scores, lib.byId).picks).toEqual([]);
});

test('undo keeps the last 50 states', () => {
  const h = history(50);
  for (let i = 0; i < 60; i++) h.push(i);
  expect(h.size).toBe(50);
  expect(h.undo()).toBe(59);
});

test('debounce: one call after a quiet spell; flush runs a waiting call at once', async () => {
  const calls = [];
  const d = debounce(x => calls.push(x), 20);
  d(1); d(2); d(3);
  await new Promise(r => setTimeout(r, 40));
  expect(calls).toEqual([3]);
  d(4); d.flush(); d.flush();
  expect(calls).toEqual([3, 4]);
});

test('the review summary names what was chosen', () => {
  let bp = toggleGenre(fresh(), it('genre.litrpg'));
  bp = pick(bp, 'step.genre', it('length.serial'));
  bp = pick(bp, 'step.ladder', it('ladder.metal'));
  const rows = Object.fromEntries(summary(bp, lib.byId).map(r => [r.label, r.value]));
  expect(rows.Genres).toBe('LitRPG');
  expect(rows['Power ladder']).toMatch(/^Simple metal ranks: Iron → Bronze/);
  expect(rows.Size).toMatch(/2M words/);
});
