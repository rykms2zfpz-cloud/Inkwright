// A character who starts one way and ends another (F3, ADR 174): start, end, when and what sets it off give the arcs, with
// the reason; nothing is forced on a hero who does not change; and it all reaches the Story Bible.
import { test, expect } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as C from '../src/change.js';
import { suggestStep, clearStep } from '../src/suggest.js';
import { hasContent } from '../src/setupOrder.js';
import { keptOf, random, setKept } from '../src/storyCards.js';
import { summary, toggleGenre } from '../src/storySetup.js';
const require = createRequire(import.meta.url);
const blueprint = require('../electron/core/blueprint.cjs');
const planner = require('../electron/core/planner.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
const lib = blueprint.defaultLib(), view = blueprint.library(lib), byId = lib.byId, ways = view.parts.character.ways;
const step = (/** @type {string} */ id) => view.steps.find((/** @type {any} */ s) => s.id === id);
const way = (/** @type {string} */ title) => { const w = ways.find((/** @type {any} */ x) => x.title === title); expect(w, title).toBeTruthy(); return { id: w.id, title: w.title, text: w.text }; };
const bubbly = () => way('Friendly and bubbly'), villain = [{ fromTemplate: { id: 'protagonist.villain-protagonist', version: 1 }, values: [], mode: 'chosen' }];
const sized = (/** @type {any} */ bp, /** @type {string} */ tier) => { const t = byId.get(tier); return { ...bp, length: { ...bp.length, tier, words: t.words.typical } }; };
const arcsOf = (/** @type {any} */ bp, /** @type {string} */ seed) => { const c = blueprint.check(bp, lib); return suggestStep({ ...bp, arcs: [] }, step('step.arcs'), { lib: view, byId, scores: c.scores, tags: /** @type {string[]} */ (c.facts.tags), rnd: random(seed) }).arcs; };
const places = (/** @type {any[]} */ arcs) => { const total = arcs.reduce((n, a) => n + a.words, 0); let at = 0; return arcs.map(a => { const from = at / total; at += a.words; return { a, from, to: at / total, shift: byId.get(a.fromTemplate?.id)?.shift }; }); };

test('the library: ways to be with values, what sets a change off, and change arcs, some of them for the first quarter', () => {
  expect(ways.length).toBeGreaterThanOrEqual(30);
  for (const w of ways) expect(Object.keys(w.traits).every(k => ['warm', 'kind', 'trust', 'bold'].includes(k)) && Object.keys(w.traits).length > 0, w.title).toBe(true);
  expect(view.parts.character.causes.length).toBeGreaterThanOrEqual(24);
  const arcs = view.items.filter((/** @type {any} */ i) => i.kind === 'arc' && i.shift);
  expect(arcs.length).toBeGreaterThanOrEqual(10);
  for (const dir of [{ warm: -2, kind: -2 }, { warm: 2, trust: 2 }, { bold: 2 }]) expect(arcs.filter((/** @type {any} */ a) => a.placement.from >= 0.02 && a.placement.to <= 0.3 && C.alike(dir, a.shift) > 0.4).length, JSON.stringify(dir)).toBeGreaterThan(0);
});

test('bubbly at the start in a villain\'s story: a steep change arc in the first quarter in every one of 1,000 runs, and it says why', () => {
  const tiers = ['length.novella', 'length.novel', 'length.big-novel', 'length.trilogy', 'length.serial', 'length.10m'];
  const base = { ...blueprint.fresh(lib), changes: { hero: { start: [bubbly()] } } };
  const stories = [toggleGenre(base, byId.get('genre.villain-lead')), { ...toggleGenre(base, byId.get('genre.epic')), people: villain }, { ...base, people: villain }];
  for (let i = 0; i < 1000; i++) {
    const bp = sized(stories[i % 3], tiers[i % tiers.length]);
    const turn = places(arcsOf(bp, `v${i}`)).filter(p => p.shift);
    expect(turn.length, `run ${i}`).toBe(1);
    expect(turn[0].from > 0 && turn[0].to <= 0.27, `run ${i}: ${turn[0].from} to ${turn[0].to}`).toBe(true);
    expect(turn[0].shift.warm + turn[0].shift.kind, `run ${i}: ${turn[0].a.name}`).toBeLessThan(0);
    expect(turn[0].a.why).toMatch(/friendly and bubbly/i);
    expect(turn[0].a.why).toMatch(/villain/i);
  }
}, 60000);

test('the same hero with "bit by bit": the change is spread over several arcs', () => {
  for (let i = 0; i < 200; i++) {
    const bp = sized({ ...toggleGenre(blueprint.fresh(lib), byId.get('genre.villain-lead')), changes: { hero: { start: [bubbly()], end: [way('Ruthless')], when: 'gradual' } } }, ['length.big-novel', 'length.serial'][i % 2]);
    const arcs = arcsOf(bp, `g${i}`), steps = arcs.map((/** @type {any} */ a, /** @type {number} */ n) => (a.parts.change?.length ? n : -1)).filter((/** @type {number} */ n) => n >= 0);
    expect(steps.length).toBeGreaterThanOrEqual(3);
    expect(steps.at(-1) - steps[0]).toBeGreaterThanOrEqual(2);
    expect(new Set(steps.map((/** @type {number} */ n) => arcs[n].parts.change[0].title)).size).toBe(steps.length);
  }
});

test('middle and late sit where they say; a warm end brings a thaw or a redemption, never a fall', () => {
  for (const [when, lo, hi] of /** @type {[string, number, number][]} */ ([['middle', 0.3, 0.7], ['late', 0.6, 0.97]])) for (let i = 0; i < 100; i++) {
    const bp = sized({ ...toggleGenre(blueprint.fresh(lib), byId.get('genre.epic')), changes: { hero: { start: [way('Cold and exact')], end: [way('Warm and patient')], when } } }, 'length.serial');
    const turn = places(arcsOf(bp, `m${i}`)).filter(p => p.shift);
    expect(turn.length).toBe(1);
    expect((turn[0].from + turn[0].to) / 2, `${when} ${i}`).toBeGreaterThan(lo);
    expect((turn[0].from + turn[0].to) / 2, `${when} ${i}`).toBeLessThan(hi);
    expect(turn[0].shift.warm).toBeGreaterThan(0);
  }
});

test('a hero who does not change, a dismissed gap, and a hero nobody has described get no change arc', () => {
  const v = toggleGenre(blueprint.fresh(lib), byId.get('genre.villain-lead'));
  for (const changes of [undefined, {}, { hero: { start: [bubbly()], when: 'none' } }, { hero: { start: [bubbly()], dismissed: true } }, { hero: { start: [bubbly()], end: [bubbly()] } }]) for (let i = 0; i < 100; i++) {
    const arcs = arcsOf(sized({ ...v, changes }, 'length.serial'), `n${i}`);
    expect(places(arcs).some(p => p.shift) || arcs.some((/** @type {any} */ a) => a.parts.change?.length), JSON.stringify(changes)).toBe(false);
  }
});

test('the gap: only the start and a villain\'s story give a proposal; yes takes it, no is remembered', () => {
  const v = { ...blueprint.fresh(lib), people: villain, changes: { hero: { start: [bubbly()] } } };
  const g = C.gap(v, 'hero', byId, ways);
  expect(g.text).toBe('Friendly and bubbly at the start, but a villain’s story: a hard turn early on?');
  const yes = C.takeGap(v, 'hero', g);
  expect(yes.changes.hero).toMatchObject({ when: 'early', end: [{ title: 'Ruthless' }] });
  expect(C.gap(yes, 'hero', byId, ways)).toBeNull();
  expect(C.gap({ ...v, changes: { hero: { ...v.changes.hero, dismissed: true } } }, 'hero', byId, ways)).toBeNull();
  expect(C.gap({ ...v, people: [] }, 'hero', byId, ways)).toBeNull();
  expect(C.gap({ ...v, people: [{ ...villain[0], auto: true }] }, 'hero', byId, ways)).toBeNull();     // the wizard's own idea is no reason
  expect(C.gap({ ...v, changes: { hero: { start: [way('Ruthless')] } } }, 'hero', byId, ways)).toBeNull();
});

test('how steep: the distance between start and end; own words are read, and taps count more', () => {
  const v = (/** @type {any} */ c) => C.valuesOf(c, 'start', ways);
  expect(v({ start: [bubbly()] }).warm).toBe(2);
  expect(v({ start: [{ title: 'very friendly and bubbly', text: '' }] }).warm).toBeGreaterThan(0);
  expect(v({ start: [{ title: 'Like my aunt Hedwig', text: '' }] })).toBeNull();
  expect(v({ start: [{ title: 'Like my aunt Hedwig', text: '' }], taps: { start: { warm: -2, bold: 2 } } })).toEqual({ warm: -2, bold: 2 });
  expect(C.steepness({ warm: 2, kind: 2 }, { warm: -2, kind: -2 })).toBeGreaterThan(C.steepness({ warm: 2 }, { warm: 1 }));
});

test('start, turning point and end reach the Story Bible: personality and arc of the hero and of important people, and the arcs', () => {
  let bp = sized({ ...toggleGenre(blueprint.fresh(lib), byId.get('genre.epic')) }, 'length.serial');
  bp = setKept(bp, 'hero-name', [{ title: 'Mara Venn', text: '' }]);
  bp = { ...bp, company: [{ uid: 'friend-1', role: 'Best friend', name: 'Tobin Ash', side: 'ally', important: true, parts: {} }],
    changes: { hero: { start: [bubbly()], end: [way('Ruthless')], when: 'early', cause: [{ title: 'A betrayal by the one they trusted most', text: '' }] }, 'friend-1': { start: [way('Shy and watchful')], end: [way('Fearless')], when: 'late' } } };
  bp = { ...bp, arcs: arcsOf(bp, 'bible') };
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-change-')));
  const saved = blueprint.save(n, bp, lib), sd = blueprint.seeds(blueprint.load(n).blueprint, lib);
  expect(saved.changes).toEqual(bp.changes);
  const s = planner.fresh('T'); blueprint.applySeeds(s, sd, planner);
  const mara = s.lists.characters.find((/** @type {any} */ c) => c.name === 'Mara Venn').fields, tobin = s.lists.characters.find((/** @type {any} */ c) => c.name === 'Tobin Ash').fields;
  expect(mara.personality).toMatch(/At the start: Friendly and bubbly/);
  expect(mara.arc).toMatch(/Friendly and bubbly.*first quarter.*A betrayal by the one they trusted most.*Ruthless/si);
  expect(tobin.arc).toMatch(/Shy and watchful.*last third.*Fearless/s);
  expect(s.lists.arcs.some((/** @type {any} */ a) => /How they change: .*Mara Venn/.test(a.fields.goal))).toBe(true);
  expect(s.lists.arcs.some((/** @type {any} */ a) => /Tobin Ash/.test(a.fields.goal))).toBe(true);
  expect(blueprint.compile(saved, lib, {}).text).toMatch(/The hero changes: Friendly and bubbly → Ruthless/);
  expect(summary(saved, byId).some((/** @type {any} */ r) => /Friendly and bubbly/.test(r.value))).toBe(true);
  expect(hasContent({ ...blueprint.fresh(lib), changes: { hero: { when: 'none' } } }, step('step.hero'))).toBe(true);
  expect(blueprint.seeds({ ...blueprint.fresh(lib), changes: { hero: { when: 'none' } } }, lib).lists.characters[0].fields.arc).toMatch(/^Does not change/);
});

test('once the change is said, the page suggests no other end for the hero; clearing the page takes it out', () => {
  const c0 = blueprint.check(blueprint.fresh(lib), lib), o = { lib: view, byId, scores: c0.scores, tags: [], rnd: random('h') };
  let bp = suggestStep(blueprint.fresh(lib), step('step.hero'), o);
  expect(keptOf(bp, 'hero-arc').length).toBe(1);
  bp = C.setChange(bp, 'hero', { end: [way('Ruthless')] });
  expect(keptOf(bp, 'hero-arc').length).toBe(0);
  expect(keptOf(suggestStep(bp, step('step.hero'), o, true), 'hero-arc').length).toBe(0);
  expect(clearStep(bp, step('step.hero')).changes?.hero).toBeUndefined();
});
