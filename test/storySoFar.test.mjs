// Later suggestions follow from what the author decided (F4, ADR 174): only kept things count, a page filled earlier notices
// that the story changed, and new suggestions leave alone what the author kept, wrote or changed.
import { test, expect } from 'vitest';
import { createRequire } from 'node:module';
import * as S from '../src/storySoFar.js';
import { hasAuto, idea, keepAll, setIdeas, suggestStep } from '../src/suggest.js';
import { keptOf, random } from '../src/storyCards.js';
import { editArc, preselect, toggleGenre } from '../src/storySetup.js';
const require = createRequire(import.meta.url);
const blueprint = require('../electron/core/blueprint.cjs');
const lib = blueprint.defaultLib(), view = blueprint.library(lib), byId = lib.byId, steps = view.steps;
const step = (/** @type {string} */ id) => steps.find((/** @type {any} */ s) => s.id === id);
const decks = view.acts.flatMap((/** @type {any} */ a) => a.decks);
const card = (/** @type {string} */ deck, /** @type {string} */ title) => { const c = decks.find((/** @type {any} */ d) => d.id === deck).cards.find((/** @type {any} */ x) => x.title === title); expect(c, title).toBeTruthy(); return idea(c); };
const story = (/** @type {string[]} */ ...genres) => genres.reduce((b, g) => toggleGenre(b, byId.get(g)), blueprint.fresh(lib));
const o = (/** @type {any} */ bp, seed = 'a') => { const c = blueprint.check(bp, lib); return { lib: view, byId, scores: c.scores, tags: c.facts.story, basis: c.basis, rnd: random(seed) }; };
const tagsOf = (/** @type {any} */ bp) => [...blueprint.check(bp, lib).facts.story].sort();
/** Every page that applies, filled as the wizard does it. */
const filled = (/** @type {any} */ bp, seed = 'a') => { bp = preselect(bp, step('step.genre'), blueprint.check(bp, lib).scores, byId); for (const s of steps) { const c = blueprint.check(bp, lib); if (['step.start', 'step.genre', 'step.cards', 'step.review'].includes(s.id) || !c.visibleSteps.includes(s.id)) continue; bp = suggestStep(preselect(bp, s, c.scores, byId), s, o(bp, seed)); } return bp; };
const changed = (/** @type {any} */ bp) => S.changedPages(bp, steps, blueprint.check(bp, lib).basis);

test('the wizard does not hear itself: a whole story it suggested leaves the story so far as the author left it', () => {
  for (const g of ['genre.litrpg', 'genre.cozy', 'genre.romantasy', 'genre.grimdark', 'genre.villain-lead']) {
    const bp = filled(story(g), g);
    expect(bp.cards.length).toBeGreaterThan(20);
    expect(tagsOf(bp)).toEqual(tagsOf(story(g)));
    expect(changed(bp)).toEqual([]);
  }
});

test('what the author kept counts: cards that agree, a person to love, a hero who ends ruthless; one card alone does not', () => {
  const none = blueprint.fresh(lib), deck = decks.find((/** @type {any} */ d) => d.id === 'love-wall'), two = deck.cards.filter((/** @type {any} */ c) => c.tags.includes('romance')).slice(0, 2).map((/** @type {any} */ c) => idea(c));
  expect(tagsOf(setIdeas(none, 'love-wall', two.slice(0, 1)))).toEqual([]);
  expect(tagsOf(setIdeas(none, 'love-wall', two))).toContain('romance');
  expect(blueprint.check(setIdeas(none, 'love-wall', two), lib).visibleSteps).not.toContain('step.romance');   // steers suggestions, opens no page
  expect(tagsOf(setIdeas(none, 'love-wall', two.map((/** @type {any} */ c) => ({ ...c, auto: true }))))).toEqual([]);
  const love = { uid: 'love-interest-1', role: 'The love interest', name: 'Ro Vale', side: 'ally', important: true, parts: {} };
  const bp = { ...story('genre.epic'), company: [love] }, c = blueprint.check(bp, lib);
  expect(c.facts.story).toContain('romance');
  expect(c.facts.because.romance.text).toBe('because of Ro Vale');
  expect(c.visibleSteps).toContain('step.romance');
  expect(tagsOf({ ...bp, company: [{ ...love, auto: true }] })).not.toContain('romance');
  const end = (/** @type {string} */ title) => ({ ...story('genre.epic'), changes: { hero: { end: [idea(view.parts.character.ways.find((/** @type {any} */ w) => w.title === title))] } } });
  expect(tagsOf(end('Ruthless'))).toContain('antihero');
  expect(blueprint.check(end('Ruthless'), lib).facts.because.antihero.text).toBe('because your hero turns into a villain');
  expect(tagsOf(end('Warm and patient'))).not.toContain('antihero');
  expect(tagsOf(setIdeas(story('genre.epic'), 'hero-arc', [card('hero-arc', 'From hero to villain')]))).toContain('antihero');
});

test('cozy becomes grimdark: every page with untouched suggestions says so, and new ones leave the author\'s things alone', () => {
  let bp = filled(story('genre.cozy'));
  // the author keeps one card on one page and everything on another
  const mine = keptOf(bp, 'world-place')[0];
  bp = setIdeas(bp, 'world-place', keptOf(bp, 'world-place').map((/** @type {any} */ c) => (c === mine ? idea(c) : c)));
  bp = keepAll(bp, step('step.hero'));
  bp = Object.assign(bp, { basis: { ...bp.basis, ...blueprint.check(bp, lib).basis } });
  const before = bp, other = toggleGenre(toggleGenre(bp, byId.get('genre.cozy')), byId.get('genre.grimdark'));
  // pages only cozy stories have take their suggestions with them
  const next = S.dropHidden(other, steps, blueprint.check(other, lib).visibleSteps);
  expect(other.cards.some((/** @type {any} */ p) => p.deck === 'cosy-day')).toBe(true);
  expect(next.cards.some((/** @type {any} */ p) => p.deck === 'cosy-day')).toBe(false);
  const pages = changed(next), visible = blueprint.check(next, lib).visibleSteps;
  for (const s of steps) if (hasAuto(next, s) && next.suggested.includes(s.id)) expect(pages, s.id).toContain(s.id);
  expect(pages).not.toContain('step.hero');
  expect(pages.length).toBeGreaterThan(8);
  expect(S.whatChanged(next.basis['step.world'], blueprint.check(next, lib).basis['step.world'], byId)).toBe('Grimdark is new, Cozy fantasy is gone');

  let done = next;
  for (const id of pages.filter((/** @type {string} */ p) => visible.includes(p))) done = S.refresh(done, step(id), o(done, id));
  expect(changed(done).filter((/** @type {string} */ p) => visible.includes(p))).toEqual([]);
  expect(keptOf(done, 'world-place').some((/** @type {any} */ c) => c.title === mine.title && !c.auto)).toBe(true);
  for (const d of step('step.hero').decks) expect(keptOf(done, d)).toEqual(keptOf(before, d));
  // what is only cozy is gone
  const only = (/** @type {any} */ b) => b.cards.filter((/** @type {any} */ p) => !step('step.hero').decks.includes(p.deck)).flatMap((/** @type {any} */ p) => p.items.filter((/** @type {any} */ c) => c.auto).map((/** @type {any} */ c) => decks.find((/** @type {any} */ d) => d.id === p.deck).cards.find((/** @type {any} */ x) => x.id === c.id)))
    .filter((/** @type {any} */ c) => c.tags.includes('cozy') && !c.tags.some((/** @type {string} */ t) => tagsOf(done).includes(t))).length;
  expect(only(before)).toBeGreaterThan(10);
  expect(only(done)).toBe(0);
});

test('a change on the page itself is no reason for the page to ask; "fits as it is" is remembered', () => {
  const s = step('step.world'), bp = suggestStep(story('genre.epic'), s, o(story('genre.epic')));
  const kept = keepAll(bp, s), again = { ...kept, cards: [...kept.cards.slice(1), { ...kept.cards[0], items: kept.cards[0].items.map((/** @type {any} */ c) => ({ ...c, auto: true })) }] };
  expect(changed(again)).toEqual([]);
  const next = toggleGenre(bp, byId.get('genre.romantasy'));
  expect(changed(next)).toEqual(['step.world']);
  expect(changed(S.settle(next, 'step.world', blueprint.check(next, lib).basis))).toEqual([]);
});

test('keeping "From hero to villain" changes the arcs, and they say why', () => {
  const plain = story('genre.epic'), bp = setIdeas(plain, 'hero-arc', [card('hero-arc', 'From hero to villain')]);
  const shifts = (/** @type {any} */ b, /** @type {string} */ seed) => suggestStep(b, step('step.arcs'), o(b, seed)).arcs.filter((/** @type {any} */ a) => byId.get(a.fromTemplate.id).shift);
  for (let i = 0; i < 200; i++) {
    const [turn, ...more] = shifts(bp, `h${i}`);
    expect(more).toEqual([]);
    expect(byId.get(turn.fromTemplate.id).shift.kind).toBeLessThan(0);
    expect(turn.why).toBe('because you kept “From hero to villain”');
    expect(shifts(plain, `h${i}`)).toEqual([]);
  }
});

test('"Suggest again" on the arcs: what the author changed stays, with its length, and the others are new', () => {
  let bp = { ...story('genre.epic'), length: { ...blueprint.fresh(lib).length, tier: 'length.serial', words: 2000000 } };
  bp = suggestStep(bp, step('step.arcs'), o(bp));
  expect(bp.arcs.every((/** @type {any} */ a) => a.auto)).toBe(true);
  const [first, , third] = bp.arcs;
  bp = editArc(editArc(bp, third.uid, { name: 'The long siege', words: 333000 }), first.uid, { name: 'The bell' });
  for (let i = 0; i < 100; i++) {
    const next = suggestStep(bp, step('step.arcs'), o(bp, `k${i}`), true), at = (/** @type {string} */ n) => next.arcs.findIndex((/** @type {any} */ a) => a.name === n);
    expect(next.arcs.length).toBe(bp.arcs.length);
    expect(next.arcs[at('The long siege')].words).toBe(333000);
    expect(at('The bell')).toBeGreaterThanOrEqual(0);
    expect(at('The bell')).toBeLessThan(at('The long siege'));
    expect(new Set(next.arcs.map((/** @type {any} */ a) => a.uid)).size).toBe(next.arcs.length);
    expect(Math.abs(next.arcs.reduce((/** @type {number} */ n, /** @type {any} */ a) => n + a.words, 0) - 2000000)).toBeLessThan(100000);
  }
});

test('a suggestion can say why: the hero, a person or a kept card before the genre; kept ones say nothing', () => {
  const because = { fantasy: { text: 'because of Epic fantasy', genre: true }, antihero: { text: 'because your hero turns into a villain' } };
  const pool = [{ title: 'A', tags: ['fantasy', 'antihero'] }, { title: 'B', tags: ['fantasy'] }, { title: 'C', tags: ['sf'] }];
  const why = (/** @type {string} */ title, auto = true) => S.reason({ title, auto }, pool, because)?.text;
  expect([why('A'), why('B'), why('C'), why('A', false)]).toEqual(['because your hero turns into a villain', 'because of Epic fantasy', undefined, undefined]);
});

test('every card about the hero\'s end says which way it goes, or that nothing changes', () => {
  const turns = new Set(view.parts.character.turns.map((/** @type {any} */ t) => t.title)), titles = decks.find((/** @type {any} */ d) => d.id === 'hero-arc').cards.map((/** @type {any} */ c) => c.title);
  expect(titles.filter((/** @type {string} */ t) => !turns.has(t))).toEqual(['They do not change; the world does']);
  expect([...turns].filter(t => !titles.includes(t))).toEqual([]);
});

test('an old setup without marks opens as before: everything on it counts as the author\'s', () => {
  const bp = filled(story('genre.cultivation')), { basis: _b, ...old } = JSON.parse(JSON.stringify(bp, (k, v) => (k === 'auto' ? undefined : v)));
  expect(changed(old)).toEqual([]);
  expect(tagsOf(old).length).toBeGreaterThan(tagsOf(story('genre.cultivation')).length);
});
