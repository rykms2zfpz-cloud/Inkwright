// The card about a name (ADR 089): which name is under the mouse, and what may be shown.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
import { nameAt } from '../src/nameAt.js';
const { cards } = createRequire(import.meta.url)('../electron/core/codex.cjs');
const list = [{ names: ['Mara', 'the Keeper'] }, { names: ['Mara Vell'] }, { names: ['Will'] }, { names: ['Örn'] }];

test('the name under the mouse: longest wins, whole words only, case counts', () => {
  const t = 'Mara met Mara Vell. Will she? She will. Maraud. Örn’s boat, and the Keeper.', at = s => nameAt(t, t.indexOf(s) + 1, list);
  assert.equal(at('Mara met').card, list[0]);
  assert.equal(at('Mara Vell').card, list[1]);
  assert.equal(nameAt(t, t.indexOf('Vell') + 2, list).card, list[1]);
  assert.equal(at('Will').card, list[2]);
  assert.equal(at('will.'), null);
  assert.equal(at('Maraud'), null);
  assert.equal(at('Örn').card, list[3]);
  assert.equal(at('Keeper').card, list[0]);
  assert.equal(at('boat'), null);
  assert.equal(nameAt('', 0, list), null);
});

test('a card shows what is known by this chapter, the reference portrait, and nothing the author switched off', () => {
  const e = { id: 'm', name: 'Mara', aliases: ['the Keeper'], kind: 'character', text: 'Keeps the light.', progressions: [{ fromChapter: 5, text: 'Has lost the light.' }] };
  const all = [e, { id: 'x', name: 'Off', enabled: false, text: 'hidden' }], faces = [{ character: 'mara', file: 'Art/Characters/Mara/a.png' }];
  assert.deepEqual(cards(all, 4, faces), [{ id: 'm', name: 'Mara', kind: 'character', names: ['Mara', 'the Keeper'], text: 'Keeps the light.', picture: 'Art/Characters/Mara/a.png' }]);
  assert.match(cards(all, 5)[0].text, /Has lost the light/);
});
