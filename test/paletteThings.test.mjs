// S15 (ADR 145): Ctrl+K understands a thing and a chapter ("Kael at chapter 300") and offers what can be done with it.
import { test, expect } from 'vitest';
import { chapterIn, things } from '../src/paletteThings.js';

const names = [
  { name: 'Kael Voss', names: ['Kael Voss', 'the Wolf'], kind: 'character', sheet: 'kael', text: 'Guard. Now: a king.' },
  { name: 'Kaelin', names: ['Kaelin'], kind: 'character', sheet: '', text: '' },
  { name: 'Greywater', names: ['Greywater'], kind: 'place', sheet: '', text: 'A harbour.' },
  { name: 'Mara', names: ['Mara'], kind: 'character', sheet: 'mara', text: '' },
];
const chapters = Array.from({ length: 12 }, (_, i) => ({ path: `Chapters/${i + 1}.md`, title: `T${i + 1}` }));
const ids = (q, o = {}) => things(q, { names, chapters, ...o }).items.map(x => x.id);
const labels = q => things(q, { names, chapters }).items.map(x => x.label);

test('a chapter in the words, in the ways people write it', () => {
  for (const q of ['Kael at chapter 3', 'kael ch 3', 'Kael in ch. 3', 'Kael as of chapter 3', 'chapter 3 Kael', 'Kael@3', 'Kael chap 3']) expect(chapterIn(q), q).toMatchObject({ chapter: 3, rest: expect.stringMatching(/^kael$/i) });
  expect(chapterIn('chapter 12')).toEqual({ chapter: 12, rest: '' });
  expect(chapterIn('go to chapter 12')).toEqual({ chapter: 12, rest: '' });
  expect(chapterIn('12')).toEqual({ chapter: 12, rest: '' });
  for (const q of ['Kael', 'chapter', 'the 12 swords', 'launch 3 boats', 'Kael 3']) expect(chapterIn(q).chapter, q).toBe(null);
});

test('a character: sheet, talk and graph, now or in a chapter', () => {
  expect(labels('kael')).toEqual(['Kael Voss: open the sheet', 'Kael Voss: talk to them', 'Kael Voss: show in the story graph', 'Kaelin: show in the story graph']);
  expect(labels('kael at chapter 3')).toEqual(['Kael Voss at chapter 3: stats', 'Kael Voss at chapter 3: talk to them', 'Kael Voss at chapter 3: relationships', 'Kaelin at chapter 3: relationships', 'Go to chapter 3 · T3']);
  expect(things('kael at chapter 3', { names, chapters }).items[0]).toMatchObject({ hint: 'Guard. Now: a king.', ask: { page: 'cast', id: 'kael', tab: 'stats', chapter: 3 } });
  expect(things('wolf ch 3', { names, chapters }).items[2].ask).toEqual({ page: 'graph', name: 'Kael Voss', chapter: 3 });
});

test('a place has no sheet and no relationships; a chapter goes to the chapter', () => {
  expect(labels('greywater at chapter 3')).toEqual(['Greywater: show in the story graph', 'Go to chapter 3 · T3']);
  expect(ids('chapter 12')).toEqual(['go:12']);
  expect(things('chapter 12', { names, chapters }).items[0].open).toBe('Chapters/12.md');
});

test('a chapter the book does not have yet: the last one, and the label says which', () => {
  expect(labels('mara at chapter 300')[0]).toBe('Mara at chapter 12: stats');
  expect(labels('chapter 300')).toEqual(['Go to chapter 12 · T12']);
  expect(ids('chapter 3', { chapters: [] })).toEqual([]);
});

test('first in the list only when the name was meant', () => {
  expect(things('kael', { names, chapters }).first).toBe(true);
  expect(things('the wolf', { names, chapters }).first).toBe(true);
  expect(things('ka', { names, chapters }).first).toBe(false);
  expect(things('greyw ch 2', { names, chapters }).first).toBe(true);
  for (const q of ['', 'k', 'xyz', 'ael']) expect(ids(q), q).toEqual([]);
});

test('search by meaning: a reading that is over before the line saw it run still brings the results', async () => {
  const { justDone, nothingSeen } = await import('../src/useJobDone.js');   // the same rule for every page now
  const done = { id: 'a', kind: 'meaning', status: 'done', started: 1 };
  const isNews = (/** @type {any} */ was, /** @type {any} */ job, /** @type {string | null | undefined} */ mine) => !!justDone({ ...nothingSeen(), since: 2, ...was }, job, 'meaning', { mine });
  expect(isNews({}, done, 'a')).toBe(true);                       // over at once
  expect(isNews({ running: 'a' }, done, undefined)).toBe(true);   // started before the palette was opened
  expect(isNews({ told: 'a' }, done, 'a')).toBe(false);           // told already
  expect(isNews({}, done, undefined)).toBe(false);                // an old one
  expect(isNews({}, done, null)).toBe(false);
});
