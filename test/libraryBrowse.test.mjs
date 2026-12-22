// The scene browser of the reference library (ADR 063). All text here is made up.
import { test, afterEach } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { open } = require('../electron/library/store.cjs');
const { browse, person } = require('../electron/library/browse.cjs');

/** @type {(() => void)[]} */
const cleanup = [];
afterEach(() => { for (const f of cleanup.splice(0).reverse()) f(); });
function library() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-browse-'));
  const s = open(d);
  cleanup.push(() => fs.rmSync(d, { recursive: true, force: true }), () => s.close());
  return s;
}
const sha = (/** @type {string} */ c) => c.repeat(64);
const info = (/** @type {string} */ c, o = {}) => ({ sha256: sha(c), title: `Book ${c}`, author: `Author ${c}`, words: 1000, chapters: 2, genre: 'LitRPG', lead: 'Female', ...o });
const passage = (/** @type {string} */ text, o = {}) => ({ chapter: 1, position: 'whole', words: 300, dialogue: 0, adult: false, prose: 0.9, text, ...o });
const she = (/** @type {string} */ s) => Array.from({ length: 10 }, () => `${s} She crossed the hall and set the lamp down. “I know my own mind, and I say no,” he said.`).join('\n\n');
const me = (/** @type {string} */ s) => Array.from({ length: 10 }, () => `${s} I crossed the hall and set my lamp down. “She knows,” he told me.`).join('\n\n');
const titles = (/** @type {{ hits: { title: string }[] }} */ r) => r.hits.map(h => h.title);

test('who tells it is read from the narration, not from the speech', () => {
  assert.equal(person(she('The duel began.')), 'third');
  assert.equal(person(me('The duel began.')), 'first');
  assert.equal(person(she('The duel began.').replace(/[“”]/g, '"')), 'third', 'straight quotes');
  assert.equal(person('I ran.'), '', 'too little to tell');
});

test('finds by words, genre, lead and person', () => {
  const s = library();
  s.addBook(info('a'), [passage(she('The duel in the arena began.'))]);
  s.addBook(info('b', { genre: 'Romance', lead: 'Male' }), [passage(me('The duel in the arena began.')), passage(me('Soup was served.'))]);
  assert.deepEqual(titles(browse(s, { text: 'duels, arena' })).sort(), ['Book a', 'Book b']);
  assert.deepEqual(titles(browse(s, { text: 'duel', genre: 'Romance' })), ['Book b']);
  assert.deepEqual(titles(browse(s, { text: 'duel', lead: 'Female' })), ['Book a']);
  assert.deepEqual(titles(browse(s, { text: 'duel', person: 'first' })), ['Book b']);
  assert.deepEqual(titles(browse(s, { text: 'duel', person: 'third' })), ['Book a']);
  assert.equal(browse(s, {}).hits.length, 3, 'no words: everything');
  assert.deepEqual(browse(s, { text: 'dragon' }), { hits: [], more: false, loose: false, partial: false });
});

test('all the words first; some of them only when nothing has all, and it says so', () => {
  const s = library();
  s.addBook(info('a'), [passage(she('The duel began.')), passage(she('The duel in the arena began.'))]);
  const both = browse(s, { text: 'duel arena' });
  assert.equal(both.hits.length, 1);
  assert.equal(both.loose, false);
  const some = browse(s, { text: 'duel dragon' });
  assert.equal(some.hits.length, 2);
  assert.equal(some.loose, true);
});

test('sorts by reader rating or prose, and a book without ratings says so', () => {
  const s = library();
  s.addBook(info('a'), [passage(she('A duel.'), { prose: 0.95 })]);
  s.addBook(info('b'), [passage(she('A duel.'), { prose: 0.7 })]);
  s.setRatings(sha('b'), [{ source: 'author', value: 4.9, count: 50000 }]);
  const rated = browse(s, { text: 'duel', sort: 'rated' });
  assert.deepEqual(titles(rated), ['Book b', 'Book a']);
  assert.deepEqual(rated.hits.map(h => !!h.rated), [true, false]);
  assert.deepEqual(titles(browse(s, { text: 'duel', sort: 'prose' })), ['Book a', 'Book b']);
  assert.equal(browse(s, { text: 'duel', sort: 'nonsense; DROP TABLE books' }).hits.length, 2);
});

test('three per book at most, and more pages when there are more', () => {
  const s = library();
  for (const c of ['a', 'b']) s.addBook(info(c), Array.from({ length: 6 }, () => passage(she('A duel.'))));
  const all = browse(s, { text: 'duel' });
  assert.deepEqual([all.hits.length, all.more], [6, false]);
  const some = browse(s, { text: 'duel', limit: 4 });
  assert.deepEqual([some.hits.length, some.more], [4, true]);
});

test('hidden passages are listed on their own and can come back; adult ones never show', () => {
  const s = library();
  s.addBook(info('a'), [passage(she('A duel.')), passage(she('Another duel.')), passage(she('An intimate duel.'), { adult: true })]);
  const id = browse(s, { text: 'duel' }).hits[0].id;
  s.block(id, true);
  assert.ok(!browse(s, { text: 'duel' }).hits.some(h => h.id === id));
  assert.deepEqual(browse(s, { blocked: true }).hits.map(h => h.id), [id]);
  s.block(id, false);
  assert.equal(browse(s, { text: 'duel' }).hits.length, 2);
  assert.equal(browse(s, { blocked: true }).hits.length, 0);
});

test('what is typed cannot break the search, and a long paragraph still gives a preview', () => {
  const s = library();
  s.addBook(info('a'), [passage(`A duel. ${'word '.repeat(900)}`)]);
  for (const text of ['"', 'NEAR(', 'a AND', '* OR "', '😀']) browse(s, { text });
  const [h] = browse(s, { text: 'duel' }).hits;
  assert.match(h.text, /^A duel\. word .* …$/s);
  assert.ok(h.text.length < 800);
});
