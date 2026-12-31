// Story cards (ADR 112): the decks, what they write into the plan, dealing, and more cards from an AI.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { HAND, dealStory, hand, keptOf, progress, random, shuffled, toggleCard } from '../src/storyCards.js';
const require = createRequire(import.meta.url);
const S = require('../electron/core/storyCards.cjs');
const blueprint = require('../electron/core/blueprint.cjs');
const planner = require('../electron/core/planner.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
const minorGate = require('../electron/ai/minorGate.cjs');
const knowledge = require('../electron/core/knowledge.cjs');

const acts = S.load(), decks = acts.flatMap(a => a.decks);
const lib = blueprint.defaultLib();
const keep = (bp, id, ...n) => n.reduce((b, i) => toggleCard(b, decks.find(d => d.id === id), decks.find(d => d.id === id).cards[i]), bp);

test('the decks: six acts for the card path, the others for the guided pages; plenty of cards for every question, nothing sexual, no banned names', () => {
  assert.deepEqual(acts.filter(a => !a.more).map(a => a.id), ['promise', 'hero', 'world', 'against', 'road', 'voice']);
  assert.equal(acts.length, 16);
  for (const d of decks) if (!d.old) assert.ok(d.cards.length >= 7, `${d.id} has only ${d.cards.length} cards`);
  assert.ok(decks.reduce((n, d) => n + d.cards.length, 0) > 1400);
  const text = decks.filter(d => d.id !== 'limits').flatMap(d => d.cards).map(c => `${c.title} ${c.text}`).join('\n');
  assert.equal(minorGate.isSexual(text), false);
  for (const n of knowledge.bannedNames) assert.ok(!new RegExp(`\\b${n}\\b`, 'i').test(text), n);
});

test('a broken deck is refused with every problem named', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-cards-'));
  fs.writeFileSync(path.join(dir, 'a.json'), JSON.stringify({ id: 'a', title: 'A', intro: '', decks: [{ id: 'x', question: '?', to: 'no.where', cards: [' | only a text', 'Twice | a', 'Twice | b'] }] }));
  assert.throws(() => S.load(dir), /3 problem.*no "no.where".*needs a title.*there twice/s);
});

test('kept cards become plan fields, people, entries and a premise', () => {
  let bp = blueprint.fresh(lib);
  bp = keep(bp, 'hero-start', 0); bp = keep(bp, 'hero-want', 0); bp = keep(bp, 'opening', 0); bp = keep(bp, 'foe-who', 0); bp = keep(bp, 'bonds', 0); bp = keep(bp, 'secrets', 0); bp = keep(bp, 'world-gods', 0);
  bp = toggleCard(bp, decks.find(d => d.id === 'hero-name'), { title: 'Mara Venn' });
  const { values, lists } = blueprint.seeds(blueprint.save(createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-cards-'))), bp, lib), lib);
  assert.match(values['core.premise'], /^Mara Venn: a courier who knows every back door\. Without warning/);
  assert.match(values['world.cosmology'], /^Gods who walk about\./);
  const [hero, foe] = lists.characters;
  assert.equal(hero.name, 'Mara Venn');
  assert.match(hero.fields.want, /^To go home\./);
  assert.equal(foe.name, 'The opponent');
  assert.deepEqual(Object.keys(lists.relationships[0].fields), ['start', 'turns', 'end']);
  assert.match(lists.mysteries[0].fields.question, /\?$/);
  assert.ok(lists.mysteries[0].fields.truth);
  assert.match(hero.fields.role, /^Protagonist\./);
  assert.match(foe.fields.role, /^Antagonist\./);
});

test('a whole story by cards fills the plan and leaves only details open', () => {
  let bp = dealStory({ ...blueprint.fresh(lib), genres: [{ fromTemplate: { id: 'genre.epic', version: 1 }, role: 'primary' }] }, acts, ['epic'], random('a'));
  assert.ok(acts.every(a => progress(bp, a).done === a.decks.filter((/** @type {any} */ d) => !d.old).length));
  const s = planner.fresh('T');
  blueprint.applySeeds(s, blueprint.seeds(bp, lib), planner);
  for (const k of ['core.premise', 'core.payout', 'core.tone', 'core.edge', 'world.power', 'plan.start', 'plan.finale', 'style.voice', 'style.pov']) assert.ok(s.values[k], k);
  const flags = require('../electron/core/checks.cjs').planIssues(s).map(c => c.id);
  for (const id of ['no-antagonist', 'power-limit']) assert.ok(!flags.includes(id), id);
  const open = planner.summary(s).topics.map(t => [t.id, t.progress]);
  assert.ok(open.filter(([, p]) => p > 0).length >= 9, JSON.stringify(open));
});

test('cards for a running plan: replace or add to a field, add entries, never overwrite one that is there', () => {
  const s = planner.fresh('T');
  S.use(s, 'core.tone', [{ title: 'Dry and funny', text: 'People joke.' }], false, planner.upsert);
  assert.equal(s.values['core.tone'], 'Dry and funny. People joke.');
  S.use(s, 'core.tone', [{ title: 'Grim' }], true, planner.upsert);
  assert.equal(s.values['core.tone'], 'Dry and funny. People joke. Grim');
  S.use(s, 'places', [{ title: 'The harbour town', text: 'Salt and gulls.' }], false, planner.upsert);
  S.use(s, 'places', [{ title: 'The harbour town', text: 'Something else.' }, { title: 'The night train', text: 'It stops.' }], false, planner.upsert);
  assert.deepEqual(s.lists.places.map(p => [p.name, p.fields.look]), [['The harbour town', 'Salt and gulls.'], ['The night train', 'It stops.']]);
  assert.ok(s.edited.includes('core.tone') && s.edited.includes('places:The night train'));
  assert.throws(() => S.use(s, 'hero.want', [{ title: 'x' }], false, planner.upsert), /no cards/);
});

test('an ending card replaces the tone a genre usually has, not the one the author chose', () => {
  const bp = keep({ ...blueprint.fresh(lib), endingTone: 'ambiguous', endingBy: 'genre' }, 'ending', 0);
  assert.ok(!/Ending tone/.test(blueprint.compile(bp, lib, {}).text));
  assert.match(blueprint.compile({ ...bp, endingBy: 'author' }, lib, {}).text, /Ending tone: ambiguous/);
  assert.match(blueprint.compile({ ...bp, cards: [] }, lib, {}).text, /Ending tone: ambiguous/);
});

test('dealing: the same hand until the author asks for a new one; genres come first; every card gets its turn', () => {
  const d = decks.find(x => x.id === 'hero-start');
  const order = shuffled(d, ['space'], random('x'));
  assert.deepEqual(order, shuffled(d, ['space'], random('x')));
  const seen = new Set();
  for (let r = 0; r * HAND < order.length; r++) { const h = hand(order, r); assert.equal(h.length, HAND); h.forEach(c => seen.add(c.id)); }
  assert.equal(seen.size, d.cards.length);
  let early = 0, late = 0;
  for (let i = 0; i < 200; i++) { const o = shuffled(d, ['space'], random(String(i))); if (o.slice(0, 6).some(c => c.tags.includes('space'))) early++; if (o.slice(-6).some(c => c.tags.includes('space'))) late++; }
  assert.ok(early > late * 1.5, `${early} early, ${late} late`);
});

test('keeping: one answer swaps, the others take as many as the author likes, a second click takes the card out', () => {
  const one = decks.find(d => d.id === 'hero-arc'), three = decks.find(d => d.id === 'feel');
  let bp = toggleCard(toggleCard({ cards: [] }, one, one.cards[0]), one, one.cards[1]);
  assert.deepEqual(keptOf(bp, 'hero-arc').map(c => c.title), [one.cards[1].title]);
  bp = { cards: [] };
  for (let i = 0; i < 5; i++) bp = toggleCard(bp, three, three.cards[i]);
  assert.equal(keptOf(bp, 'feel').length, 5);
  bp = toggleCard(bp, three, three.cards[0]);
  assert.equal(keptOf(bp, 'feel').length, 4);
});

test('more cards from an AI: it sees the story so far, and repeats and empty answers are dropped', async () => {
  const bp = keep({ ...blueprint.fresh(lib), cards: [] }, 'hero-start', 0);
  let asked;
  const cards = await S.ideas(bp, 'hero-want', { direction: 'darker', seen: ['To go home'] }, async q => { asked = q; return { cards: [{ title: 'To go home', text: 'x' }, { title: 'To be forgiven.', text: 'By one person.' }, { title: '', text: 'y' }] }; });
  assert.deepEqual(cards.map(c => [c.id, c.title]), [['ai.hero-want.to-be-forgiven', 'To be forgiven']]);
  assert.match(asked.prompt, /A courier who knows every back door/);
  assert.match(asked.prompt, /darker/);
  await assert.rejects(() => S.ideas(bp, 'hero-want', {}, async () => ({ cards: [] })), /no usable ideas/);
  // names: told to send names, and the names every AI picks are dropped
  const names = await S.ideas(bp, 'hero-name', {}, async q => { asked = q; return { cards: [{ title: 'Elara Voss', text: 'x' }, { title: 'Bram Tolliver', text: 'Sounds like a baker.' }] }; });
  assert.deepEqual(names.map(c => c.title), ['Bram Tolliver']);
  assert.match(asked.system, /only the name/);
});

test('ideas for a question that has no deck: an arc or a person, with examples; the rest works the same', async () => {
  let asked;
  const cards = await S.ideas({ ...blueprint.fresh(lib), cards: [] }, { id: 'arc-1.events', question: 'An arc of the story: Academy. What happens, in order', examples: [{ title: 'The entrance test', text: 'It measures something else.' }] },
    { seen: ['The entrance test'] }, async q => { asked = q; return { cards: [{ title: 'The entrance test', text: 'x' }, { title: 'A bed too many', text: 'Nobody says whose.' }] }; });
  assert.match(asked.prompt, /Question: An arc of the story: Academy\. What happens, in order[\s\S]*- The entrance test: It measures/);
  assert.deepEqual(cards, [{ id: 'ai.arc-1.events.a-bed-too-many', title: 'A bed too many', text: 'Nobody says whose.', tags: [] }]);
});

test('cards that become entries have the form the plan needs: a bond begins, turns and ends; a secret has its question and its truth; every tag exists', () => {
  const card = (/** @type {string} */ id) => decks.find(d => d.id === id).cards;
  for (const id of ['bonds', 'love-kind']) for (const c of card(id)) assert.deepEqual(Object.keys(S.entry('relationships', c).fields), ['start', 'turns', 'end'], `${id}: ${c.title}`);
  for (const id of ['secrets', 'sys-from']) for (const c of card(id)) assert.ok(S.entry('mysteries', c).fields.truth, `${id}: ${c.title}`);
  const tags = new Set(lib.items.flatMap((/** @type {any} */ i) => i.tags));
  for (const d of decks) for (const c of d.cards) for (const t of [...c.tags, ...(c.lean || [])]) assert.ok(tags.has(t), `${d.id}: ${c.title}: no genre, System or arc has the tag "${t}"`);
});
