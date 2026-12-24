// S9 (ADR 139): a chapter cut into sentences for the voice, each with its place in the text; and which voices may read.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { localVoices, nextAt, pickVoice, pieces } from '../src/readAloud.js';

const says = t => pieces(t).map(p => p.say);

test('sentences, each with its place in the text', () => {
  const t = '# Low Tide\n\nThe tide came in. “Go!” she said. He went?\n\nNight.';
  assert.deepEqual(says(t), ['Low Tide', 'The tide came in.', '“Go!” she said.', 'He went?', 'Night.']);
  for (const p of pieces(t)) assert.equal(t.slice(p.index, p.index + p.length).trim(), p.say);
});

test('a short form does not end a sentence, and a line break inside a paragraph is only a space', () => {
  assert.deepEqual(says('Mr. Vale met Dr. Moss. They spoke.'), ['Mr. Vale met Dr. Moss.', 'They spoke.']);
  assert.deepEqual(says('One\ntwo three.'), ['One two three.']);
});

test('a system window is read line by line without its frame; what has no words is left out', () => {
  assert.deepEqual(says('┌──────┐\n│ Level: 5 │\n│ Gold: 40 │\n└──────┘\n\n* * *\n\n—\n\nDone.'), ['Level: 5', 'Gold: 40', 'Done.']);
  assert.deepEqual([pieces(''), pieces('…')], [[], []]);
});

test('where to go on: the sentence that holds a place, or the next one', () => {
  const list = pieces('One two. Three four.\n\nFive.');
  assert.deepEqual([0, 3, 8, 12, 21, 99].map(o => nextAt(list, o)), [0, 0, 1, 1, 2, -1]);
});

test('only voices of this PC may read, English ones first, and the chosen one if it is still there', () => {
  const v = (name, lang, localService) => ({ name, lang, localService });
  const all = [v('Hedda', 'de-DE', true), v('Cloud', 'en-US', false), v('Zira', 'en-US', true), v('Odd', 'en-GB', undefined)];
  const ok = localVoices(all);
  assert.deepEqual(ok.map(x => x.name), ['Zira', 'Hedda']);
  assert.deepEqual([pickVoice(ok, 'Hedda')?.name, pickVoice(ok, 'Cloud')?.name, pickVoice(ok, '')?.name, pickVoice([], 'Zira')], ['Hedda', 'Zira', 'Zira', null]);
});

test('a long chapter is cut quickly', () => {
  const t = Array.from({ length: 800 }, (_, i) => `Mara counted ${i} boats. The lamp swung over the harbour.`).join('\n\n');
  const best = Math.min(...[1, 2, 3].map(() => { const s = performance.now(); assert.equal(pieces(t).length, 1600); return performance.now() - s; }));
  assert.ok(best < 150, `${best} ms`);
});
