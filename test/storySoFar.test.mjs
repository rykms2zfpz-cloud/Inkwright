// Later suggestions follow from what the author decided (F4, ADR 174): only kept things count, a page filled earlier notices
// that the story changed, and new suggestions leave alone what the author kept, wrote or changed.
import { test, expect } from 'vitest';
import { createRequire } from 'node:module';
import * as S from '../src/storySoFar.js';
import { detailArc, hasAuto, idea, keepAll, setIdeas, suggestStep, weight } from '../src/suggest.js';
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

// ---------- relationships, thin genres, needs (F4, part 2) ----------
const LENGTHS = [['length.novella', 40000], ['length.novel', 110000], ['length.series', 600000], ['length.serial', 2500000]];
const sized = (/** @type {any} */ bp, /** @type {number} */ words) => ({ ...bp, length: { ...bp.length, words, tier: lib.byKind.length.find((/** @type {any} */ l) => (l.words.min ?? 0) <= words && words <= (l.words.max ?? Infinity)).id } });
const item = (/** @type {any} */ a) => byId.get(a.fromTemplate.id);
const arcsOf = (/** @type {any} */ bp, /** @type {string} */ seed, again = false) => suggestStep(bp, step('step.arcs'), o(bp, seed), again);

test('romantasy, 1,000 stories, short and long: always an arc about the two people, and something between them in every arc', () => {
  const beats = new Map(view.parts.character.beats.map((/** @type {any} */ b) => [b.id, b.phase]));
  for (const [, words] of LENGTHS) {
    const bp = sized(story('genre.romantasy'), /** @type {number} */ (words)), c = o(bp);
    for (let i = 0; i < 250; i++) {
      const { arcs } = suggestStep(bp, step('step.arcs'), { ...c, rnd: random(`r${words}-${i}`) });
      expect(arcs.some((/** @type {any} */ a) => item(a).tags.includes('relationship') && item(a).tags.includes('romance'))).toBe(true);
      const phases = arcs.map((/** @type {any} */ a) => beats.get(a.parts.bonds[0]?.id));
      expect(phases.every(Boolean)).toBe(true);
      // the love story only moves forward, and ends well
      expect(phases).toEqual([...phases].sort());
      if (arcs.length > 1) expect(phases.at(-1)).toBe(5);
    }
  }
}, 60000);

test('a tragic love story does not end in a promise; "Suggest again" in one arc keeps the step between the two; no love, no steps', () => {
  const bp = arcsOf({ ...story('genre.pnr'), endingTone: 'tragic' }, 't');
  expect(Math.max(...bp.arcs.map((/** @type {any} */ a) => a.parts.bonds[0].phase))).toBe(4);
  const again = detailArc(bp.arcs[1], view.parts.families, ['romance'], random('x'), true);
  expect(again.parts.bonds).toEqual(bp.arcs[1].parts.bonds);
  expect(again.parts.events).not.toEqual(bp.arcs[1].parts.events);
  expect(arcsOf(story('genre.litrpg'), 't').arcs.some((/** @type {any} */ a) => a.parts.bonds.some((/** @type {any} */ b) => b.id.startsWith('beats.')))).toBe(false);
});

test('people the author keeps bring their arcs: a rival, a teacher', () => {
  const has = (/** @type {any[]} */ company, /** @type {string} */ id) => { let n = 0; for (let i = 0; i < 100; i++) if (arcsOf({ ...sized(story('genre.epic'), 1500000), company }, `p${i}`).arcs.some((/** @type {any} */ a) => a.fromTemplate.id === id)) n++; return n; };
  const person = (/** @type {string} */ id) => ({ uid: `${id}-1`, role: view.parts.cast.parts.roles.find((/** @type {any} */ r) => r.id === id).title, name: 'Ro Vale', side: 'ally', important: true, parts: {} });
  expect(has([person('rival')], 'arc.rivals')).toBeGreaterThan(2 * has([], 'arc.rivals'));
  expect(has([person('mentor')], 'arc.pupil-passes-the-teacher')).toBeGreaterThan(2 * has([], 'arc.pupil-passes-the-teacher'));
});

test('every genre has at least five arcs that fit it; a villain story rarely opens with a tutorial', () => {
  const thin = lib.byKind.genre.map((/** @type {any} */ g) => [g.id, blueprint.check(story(g.id), lib).scores.arc.filter((/** @type {any} */ s) => s.score > 0 && !s.conflicts.length && !byId.get(s.id).shift).length]).filter((/** @type {any} */ x) => x[1] < 5);
  expect(thin).toEqual([]);
  let tutorials = 0, own = 0;
  for (let i = 0; i < 200; i++) { const { arcs } = arcsOf(story('genre.villain-lead'), `v${i}`); if (arcs.some((/** @type {any} */ a) => a.fromTemplate.id === 'arc.tutorial')) tutorials++; own += arcs.filter((/** @type {any} */ a) => item(a).genres.includes('genre.villain-lead')).length / arcs.length; }
  expect(tutorials).toBeLessThan(6);
  expect(own / 200).toBeGreaterThan(0.6);
});

test('an arc made for another kind of story does not fill a gap; arcs that work anywhere do', () => {
  for (const g of lib.byKind.genre) {
    const bp = story(g.id), fits = new Map(blueprint.check(bp, lib).scores.arc.map((/** @type {any} */ s) => [s.id, s.score > 0])), c = o(bp);
    let foreign = 0, all = 0;
    for (let i = 0; i < 40; i++) for (const a of suggestStep(bp, step('step.arcs'), { ...c, rnd: random(`${g.id}${i}`) }).arcs) { all++; if (!fits.get(a.fromTemplate.id) && !item(a).anywhere && !item(a).shift) foreign++; }
    expect(foreign / all, g.id).toBeLessThan(0.03);
  }
  const cozy = Array.from({ length: 60 }, (_, i) => arcsOf(story('genre.cozy'), `c${i}`).arcs).flat();
  expect(cozy.filter((/** @type {any} */ a) => item(a).anywhere === 'serious').length / cozy.length).toBeLessThan(0.02);
});

test('a mood on a card fits any story, but not the opposite one', () => {
  const dark = { title: 'A', tags: [], lean: ['dark', 'grimdark'] }, plain = { title: 'B', tags: [] };
  const w = (/** @type {string[]} */ ...tags) => weight(dark, tags) / weight(plain, tags);
  expect([w(), w('litrpg'), w('grimdark'), w('cozy')]).toEqual([1, 1, 3, 0.05]);
  const all = decks.flatMap((/** @type {any} */ d) => d.cards).filter((/** @type {any} */ c) => c.lean);
  expect(all.length).toBeGreaterThan(90);
});

test('what a story needs, not only what clashes: love, a mystery and a sport without their arc get advice, with arcs that help', () => {
  const said = (/** @type {any} */ bp) => blueprint.check(bp, lib).warnings.map((/** @type {any} */ e) => e.id).filter((/** @type {string} */ id) => id.startsWith('rule.n'));
  const arcs = (/** @type {string[]} */ ...ids) => ids.map((id, i) => ({ uid: `a${i}`, fromTemplate: { id: `arc.${id}`, version: 1 }, name: id, words: 40000 }));
  const none = ['journey', 'survival', 'faction-war'];
  expect(said({ ...story('genre.romantasy'), arcs: arcs(...none) })).toEqual(['rule.n1-love-needs-an-arc']);
  expect(said({ ...story('genre.mystery-horror'), arcs: arcs(...none) })).toEqual(['rule.n2-mystery-needs-a-case']);
  expect(said({ ...story('genre.sports'), arcs: arcs(...none) })).toEqual(['rule.n3-sport-needs-a-match']);
  expect(said({ ...story('genre.romantasy'), arcs: arcs(...none, 'the-break') })).toEqual([]);
  // an arc of the author's own can be the one that is needed
  expect(said({ ...story('genre.romantasy'), arcs: [...arcs(...none), { uid: 'own', fromTemplate: null, name: 'The two of them', words: 40000 }] })).toEqual([]);
  for (const r of lib.rules.filter((/** @type {any} */ x) => x.id.startsWith('rule.n'))) for (const id of r.suggest) expect(byId.has(id), id).toBe(true);
});
