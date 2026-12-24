// T2 (ADR 149): what the AI changed, sentence by sentence, and the text with only some of the changes in it.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { changesOf, withChanges } from '../src/diff.js';

const only = (/** @type {any[]} */ s) => s.filter(x => x.change).map(x => [x.before, x.after]);
const none = (/** @type {any[]} */ s) => new Set(s.map((_, i) => i));

test('each changed sentence is a change of its own, and what stays is not', () => {
  const s = changesOf('The tide came in. Mara waited. It was cold.\n\nNight fell.', 'The tide rolled in. Mara waited. It was icy.\n\nNight fell.');
  assert.deepEqual(only(s).map(c => c.map(t => t.trim())), [['The tide came in.', 'The tide rolled in.'], ['It was cold.', 'It was icy.']]);
});

test('all taken gives the new text, all left the old one, to the letter', () => {
  const pairs = [['A b. C d.\r\n\r\nE.', 'A b.\n\nC x. E!'], ['', 'New.'], ['Old.', ''], ['“Go!” she said.  He went…\n\n* * *\n\nEnd', '“Go,” she said. He ran.\n\n* * *\n\nThe end\n'], ['Same.', 'Same.']];
  for (const [a, b] of pairs) { const s = changesOf(a, b); assert.equal(withChanges(s, new Set()), b); assert.equal(withChanges(s, none(s)), a); }
});

test('one change left out, the others taken', () => {
  const s = changesOf('One. Two. Three.', 'Uno. Two. Tres.'), first = s.findIndex(x => x.change);
  assert.equal(withChanges(s, new Set([first])), 'One. Two. Tres.');
});

test('added and removed paragraphs can be left out too', () => {
  const s = changesOf('A.\n\nB.\n\nC.', 'A.\n\nC.\n\nD.'), at = s.flatMap((x, i) => (x.change ? [i] : []));
  assert.equal(at.length, 2);
  assert.equal(withChanges(s, new Set([at[0]])).replace(/\n+/g, ' '), 'A. B. C. D.');
  assert.equal(withChanges(s, new Set([at[1]])).trim(), 'A.\n\nC.');
});

test('one word in a whole Story Bible is one change, found quickly', () => {
  const a = Array.from({ length: 9000 }, (_, i) => `Fact ${i} about Tobin.`).join('\n\n'), b = a.replace('Fact 4000 about Tobin', 'Fact 4000 about Tomas').replace('Fact 8000 about', 'Fact 8000 on');
  const best = Math.min(...[1, 2].map(() => { const t = performance.now(); assert.equal(only(changesOf(a, b)).length, 2); return performance.now() - t; }));
  assert.ok(best < 400, `${best} ms`);
});
