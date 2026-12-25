// Who is where (ADR 156): filled from the text, corrected by hand, and the correction stays with its scene.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const W = require('../electron/core/whereabouts.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const TEXT = '# Tide\n\nMara met Teo on the Dry Isle. Mara laughed.\n\n* * *\n\nTeo spoke of Mara. The mara is a deer.\n\n---\n\nNobody came.\n';
function fixture(text = TEXT) {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-who-')));
  n.write('Chapters/01 Tide.md', text);
  n.store('inkwright/codex.json', ['Mara:character:Keeper', 'Teo:character', 'Dry Isle:place', 'Salt Guild:faction', 'Old Bell:item'].map((x, i) => { const [name, kind, alias] = x.split(':'); return { id: `c${i}`, name, kind, aliases: alias ? [alias] : [], activation: 'mention', priority: 5, tokenBudget: 300, text: '', progressions: [] }; }));
  return n;
}
const at = (t, id) => Object.fromEntries(Object.entries(t.scenes.find(s => s.id === id).in).map(([k, c]) => [k, c.set ?? c.count]));
const P = 'Chapters/01 Tide.md';

test('the scenes and names of a written chapter come from its text', () => {
  const t = W.table(fixture());
  assert.deepEqual(t.scenes.map(s => [s.chapter, s.n, s.planned]), [[1, 1, false], [1, 2, false], [1, 3, false]]);
  assert.deepEqual([at(t, `${P}|0`), at(t, `${P}|1`), at(t, `${P}|2`)], [{ Mara: 2, Teo: 1, 'Dry Isle': 1 }, { Teo: 1, Mara: 1 }, {}]);
  assert.deepEqual(t.columns.map(c => [c.name, c.scenes]), [['Mara', 2], ['Teo', 2], ['Dry Isle', 1], ['Salt Guild', 0]]);   // an item is no column
  assert.equal(t.scenes[2].start, 'Nobody came.');
});

test('what the author sets wins, stays with its scene, and is forgotten once the text says the same', () => {
  const n = fixture();
  let t = W.set(n, `${P}|1`, 'Mara', false);
  assert.equal(at(t, `${P}|1`).Mara, false); assert.equal(t.columns[0].name, 'Teo');
  W.set(n, `${P}|2`, 'Salt Guild', true);
  n.write(P, TEXT.replace('* * *\n', '* * *\n\nA new scene.\n\n* * *\n'));   // a scene in between: both move on by one
  t = W.table(n);
  assert.equal(at(t, `${P}|2`).Mara, false); assert.equal(at(t, `${P}|3`)['Salt Guild'], true); assert.deepEqual(at(t, `${P}|1`), {});
  n.write(P, n.read(P).replace('Teo spoke', 'Old Teo spoke'));   // the scene begins otherwise, the number of scenes changed since: not guessed
  assert.equal(at(W.table(n), `${P}|2`).Mara, 1);
  W.set(n, `${P}|3`, 'Salt Guild', false);
  W.set(n, `${P}|0`, 'Teo', false); W.set(n, `${P}|0`, 'Teo', true);
  assert.deepEqual(n.load(W.FILE, null).chapters, {});
});

test('a changed beginning keeps the correction while the chapter has as many scenes', () => {
  const n = fixture(); W.set(n, `${P}|1`, 'Mara', false);
  n.write(P, TEXT.replace('Teo spoke', 'Old Teo spoke'));
  assert.equal(at(W.table(n), `${P}|1`).Mara, false);
});

test('a planned scene is changed in the outline; a renamed chapter keeps what was set', () => {
  const n = fixture();
  n.store('inkwright/outline.json', { version: 2, chapters: [{ number: 1, title: 'Tide', written: true, scenes: [{ title: 'x', cast: ['Teo'] }] }, { number: 2, title: 'Ebb', scenes: [{ title: 'Low water', cast: ['Keeper'], place: 'Dry Isle, at dawn' }] }] });
  let t = W.table(n);
  assert.deepEqual([t.scenes.length, at(t, '2|0')], [4, { Mara: true, 'Dry Isle': true }]);   // chapter 1 is written: its text counts
  W.set(n, '2|0', 'Mara', false); W.set(n, '2|0', 'Teo', true); W.set(n, '2|0', 'Dry Isle', false);
  const s = n.load('inkwright/outline.json', null).chapters[1].scenes[0];
  assert.deepEqual([s.cast, s.place, s.title], [['Teo'], undefined, 'Low water']);
  assert.throws(() => W.set(n, '2|0', 'Salt Guild', true), /one place/);
  assert.throws(() => W.set(n, `${P}|9`, 'Teo', true), /changed/);
  W.set(n, `${P}|2`, 'Teo', true);
  const to = n.renameChapter(P, 'Flood');
  assert.notEqual(to, P);
  assert.equal(at(W.table(n), `${to}|2`).Teo, true);
});
