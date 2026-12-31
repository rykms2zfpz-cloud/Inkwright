// How a story feels (F6, ADR 174): named feels readers know, five bars, and an answer that everything later hears.
import { describe, expect, test } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as G from '../src/suggest.js';
import { moodOf, setMood, together } from '../src/feel.js';
import { toggleGenre } from '../src/storySetup.js';
import { keptOf, random, setKept } from '../src/storyCards.js';
const require = createRequire(import.meta.url);
const blueprint = require('../electron/core/blueprint.cjs'), planner = require('../electron/core/planner.cjs'), feel = require('../electron/core/feel.cjs'), director = require('../electron/core/director.cjs');
const { Blueprint } = require('../electron/builders/schemas.cjs'), { createNovel } = require('../electron/core/novel.cjs');

const lib = blueprint.defaultLib(), view = blueprint.library(lib), byId = lib.byId;
const decks = view.acts.flatMap((/** @type {any} */ a) => a.decks), cards = decks.find((/** @type {any} */ d) => d.id === 'feel').cards;
const card = (/** @type {string} */ title) => { const c = cards.find((/** @type {any} */ x) => x.title === title); expect(c, title).toBeTruthy(); return c; };
const fresh = (/** @type {string[]} */ ...genres) => genres.reduce((b, g) => toggleGenre(b, byId.get(g)), blueprint.fresh(lib));
const feels = (/** @type {any} */ bp, /** @type {string[]} */ ...titles) => setKept(bp, 'feel', titles.map(card));
const step = (/** @type {string} */ id) => lib.steps.find((/** @type {any} */ s) => s.id === id);
const o = (/** @type {any} */ bp, seed = 'a') => { const c = blueprint.check(bp, lib); return { lib: view, byId, scores: c.scores, tags: c.facts.story, basis: c.basis, rnd: random(seed) }; };

describe('the feels', () => {
  test('one question; the confirmed feels are there, each with one plain sentence', () => {
    for (const t of ['Cozy slow burn', 'Power fantasy with a steady climb', 'Comedic and chaotic', 'Underdog', 'Clever schemer', 'Big adventure and wonder']) card(t);
    for (const c of cards) {
      expect(c.title.split(' ').length, c.title).toBeLessThanOrEqual(8);
      expect(c.text, c.title).toMatch(/^[A-Z].{20,150}\.$/);
      expect(Object.keys(c.mood).filter(k => ['pace', 'light', 'danger', 'humour', 'first'].includes(k)), c.title).toHaveLength(5);
      for (const t of c.mood.says || []) expect(lib.items.some((/** @type {any} */ i) => i.tags.includes(t)), `${c.title}: ${t}`).toBe(true);
    }
    expect(G.asked(fresh(), view.acts).flatMap((/** @type {any} */ a) => a.decks).some((/** @type {any} */ d) => d.id === 'tone')).toBe(false);
  });

  test('every genre has at least four that fit, without counting the one in which every win costs something', () => {
    const thin = lib.byKind.genre.map((/** @type {any} */ g) => [g.id, cards.filter((/** @type {any} */ c) => !c.lean?.length && c.tags.some((/** @type {string} */ t) => g.tags.includes(t))).length]).filter((/** @type {any} */ x) => x[1] < 4);
    expect(thin).toEqual([]);
  });

  test('suggestions fit the genre and go together; "every win costs something" is never suggested by itself', () => {
    for (const g of lib.byKind.genre) for (let i = 0; i < 12; i++) {
      const bp = fresh(g.id), got = keptOf(G.suggestStep(bp, step('step.promise'), o(bp, `${g.id}${i}`)), 'feel').map((/** @type {any} */ c) => card(c.title));
      expect(got.length, g.id).toBeGreaterThan(0);
      expect(got.some((/** @type {any} */ c) => /every win costs/.test(c.title)), g.id).toBe(false);
      if (got[1]) expect(together(got[0], got[1]), `${got[0].title} + ${got[1].title}`).toBe(true);
    }
  });
});

describe('the bars', () => {
  test('they follow the feels until the author moves one, and can follow again', () => {
    const bp = feels(fresh(), 'Cozy slow burn');
    expect(moodOf(bp, cards)).toEqual({ pace: -2, light: 2, danger: -2, humour: 1, first: 'character' });
    const own = setMood(bp, { pace: 1 });
    expect([moodOf(own, cards).pace, moodOf(own, cards).light]).toEqual([1, 2]);
    expect(Blueprint.safeParse(own).success).toBe(true);
    expect(Blueprint.safeParse(setMood(bp, { pace: 7 })).success).toBe(false);
    expect('mood' in setMood(own, null)).toBe(false);
    for (const b of [bp, own, feels(fresh(), 'Underdog', 'Clever schemer')]) for (const [k, v] of Object.entries(feel.moodOf(b, cards))) expect(moodOf(b, cards)[k], k).toBe(v);   // the page and the plan say the same
  });
});

describe('what hears it', () => {
  test('later suggestions: a kept feel is part of the story so far and says so; an untouched suggestion is not', () => {
    const bp = feels(fresh('genre.epic'), 'Comedic and chaotic'), c = blueprint.check(bp, lib);
    expect(c.facts.because.comedy.text).toBe('because it should feel like “Comedic and chaotic”');
    expect(c.basis['step.arcs']).toContain('tag:comedy');
    const auto = { ...bp, cards: bp.cards.map((/** @type {any} */ p) => ({ ...p, items: p.items.map((/** @type {any} */ i) => ({ ...i, auto: true })) })) };
    expect(blueprint.check(auto, lib).facts.story).not.toContain('comedy');
    expect(blueprint.check(setMood(fresh('genre.epic'), { light: -2 }), lib).facts.story).toContain('dark');
  });

  test('"every win costs something" is a feel one can choose: then costly victories are suggested, unless power is free', () => {
    const bp = feels(fresh('genre.epic'), 'Dark and gritty, every win costs something');
    expect(blueprint.check(bp, lib).facts.story).toContain('hard-wins');
    expect(blueprint.check({ ...bp, powerCost: 'no' }, lib).facts.story).not.toContain('hard-wins');
    expect(blueprint.check(feels(fresh('genre.villain-lead'), 'Fun to be the bad guy'), lib).facts.story).not.toContain('hard-wins');
  });

  test('the plan, the planner and the writer', () => {
    const bp = setMood(feels(fresh('genre.epic'), 'Cozy slow burn'), { danger: 1 }), sd = blueprint.seeds(bp, lib);
    expect(sd.values['core.payout']).toBe('Cozy slow burn. You enjoy the characters living their lives. It is slow, mostly happy, and all about the people.');
    expect(sd.values['core.tone']).toBe('Cozy slow burn. The characters come first. Very slow, with much time for everyday life. Light and mostly happy. Real danger. Often funny.');
    expect(blueprint.compile(bp, lib).text).toContain('How it should feel to read: Cozy slow burn. The characters come first.');
    const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-feel-')), 'Feel'), s = planner.fresh('Feel');
    blueprint.applySeeds(s, sd, planner); novel.store('setup.json', s); planner.writeDocs(novel, s);
    expect(JSON.stringify(director.context(novel, []))).toContain('Very slow, with much time for everyday life.');
  });

  test('an older novel keeps its cards: the old tone still reaches the plan and still shows on the page', () => {
    const old = { ...fresh('genre.epic'), cards: [{ deck: 'feel', items: [{ id: 'feel.healing', title: 'Healing', text: 'Readers come to see someone broken become whole again, slowly.' }] }, { deck: 'tone', items: [{ id: 'tone.playful', title: 'Playful', text: 'The story winks at its own rules.' }] }] };
    const { values } = blueprint.seeds(old, lib);
    expect([values['core.payout'], values['core.tone']]).toEqual(['Healing. Readers come to see someone broken become whole again, slowly.', 'Playful. The story winks at its own rules.']);
    expect(G.asks(old, 'tone')).toBe(true);
  });
});
