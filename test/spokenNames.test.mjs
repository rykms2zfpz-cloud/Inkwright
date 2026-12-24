// T1 (ADR 148): invented names are read the way the author wants. Only what the voice gets changes, never the text.
import { test } from 'vitest';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { spokenAs } from '../src/readAloud.js';

const { clean } = createRequire(import.meta.url)('../electron/core/spokenNames.cjs');
const say = (/** @type {[string, string][]} */ ...list) => spokenAs(list.map(([word, as]) => ({ word, as })));

test('a name is said as written down, also with ’s, in capitals and with either apostrophe', () => {
  const s = say(["Xae'lith", 'Zay-lith']);
  assert.equal(s("Xae'lith ran. Xae’lith’s blade. XAE'LITH!"), 'Zay-lith ran. Zay-lith’s blade. Zay-lith!');
  assert.equal(s('Xae lith, Xae’liths, unXae’lith'), 'Xae lith, Xae’liths, unXae’lith');   // whole words only
});

test('a name does not touch the ordinary word; a word in small letters is found however it is written', () => {
  assert.equal(say(['Rune', 'Roon'])('Rune cut a rune.'), 'Roon cut a rune.');
  assert.equal(say(['qi', 'chee'])('Qi is qi, QI.'), 'chee is chee, chee.');
});

test('the longer name wins, and what is put in is not replaced again', () => {
  assert.equal(say(['Kael', 'Kyle'], ['Kael Vorn', 'Kale Vorn'], ['Kale', 'x'])('Kael Vorn met Kael.'), 'Kale Vorn met Kyle.');
});

test('signs of a pattern are ordinary letters, and an empty list changes nothing', () => {
  assert.equal(say(['A.I. (old)', 'the old one'], ['$1', 'a dollar'])('The A.I. (old) cost $1.'), 'The the old one cost a dollar.');
  assert.equal(say()('Kael.'), 'Kael.');
});

test('what is saved: trimmed, one entry per word, nothing empty, and a clear word when it is not a list', () => {
  assert.deepEqual(clean([{ word: ' Kael ', as: ' Kyle ' }, { word: 'Kael', as: 'Kale' }, { word: '', as: 'x' }, { word: 'Mira', as: ' ' }, { word: 'Ao', as: 'Ah\noh', extra: 1 }]),
    [{ word: 'Ao', as: 'Ah oh' }, { word: 'Kael', as: 'Kale' }]);
  assert.throws(() => clean('Kael'), /list/);
  assert.throws(() => clean([{ word: 'x'.repeat(81), as: 'y' }]), /80/);
});
