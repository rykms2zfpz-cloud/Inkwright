// Voice Lab C3 (ADR 060): stylometry. Texts are generated here (no copyrighted text).
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const st = require('../electron/voice/stylo.cjs');

// two invented "authors": A writes short past-tense sentences with dialogue; B writes long present-tense ones with adverbs
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = (/** @type {string[]} */ a) => /** @type {string} */ (a[Math.floor(rnd() * a.length)]);
const A = () => `${pick(['She', 'He', 'The guard', 'Mara'])} ${pick(['turned', 'looked', 'waited', 'ran'])} to the ${pick(['door', 'sea', 'wall', 'road'])}. "${pick(['Go', 'Wait', 'Now', 'Run'])}," she said. It was ${pick(['cold', 'late', 'quiet'])}.`;
const B = () => `I am slowly ${pick(['walking', 'thinking', 'counting', 'falling'])} through the ${pick(['endless', 'silent', 'golden', 'ruined'])} halls of my ${pick(['memory', 'father', 'kingdom', 'heart'])}, and it is ${pick(['strangely', 'terribly', 'quietly', 'utterly'])} beautiful, which is ${pick(['surely', 'certainly', 'obviously'])} why I keep returning to the place where everything began and nothing ends.`;
const text = (/** @type {() => string} */ f, n = 60, per = 4) => Array.from({ length: n }, () => Array.from({ length: per }, f).join(' ')).join('\n\n');

test('Delta: a new text by the same author lands in the books’ own range; another author does not', () => {
  const books = [text(A), text(A), text(A)];
  const ref = st.reference(books);
  assert.equal(ref.vocab.length, Math.min(st.TOP, ref.vocab.length));
  assert.ok(ref.chunks >= 3 && ref.self.high > 0);
  const same = st.delta(ref, text(A, 30));
  const other = st.delta(ref, text(B, 30));
  assert.ok(same < other, `${same} < ${other}`);
  assert.ok(same <= ref.self.high * 1.5);
  const r = st.report(books, text(B, 30), ref);
  assert.equal(r.band, 'far from the book');
  assert.match(r.summary, /longer sentences than the book/);
  assert.match(r.summary, /more first-person narration/);
  assert.match(r.summary, /different tense/);
  assert.match(st.report(books, 'Too short.').summary, /Too little text/);
});

test('profile: sentences, paragraphs, dialogue, adverbs, person and tense; histograms sum to 1', () => {
  const p = st.profile('"Run," she said. He was quickly gone.\n\nI walked home. It was late.');
  assert.equal(p.words, 13);
  assert.equal(p.sentence.avg, 3.25);
  assert.equal(p.paragraph.avg, 6.5);
  assert.equal(p.dialogue, 7.69);
  assert.ok(p.adverbs > 70 && p.firstPerson > 0);
  assert.equal(p.pastTense, 1);
  for (const h of [p.sentence.hist, p.paragraph.hist]) assert.ok(Math.abs(h.reduce((a, b) => a + b, 0) - 1) < 0.02);
  assert.deepEqual(st.histogram([1, 6, 100], [5, 10]), [0.33, 0.33, 0.33]);
});

test('verbatim overlap: a 12-word run fails, scattered common phrases do not', () => {
  const book = text(A, 40);
  const copied = `Something new begins here today. ${book.split(/\s+/).slice(50, 64).join(' ')} And then it ends.`;
  const o = st.overlap(copied, [book]);
  assert.equal(o.fail, true);
  assert.ok(o.longestRun >= 12 && o.example.split(' ').length >= 12);
  const own = st.overlap(text(B, 5), [book]);
  assert.deepEqual([own.fail, own.longestRun], [false, 0]);
  const grams = st.sourceGrams([book]);
  assert.equal(st.overlap(copied, grams).fail, true, 'a prebuilt set gives the same answer');
  assert.equal(st.overlap(copied, [book], { run: 30, share: 0.5 }).fail, false);
});
