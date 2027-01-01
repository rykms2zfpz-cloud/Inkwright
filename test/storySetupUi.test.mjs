// Story Setup Wizard (ADR 057): the renderer's pure helpers, run against the shipped library.
import { test, expect } from 'vitest';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as ui from '../src/storySetup.js';
import { nav, nextLabel, backLabel, toggleGenre, pick, chosen, leaveOpen, preselect, history, debounce, summary,
  BP_FIELDS, slotValue, setSlot, lockedOption, move, editLadder, reorder, lengthBar, editArc, removeArc,
  tierFor, setLength, setUniverse, deepOf, lengthAdvice, peopleOf, togglePerson, tropesOf, setTrope, shortList } from '../src/storySetup.js';
const require = createRequire(import.meta.url);
const lib = require('../electron/core/storySetup.cjs').load();
const blueprint = require('../electron/core/blueprint.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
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

test('genres: the first is the main one, as many as the author likes, removing promotes the next', () => {
  let bp = fresh();
  for (const id of ['genre.litrpg', 'genre.tower', 'genre.progression', 'genre.gamelit']) bp = toggleGenre(bp, it(id));
  expect(bp.genres.map(g => [g.fromTemplate.id, g.role])).toEqual([['genre.litrpg', 'primary'], ['genre.tower', 'secondary'], ['genre.progression', 'secondary'], ['genre.gamelit', 'secondary']]);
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

test('an automatic size follows the main genre; a size the author picked stays', () => {
  const genreStep = lib.steps.find(s => s.id === 'step.genre');
  const sized = (/** @type {any} */ bp) => preselect(bp, genreStep, blueprint.check(bp, lib).scores, lib.byId);
  let bp = sized(toggleGenre(fresh(), it('genre.gamelit')));
  expect(bp.length).toMatchObject({ tier: 'length.novel', auto: true });
  bp = sized(toggleGenre(toggleGenre(bp, it('genre.gamelit')), it('genre.litrpg')));
  expect(bp.length).toMatchObject({ tier: 'length.serial', words: 2000000, auto: true });
  bp = pick(bp, 'step.genre', it('length.trilogy'));
  bp = sized(toggleGenre(toggleGenre(bp, it('genre.litrpg')), it('genre.gamelit')));
  expect(bp.length).toMatchObject({ tier: 'length.trilogy', auto: false });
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

test('a save that failed is tried again by itself, with the newest setup, and not once the page is closed', async () => {
  const wait = (/** @type {number} */ ms) => new Promise(r => { setTimeout(r, ms); });
  /** @type {string[]} */
  const got = []; let fail = 2;
  /** @type {string[]} */
  const told = [];
  const d = debounce(async x => { got.push(x); if (fail-- > 0) throw new Error('locked'); }, 5, { again: [10, 10, 10], failed: e => told.push(e.message) });
  d('a'); await wait(120);
  expect(told).toEqual(['locked']);   // said once, not at every try
  expect(got).toEqual(['a', 'a', 'a']);   // twice refused, then saved, then quiet

  got.length = 0; fail = 1;
  d('b'); await wait(8); d('c'); await wait(80);
  expect(got.at(-1)).toBe('c'); expect(got.filter(x => x === 'b').length).toBeLessThanOrEqual(1);   // an older setup never comes after a newer one

  got.length = 0; fail = 99;
  d('e'); await wait(150);
  expect(got.length).toBe(4);   // it gives up after three more tries

  got.length = 0; fail = 99;
  d('f'); d.close(); await wait(80);
  expect(got).toEqual(['f']);   // another novel may be open by then

  got.length = 0; fail = 99;
  const draft = debounce(async x => { got.push(x); throw new Error('locked'); }, 5, { again: [10] });
  draft('g'); draft.flush(); draft.cancel(); await wait(60);
  expect(got).toEqual(['g']);   // a draft that was thrown away doesn't come back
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

test('the renderer and the main process agree on which slots write Blueprint fields', () => {
  expect(BP_FIELDS).toEqual(require('../electron/core/storySetup.cjs').BP_FIELDS);
});

test('step slots: Blueprint fields, values on a card pick, and values on a step with no card', () => {
  let bp = pick(fresh(), 'step.system', it('system.vrmmo'));
  bp = setSlot(bp, 'step.system', 'crunch', 'light');
  expect(slotValue(bp, 'step.system', 'crunch')).toBe('light');
  expect(chosen(bp, 'system', 'step.system')).toBe('system.vrmmo');                 // the card stays chosen
  bp = setSlot(leaveOpen(bp, 'step.crossover'), 'step.crossover', 'crossover', 'regression');
  expect(bp.picks.find(p => p.step === 'step.crossover').items[0]).toEqual({ fromTemplate: null, values: [{ key: 'crossover', value: 'regression' }], mode: 'chosen' });
  expect(bp.unresolved).toEqual([]);                                                 // answering closes an open step
  bp = setSlot(bp, 'step.crossover', 'crossover', '');
  expect(slotValue(bp, 'step.crossover', 'crossover')).toBe('');
  bp = setSlot(setSlot(bp, 'step.romance', 'romance.heat', '3'), 'step.romance', 'romance.promise', 'hea');
  expect(bp.romance).toEqual({ heat: 3, promise: 'hea' });
  expect(slotValue(bp, 'step.romance', 'romance.heat')).toBe('3');
  expect(require('../electron/builders/schemas.cjs').Blueprint.safeParse(bp).success).toBe(true);
  // the system facts follow the edited dial
  expect(blueprint.check(setSlot(bp, 'step.system', 'crunch', 'light'), lib).facts['system.crunch']).toBe('light');
});

test('heat 4–5 and teenage leads lock each other out (minor protection, R21)', () => {
  const bp = fresh();
  expect(lockedOption(bp, 'romance.heat', '5')).toBe('');
  const teen = setSlot(bp, 'step.romance', 'cast.ages', 'teen');
  expect(lockedOption(teen, 'romance.heat', '4')).toBe('Not with teenage leads');
  expect(lockedOption(teen, 'romance.heat', '3')).toBe('');
  const hot = setSlot(bp, 'step.romance', 'romance.heat', '4');
  expect(lockedOption(hot, 'cast.ages', 'mixed')).toBe('Not with heat 4 or 5');
  expect(lockedOption(hot, 'cast.ages', 'adult')).toBe('');
});

test('move: reorders a copy and clamps the target', () => {
  const l = ['a', 'b', 'c', 'd'];
  expect(move(l, 0, 2)).toEqual(['b', 'c', 'a', 'd']);
  expect(move(l, 3, 0)).toEqual(['d', 'a', 'b', 'c']);
  expect(move(l, 1, 99)).toEqual(['a', 'c', 'd', 'b']);
  expect(move(l, 9, 0)).toEqual(l);
  expect(l).toEqual(['a', 'b', 'c', 'd']);
});

test('ladder edits keep fromTemplate, mark the copy, and never touch the library card', () => {
  const bp = pick(fresh(), 'step.ladder', it('ladder.metal'));
  const tiers = move(bp.ladder.tiers, 0, 1).map((t, i) => (i === 0 ? { ...t, name: 'Tin' } : t));
  const out = editLadder(bp, { tiers, cap: 'soft' });
  expect(out.ladder).toMatchObject({ fromTemplate: { id: 'ladder.metal', version: 1 }, cap: 'soft', customized: true });
  expect(out.ladder.tiers.map(t => t.name).slice(0, 3)).toEqual(['Tin', 'Iron', 'Silver']);
  expect(it('ladder.metal').tiers[0].name).toBe('Iron');
  expect(editLadder(fresh(), { cap: 'soft' }).ladder).toBeNull();
  expect(blueprint.check(out, lib).facts['ladder.tiers']).toBe(6);
});

test('arcs: unique uids after removals, edits, removal, and reorder with the sentence the live region reads', () => {
  let bp = fresh();
  for (const id of ['arc.tutorial', 'arc.tournament', 'arc.tournament', 'arc.raid']) bp = pick(bp, 'step.arcs', it(id));
  expect(bp.arcs.map(a => a.uid)).toEqual(['arc.tutorial-1', 'arc.tournament-1', 'arc.tournament-2', 'arc.raid-1']);
  bp = pick(removeArc(bp, 'arc.tournament-1'), 'step.arcs', it('arc.tournament'));
  expect(new Set(bp.arcs.map(a => a.uid)).size).toBe(4);
  bp = editArc(bp, 'arc.raid-1', { name: 'The Sky Whale', words: 90000 });
  expect(bp.arcs[2]).toMatchObject({ name: 'The Sky Whale', words: 90000, fromTemplate: { id: 'arc.raid' } });
  const r = reorder(bp, 2, 0);
  expect(r.bp.arcs.map(a => a.name)).toEqual(['The Sky Whale', 'Tutorial', 'Tournament', 'Tournament']);
  expect(r.said).toBe('The Sky Whale moved to position 1 of 4');
  expect(reorder(bp, 0, -5).said).toBe('');                         // already first: nothing happens
  expect(reorder(bp, 0, 99).bp.arcs.at(-1).name).toBe('Tutorial');  // clamped to the end
});

test('length bar: segments, quarter marks of the target, and a late tutorial flagged', () => {
  let bp = { ...fresh(), length: { ...fresh().length, words: 1000000 } };
  for (const [id, w] of [['arc.time-skip', 100000], ['arc.first-dungeon', 400000], ['arc.tutorial', 500000]]) bp = editArc(pick(bp, 'step.arcs', it(id)), `${id}-1`, { words: w });
  const bar = lengthBar(bp, lib.byId);
  expect(bar).toMatchObject({ total: 1000000, target: 1000000, ratio: 1, marks: [0.25, 0.5, 0.75] });
  expect(bar.segments.map(s => [s.from, s.to])).toEqual([[0, 0.1], [0.1, 0.5], [0.5, 1]]);
  expect(bar.segments.map(s => s.misplaced)).toEqual([false, false, true]);   // time-skips may sit anywhere
  // the client and the rule facts agree on what is misplaced
  expect(blueprint.check(bp, lib).facts['arcs.misplaced']).toEqual(['arc.tutorial']);
  const over = lengthBar(editArc(bp, 'arc.tutorial-1', { words: 1500000 }), lib.byId);
  expect(over.ratio).toBe(2);
  expect(over.marks).toEqual([0.125, 0.25, 0.375]);                // the target is half of the bar now
});

test('structure default follows the length: Serial Arc Engine from 1M words, Three-Act below', () => {
  const arcsStep = lib.steps.find(s => s.id === 'step.arcs');
  const def = (/** @type {number} */ words) => { const bp = { ...fresh(), length: { ...fresh().length, words } }; return preselect(bp, arcsStep, blueprint.check(bp, lib).scores, lib.byId).structure?.id; };
  expect(def(2000000)).toBe('structure.serial-engine');
  expect(def(120000)).toBe('structure.three-act');
});

test('length by hand: new words pick the matching tier and stop following the genre; arithmetic for the step', () => {
  expect(tierFor(12000000, lib.byId).id).toBe('length.10m');
  expect(tierFor(50000, lib.byId).id).toBe('length.novella');
  let bp = setLength(fresh(), { words: 4000000 }, lib.byId);
  expect(bp.length).toMatchObject({ words: 4000000, tier: 'length.mega', auto: false });
  bp = setLength(bp, { chapterWords: 2000, volumes: 20, perWeek: 5 }, lib.byId);
  expect(bp.length.tier).toBe('length.mega');                                  // only words change the tier
  const a = lengthAdvice(bp, lib.byId);
  expect(a).toMatchObject({ chapters: 2000, perVolume: 200000, weeks: 400, settings: { min: 2, max: 4 }, arcs: { min: 30, max: 50 } });
  expect(require('../electron/builders/schemas.cjs').Blueprint.safeParse(bp).success).toBe(true);
});

test('universe edits change the copy only; with no universe nothing happens', () => {
  const bp = setUniverse(pick(fresh(), 'step.universe', it('universe.tower')), { floors: 18, regions: 2 });
  expect(bp.universe).toMatchObject({ fromTemplate: { id: 'universe.tower' }, floors: 18, regions: 2, worlds: 1 });
  expect(blueprint.check(bp, lib).facts['universe.floors']).toBe(18);
  const none = fresh();
  expect(setUniverse(none, { floors: 3 })).toBe(none);
});

test('planning the whole series: on from 400k words by rule R7, and the author can switch it either way', () => {
  const at = (/** @type {any} */ bp) => deepOf(bp, blueprint.check(bp, lib, typeof bp.deep === 'boolean' ? ['deep'] : []).warnings);
  expect(at(setLength(fresh(), { words: 120000 }, lib.byId))).toBe(false);
  expect(at(fresh())).toBe(true);                                              // 2M by default
  expect(at({ ...fresh(), deep: false })).toBe(false);
  expect(at({ ...setLength(fresh(), { words: 120000 }, lib.byId), deep: true })).toBe(true);
});

test('people (A15): heroes, villains and themes toggle, as many as the author likes; the Blueprint stays valid', () => {
  let bp = fresh();
  bp = togglePerson(bp, it('protagonist.underdog'));
  bp = togglePerson(bp, it('protagonist.regressor'));
  expect(peopleOf(togglePerson(bp, it('protagonist.healer')), 'protagonist', lib.byId)).toHaveLength(3);
  bp = togglePerson(bp, it('antagonist.young-master'));
  expect(peopleOf(bp, 'protagonist', lib.byId)).toEqual(['protagonist.underdog', 'protagonist.regressor']);
  expect(peopleOf(bp, 'antagonist', lib.byId)).toEqual(['antagonist.young-master']);
  bp = togglePerson(bp, it('protagonist.underdog'));
  expect(peopleOf(bp, 'protagonist', lib.byId)).toEqual(['protagonist.regressor']);
  expect(bp.people[0].fromTemplate).toEqual({ id: 'protagonist.regressor', version: 1 });
  expect(require('../electron/builders/schemas.cjs').Blueprint.safeParse(bp).success).toBe(true);
});

test('tropes (A15): want and avoid exclude each other; a second click clears', () => {
  let bp = setTrope(fresh(), it('trope.harem'), 'want');
  expect(tropesOf(bp, 'want')).toEqual(['trope.harem']);
  bp = setTrope(bp, it('trope.harem'), 'avoid');
  expect([tropesOf(bp, 'want'), tropesOf(bp, 'avoid')]).toEqual([[], ['trope.harem']]);
  bp = setTrope(bp, it('trope.harem'), 'avoid');
  expect(bp.tropes).toEqual([]);
  const sum = summary(setTrope(setTrope(togglePerson(fresh(), it('protagonist.healer')), it('trope.slow-burn'), 'want'), it('trope.harem'), 'avoid'), lib.byId);
  expect(sum.find(r => r.label === 'Types and themes')?.value).toBe('Healer');
  expect(sum.find(r => r.label === 'Tropes wanted')?.value).toBe('Slow burn');
  expect(sum.find(r => r.label === 'Tropes to avoid')?.value).toBe('Harem');
});

test('shortList: what fits the genre first, chosen cards always, at least 9', () => {
  const tropes = lib.byKind.trope;
  const scores = require('../electron/core/setupRules.cjs').scores(lib, 'trope', require('../electron/core/setupRules.cjs').facts({ ...fresh(), genres: [{ fromTemplate: { id: 'genre.cultivation', version: 1 }, role: 'primary' }] }, lib));
  const short = shortList(tropes, scores, ['trope.masquerade']).map(x => x.id);
  expect(short).toContain('trope.face-slapping');
  expect(short).toContain('trope.masquerade');
  expect(short).not.toContain('trope.power-armor');
  expect(short.length).toBeLessThan(tropes.length);
  expect(shortList(tropes, [], []).length).toBe(9);
});

test('genre groups: every genre is in one, the counts add up, and a chosen genre stays on screen in another group', () => {
  const genres = lib.byKind.genre;
  assert.deepEqual(genres.filter(g => !ui.GENRE_GROUPS.some(([k]) => k === g.group)).map(g => g.id), []);
  const all = ui.genreGroups(genres);
  assert.equal(all.reduce((n, g) => n + g.count, 0), genres.length);
  assert.ok(all.every(g => g.count && g.title));
  const shown = ui.inGroup(genres, 'romance', ['genre.grimdark']).map(g => g.id);
  assert.deepEqual([...shown].sort(), ['genre.grimdark', 'genre.pnr', 'genre.romantasy']);
  assert.equal(ui.inGroup(genres, '', []).length, genres.length);
  assert.ok(genres.filter(g => g.parent === 'genre.litrpg').every(g => g.group === 'system'), 'a kind of LitRPG is with LitRPG');
});

test('ending tone: grimdark starts as ambiguous, other genres leave it open, and the author\'s choice is never replaced', () => {
  const bp = blueprint.fresh(lib), g = id => lib.byId.get(id);
  const grim = ui.toggleGenre(bp, g('genre.grimdark'), lib.byId);
  assert.deepEqual([grim.endingTone, ui.endingOf(grim)], ['ambiguous', 'ambiguous']);
  assert.equal(ui.endingOf(ui.toggleGenre(bp, g('genre.epic'), lib.byId)), '');
  assert.equal(ui.endingOf(ui.toggleGenre(ui.toggleGenre(bp, g('genre.epic'), lib.byId), g('genre.grimdark'), lib.byId)), '', 'only the main genre counts');
  assert.equal(ui.endingOf(ui.toggleGenre(grim, g('genre.grimdark'), lib.byId)), '', 'gone with the genre');
  const mine = ui.setEnding(grim, 'tragic');
  assert.equal(ui.endingOf(ui.toggleGenre(mine, g('genre.grimdark'), lib.byId)), 'tragic');
  const open = ui.setEnding(grim, '');
  assert.equal(ui.endingOf(ui.toggleGenre(open, g('genre.cozy'), lib.byId)), '', 'left open on purpose');
  assert.ok(ui.summary(mine, lib.byId).some(r => r.label === 'Ending' && r.value === 'Tragic'));
  assert.ok(!ui.summary(open, lib.byId).some(r => r.label === 'Ending'));
  blueprint.save(createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-end-'))), mine, lib);
});
