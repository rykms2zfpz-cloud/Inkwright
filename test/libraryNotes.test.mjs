// Scene notes (ADR 063): Claude may see them, so nothing of the book may be in them. Text and model are made up here.
import { test, afterEach } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { open, fileOf } = require('../electron/library/store.cjs');
const notes = require('../electron/library/notes.cjs');
const { craft } = require('../electron/library/service.cjs');
const brainstorm = require('../electron/core/brainstorm.cjs');
const { estTokens } = require('../electron/ai/promptBuilder.cjs');

/** @type {(() => void)[]} */
const cleanup = [];
afterEach(() => { for (const f of cleanup.splice(0).reverse()) f(); });
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-notes-')); cleanup.push(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const PASSAGE = 'The bell of Varrowmere rang as Ilsabet raised her blade in the arena. "You will lose this duel," said Tomas. The crowd leaned in, and Ilsabet smiled at the System window that only she could see.';
const NOTE = { kind: 'duel', setup: 'A weaker hero faces a rival who has never lost.', moves: ['The rival talks while the hero stays silent.', 'The hero gives up ground on purpose.', 'The watchers see too late where the hero was going.'], trick: 'Let the rival explain the danger, so the hero never has to.' };
const moves = (/** @type {string} */ m) => ({ ...NOTE, moves: [...NOTE.moves, m] });
const fill = (/** @type {any} */ s, /** @type {string} */ c, o = {}) => s.addBook({ sha256: c.repeat(64), title: `Book ${c}`, author: c, words: 900, chapters: 1 }, [{ chapter: 1, position: 'whole', words: 600, dialogue: 0, adult: false, prose: 0.9, text: PASSAGE, ...o }]);

test('a note with a name, a quote or explicit words from the passage is refused', () => {
  assert.equal(notes.problem(NOTE, PASSAGE), '');
  assert.equal(notes.problem(moves('The System window tells the hero what to do next.'), PASSAGE), '', 'words of the genre are fine');
  assert.equal(notes.problem(moves('Ilsabet reveals a hidden edge.'), PASSAGE), 'name');
  assert.equal(notes.problem(moves('then ilsabet’s hidden edge is shown.'), PASSAGE), 'name');
  assert.equal(notes.problem(moves('We hear that the crowd leaned in, and then silence.'), PASSAGE), '');
  assert.equal(notes.problem(moves('It says you will lose this duel, said the rival.'), PASSAGE), 'copied');
  assert.equal(notes.problem(moves('Her orgasm is the payoff of it.'), PASSAGE), 'explicit');
  assert.equal(notes.problem({ ...NOTE, kind: 'intimate' }, PASSAGE), 'kind');
  assert.equal(notes.problem({ ...NOTE, trick: '' }, PASSAGE), 'length');
  assert.equal(notes.problem(moves('It builds tension, hints at more and gives insight.'), PASSAGE), 'vague');
});

test('notes are made once per passage, never from adult ones; a refused note is asked again once and then dropped', async () => {
  const s = open(temp()); cleanup.push(() => s.close());
  fill(s, 'a'); fill(s, 'b'); fill(s, 'c', { adult: true }); fill(s, 'd', { prose: 0.4 });
  let calls = 0;
  const helper = async (/** @type {any} */ q) => { calls++; assert.match(q.prompt, /Varrowmere/); return calls <= 2 ? moves('Tomas loses his nerve at last.') : NOTE; };
  const r = await notes.make(s, { count: 10, helper });
  assert.deepEqual([r.total, r.made, r.refused, calls], [2, 1, 1, 3]);
  assert.equal((await notes.make(s, { count: 10, helper })).total, 0, 'nothing is studied twice');
  assert.equal(s.noteCount(), 1);
  const id = s.notes(5)[0].id;
  s.block(id, true);
  assert.deepEqual([s.notes(5).length, s.allNotes().length], [0, 0]);
});

test('an invented word that only one book uses counts as a name', () => {
  const s = open(temp()); cleanup.push(() => s.close());
  for (const c of '0123456789') fill(s, c, { text: 'The hero drew a sword and the rival stepped back.' });
  fill(s, 'a', { text: 'The hero lifted a duogem and the rival stepped back.' });
  assert.deepEqual(['duogem', 'rival', 'unheard'].map(w => s.onlyOneBook(w)), [true, false, false]);
  assert.equal(notes.problem(moves('A duogem hero steps in.'), 'The hero lifted a duogem.', w => s.onlyOneBook(w)), 'name');
});

test('three failures in a row stop the job with a sentence', async () => {
  const s = open(temp()); cleanup.push(() => s.close());
  for (const c of ['a', 'b', 'c', 'd']) fill(s, c);
  await assert.rejects(notes.make(s, { count: 10, helper: async () => { throw new Error('no model'); } }), /failed three times in a row \(no model\)/);
});

test('prompts get fitting notes without titles, inside the token limit, and only as inspiration', async () => {
  const dir = temp();
  const s = open(dir);
  for (const c of ['a', 'b', 'c', 'd']) fill(s, c);
  await notes.make(s, { count: 10, helper: async () => NOTE });
  const got = notes.forPrompt(s, { text: 'A duel in the arena' });
  assert.equal(got.split('\n').length, 2, 'at most two of one kind');
  assert.ok(!/Book|Varrowmere|Ilsabet/.test(got));
  for (const tokens of [0, 60, 130, 500]) assert.ok(estTokens(notes.forPrompt(s, { text: 'A duel in the arena', tokens })) <= tokens);
  s.close();
  assert.equal(craft(dir, {}, { text: 'a duel in the arena' }), got);
  assert.equal(craft(dir, { references: false }, { text: 'a duel in the arena' }), '');
  assert.equal(craft(dir, {}, { text: 'gardening' }), '');
  assert.equal(craft(temp(), {}, { text: 'a duel' }), '');
  /** @type {string[]} */
  const prompts = [];
  await brainstorm.generate({ question: 'How does the duel end?', craft: got }, { claude: async (/** @type {any} */ o) => { prompts.push(o.prompt); return { candidates: Array.from({ length: 9 }, (_, i) => ({ title: `Idea ${i} ${'xyz'.repeat(i + 1)}`, pitch: `pitch${i} alpha${i} beta${i}`, implications: '', risks: '', probability: 0.05 })) }; } });
  assert.match(prompts[0], /HOW SCENES READERS LIKED WORK[\s\S]*never a fence[\s\S]*Trick: Let the rival/);
});

test('the question picks the notes, not the premise', async () => {
  const s = open(temp()); cleanup.push(() => s.close());
  for (const c of ['a', 'b', 'c', 'd']) fill(s, c);
  const kinds = ['romance', 'battle', 'battle', 'negotiation'];
  let i = 0;
  await notes.make(s, { count: 10, helper: async () => ({ ...NOTE, kind: kinds[i++] }) });
  const got = (/** @type {string} */ text, about = '') => (notes.forPrompt(s, { text, about }).match(/^- [^:]+/gm) || []).sort();
  assert.deepEqual(got('How does the slow romance with the ferryman start?', 'A battlemage on the border of a war'), ['- Confession / romance']);
  assert.deepEqual(got('How does she win the siege?'), ['- Battle (mass)', '- Battle (mass)']);
  assert.deepEqual(got('What does the healer eat?', 'war, siege and a treaty'), []);
  const known = require('../electron/voice/scenes.cjs').sceneTypes().filter((/** @type {any} */ t) => !t.adultOnly).map((/** @type {any} */ t) => t.id).sort();
  assert.deepEqual(Object.keys(notes.ASKS).sort(), known, 'every scene kind can be asked for');
});

test('a library from before notes is upgraded and keeps its books', () => {
  const dir = temp();
  let s = open(dir); fill(s, 'a'); s.close();
  const db = new DatabaseSync(fileOf(dir)); db.exec('DROP TABLE notes; ALTER TABLE books DROP COLUMN looked; PRAGMA user_version = 1;'); db.close();
  s = open(dir); cleanup.push(() => s.close());
  assert.deepEqual([s.list().length, s.noteCount(), s.unnoted(5).length], [1, 0, 1]);
  s.saveFound('a'.repeat(64), []);
  assert.ok(s.list()[0].looked);
});
