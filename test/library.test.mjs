// Reference library (ADR 063): weights, passages, the store and the token budget. All text here is made up.
import { test, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import fc from 'fast-check';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const weigh = require('../electron/library/weigh.cjs');
const { fromBook, withBreaks } = require('../electron/library/passages.cjs');
const { open, fileOf } = require('../electron/library/store.cjs');
const { pick, terms, excerpt } = require('../electron/library/pick.cjs');
const { estTokens } = require('../electron/ai/promptBuilder.cjs');
const { clean } = require('../electron/library/clean.cjs');
const { BREAK } = require('../electron/voice/epub.cjs');

/** @type {(() => void)[]} */
const cleanup = [];
afterEach(() => { for (const f of cleanup.splice(0).reverse()) f(); });
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-library-')); cleanup.push(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const opened = (d = temp()) => { const s = open(d); cleanup.push(() => s.close()); return s; };
const sha = (/** @type {string} */ c) => c.repeat(64);
const info = (/** @type {string} */ c, o = {}) => ({ sha256: sha(c), title: `Book ${c}`, author: `Author ${c}`, words: 1000, chapters: 2, genre: 'LitRPG', lead: 'Female', ...o });
const passage = (/** @type {string} */ text, o = {}) => ({ chapter: 1, position: 'whole', words: 300, dialogue: 0, adult: false, prose: 0.9, text, ...o });
const about = (/** @type {string} */ s, n = 12) => Array.from({ length: n }, (_, i) => `${s} The lamp by door ${i} burned low, and nobody in the hall spoke for a while.`).join('\n\n');

test('few ratings count less than many, whatever the scale', () => {
  const few = weigh.rating([{ value: 5, count: 10 }]), many = weigh.rating([{ value: 4.5, count: 10000 }]);
  assert.ok(few > 4.2 && few < 4.25 && many > 4.45 && many < 4.5, `${few} ${many}`);
  assert.equal(weigh.rating([{ value: 9, max: 10, count: 10000 }]), many);
  assert.equal(weigh.rating([]), 4.2);
  assert.equal(weigh.rating([{ value: 9, count: 50 }, { value: 4, count: -3 }, { value: NaN, count: 5 }]), 4.2, 'impossible ratings are ignored');
});

test('the prose score puts clean prose above shouted stock phrases', () => {
  const clean = about('She set the bowl down.');
  const rough = Array.from({ length: 20 }, () => 'He couldn\'t help but laugh!! "You are courting death!!" His expression changed , and he was stunned!').join('\n\n');
  assert.ok(weigh.prose(clean) > weigh.prose(rough) + 0.4, `${weigh.prose(clean)} ${weigh.prose(rough)}`);
  assert.equal(weigh.prose('Too short.'), 0);
});

test('a jump in time starts a new scene when the marks are gone', () => {
  assert.equal(withBreaks('One.\n\nThe next morning it rained.\n\nTwo.'), `One.\n\n${BREAK}\n\nThe next morning it rained.\n\nTwo.`);
  assert.equal(withBreaks(`One.\n\n${BREAK}\n\nMeanwhile, two.`), `One.\n\n${BREAK}\n\nMeanwhile, two.`);
  assert.equal(withBreaks('Meanwhile, one.'), 'Meanwhile, one.');
});

test('a book gives an even sample; explicit text with a sign of a minor is never kept', () => {
  const ch = (/** @type {string} */ s) => about(s, 25);
  const book = (/** @type {string[]} */ texts) => ({ sha256: sha('a'), chapters: texts.map((text, i) => ({ index: i + 1, title: `Chapter ${i + 1}`, text })) });
  const r = fromBook(book(Array.from({ length: 40 }, () => ch('Rain fell.'))), { perBook: 10 });
  assert.equal(r.passages.length, 10);
  assert.deepEqual(r.passages.map(p => p.chapter), [1, 5, 9, 13, 17, 21, 25, 29, 33, 37]);
  const x = fromBook(book([ch('Her nipples hardened.'), ch('Her nipples hardened at the school gate.'), ch('Rain fell.')]));
  assert.deepEqual(x.passages.map(p => [p.chapter, p.adult]), [[1, true], [3, false]]);
  assert.equal(x.leftOut, 1);
});

test('the store keeps books, ratings and blocks; replacing a book leaves nothing behind', () => {
  const dir = temp();
  const s = open(dir);
  s.addBook(info('a'), [passage('The duel began at dawn.'), passage('A duel of words.')]);
  s.addBook(info('b'), [passage('Soup for the duel guests.')]);
  s.setRatings(sha('b'), [{ source: 'author', value: 4.8, count: 20000 }]);
  assert.deepEqual(s.list().map(b => [b.title, b.passages]), [['Book b', 1], ['Book a', 2]]);
  s.addBook(info('b'), [passage('Another duel.')]);
  assert.equal(s.list()[0].ratings[0].count, 20000, 'ratings survive a new import');
  assert.equal(s.search(['soup']).length, 0);
  const first = s.search(['duel']);
  assert.equal(first.length, 3);
  s.block(first[0].id, true);
  assert.equal(s.search(['duel']).length, 2);
  s.close();
  const again = opened(dir);
  assert.equal(again.search(['duel']).length, 2, 'it is all on disk');
  again.removeBook(sha('a'));
  assert.deepEqual(again.list().map(b => b.title), ['Book b']);
  assert.throws(() => again.setRatings(sha('a'), []), /no longer/);
});

test('a damaged library file gives a plain sentence and is not touched', () => {
  const dir = temp();
  fs.mkdirSync(path.dirname(fileOf(dir)), { recursive: true });
  fs.writeFileSync(fileOf(dir), 'not a database, '.repeat(400));
  assert.throws(() => open(dir), { code: 'LIBRARY_DAMAGED' });
  assert.match(fs.readFileSync(fileOf(dir), 'utf8'), /^not a database/);
});

test('search words cannot break the query', () => {
  const s = opened();
  s.addBook(info('a'), [passage('A quiet duel.')]);
  fc.assert(fc.property(fc.array(fc.string()), ws => { s.search(ws); }), { numRuns: 100 });
  assert.deepEqual(s.search(['"', '*', 'NEAR(']), []);
});

test('the picker matches the scene, spreads authors, and keeps adult passages out unless asked', () => {
  const s = opened();
  s.addBook(info('a'), [passage(about('The duel in the arena began with a feint.')), passage(about('Another duel in the arena ended.'))]);
  s.addBook(info('b'), [passage(about('They fought a duel while the arena roared.'))]);
  s.addBook(info('c'), [passage(about('He stirred the soup.')), passage(about('The arena duel turned intimate.'), { adult: true })]);
  const ask = { text: 'Mira fights a duel in the arena against Soup.', names: ['Mira', 'Soup'] };
  const got = pick(s, ask);
  assert.deepEqual(got.map(p => p.author).sort(), ['Author a', 'Author b']);
  assert.match(got[0].why, /duel/);
  assert.ok(pick(s, { ...ask, adult: true, max: 3 }).some(p => p.author === 'Author c'));
  assert.ok(!pick(s, { ...ask, avoid: got.map(p => p.id) }).some(p => got.some(g => g.id === p.id)));
  assert.deepEqual(pick(s, { text: '' }), []);
  assert.deepEqual(terms('Mira duel duel arena with that', ['Mira']), ['duel', 'arena']);
  // filler is not searched for, telling words are (ADR 063: "first" and "whether" counted like "lighthouse")
  assert.deepEqual(terms('Whether everyone really became someone different, she first seems to start; perhaps nothing happens instead.'), []);
  const telling = 'lighthouse duel alone inside outside second third half three hundred dawn midnight silent afraid home door hand face child brother king blood promise secret letter storm trial leaves ending';
  for (const w of telling.split(' ')) assert.deepEqual(terms(w), [w], w);
  assert.deepEqual(terms('A duel.\nPOV: Mira, third person, past tense'), ['duel'], 'how it is told is not searched for');
});

test('clean prose wins over a closer match in rough prose, and a chance hit is not enough', () => {
  const s = opened();
  s.addBook(info('a'), [passage(about('The duel in the arena, a duel, a duel!!'), { prose: 0.5 })]);
  s.addBook(info('b'), [passage(about('The duel in the arena began.'), { prose: 0.95 })]);
  s.addBook(info('c'), [passage(about('An arena stood empty.'))]);
  assert.deepEqual(pick(s, { text: 'a duel in the arena', max: 3 }).map(p => p.author), ['Author b', 'Author a']);
});

test('the token budget is never exceeded', () => {
  const s = opened();
  for (const c of ['a', 'b', 'c']) s.addBook(info(c), [passage(about('The duel in the arena went on.', 60))]);
  fc.assert(fc.property(fc.integer({ min: 0, max: 4000 }), fc.integer({ min: 1, max: 4 }), (tokens, max) => {
    const got = pick(s, { text: 'a duel in the arena', tokens, max });
    assert.ok(got.length <= max && got.reduce((n, p) => n + estTokens(p.text), 0) <= tokens);
  }), { numRuns: 60 });
  assert.equal(excerpt('word '.repeat(5000), ['word'], 100), '', 'a paragraph that does not fit is not cut in half');
});

test('notices of copy sites are cut out, the story around them stays', () => {
  for (const ad of ['Find the original chapter at novelping(.)com.', 'This chapter was copied from novelping dot com without permission.', 'Follow the newest chapters on nоvelping.com.', 'New chapters come out on nov\u200belping . com first.',
    'Enjoying the story? Read on at NovelPing.', 'Remember [www.example.com] for one second, update fast, free to read!']) {
    assert.equal(clean(`She drew the blade. ${ad}\n\nHe ran.`), 'She drew the blade.\n\nHe ran.', ad);
    assert.equal(clean(`She drew the blade.\n${ad}\n\nHe ran.`), 'She drew the blade.\n\nHe ran.', ad);
  }
  assert.equal(clean('One.\n\nOceanofPDF.com\n\nTwo.'), 'One.\n\nTwo.');
  for (const story of ['“Awwwww.” She pouted.', 'He read this novel at home. Come and see, she said.', 'Follow the road. Net the fish.', 'Анна сказала: да.', 'New chapters of her life began.']) assert.equal(clean(story), story);
  const s = opened();
  s.addBook(info('a'), [passage('A duel. Read this novel at novelping.com for the best experience.')]);
  assert.equal(s.text(s.search(['duel'])[0].id), 'A duel.', 'also for books imported before');
});

test('a word is not found inside another word', () => {
  const s = opened();
  s.addBook(info('a'), [passage(about('It was gutwrenching to see the harbour burn.'))]);
  assert.equal(pick(s, { text: 'The wren sees the harbour burn.' })[0].why, 'harbour, burn');
  assert.match(excerpt('A gutwrenching night.\n\nA wren sang.', ['wren'], 9), /wren sang/);
});

test('a book this draft already learned from steps back when another one fits as well', () => {
  const s = opened();
  s.addBook(info('a'), [passage(about('The duel in the arena began.'), { prose: 0.95 })]);
  s.addBook(info('b'), [passage(about('The duel in the arena began.'), { prose: 0.9 })]);
  const ask = { text: 'a duel in the arena', max: 1 };
  assert.equal(pick(s, ask)[0].title, 'Book a');
  assert.equal(pick(s, { ...ask, books: ['Book a'] })[0].title, 'Book b');
});
