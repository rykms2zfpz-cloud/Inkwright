// The chimera region editor's rules (Builders M13 item 5): a body region belongs to exactly one race.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { assignRegion, setChimera, sourceOf, isChimera } from '../src/castRegions.js';

const mix = [{ race: 'homunculus', share: 0.4, regions: [] }, { race: 'high-elf', share: 0.2, regions: [] }, { race: 'dragonkin', share: 0.4, regions: ['arms'] }];

test('a region moves to the race it is painted with and leaves every other race', () => {
  const a = assignRegion(mix, 1, 'arms');
  assert.deepEqual(a.map(x => x.regions), [[], ['arms'], []]);
  assert.deepEqual(mix[2].regions, ['arms'], 'the input is not changed');
  assert.deepEqual(assignRegion(a, 1, 'arms'), a, 'painting it again changes nothing');
});

test('unassigned regions come from the base body: the race with the largest share, the first one on a tie', () => {
  assert.equal(sourceOf(mix, 'arms'), 2);
  assert.equal(sourceOf(mix, 'legs'), 0);
  assert.equal(sourceOf([{ race: 'a', share: 0.3 }, { race: 'b', share: 0.7 }], 'legs'), 1);
});

test('turning chimera off removes every region (a hybrid again); off with one race is a plain race', () => {
  assert.equal(isChimera(mix), true);
  const h = setChimera(mix, false);
  assert.equal(isChimera(h), false);
  assert.ok(h.every(x => x.regions.length === 0));
  assert.equal(isChimera([{ race: 'human', share: 1, regions: [] }]), false);
});

test('turning chimera on gives the base body only the torso: every other part stays "from the base body"', () => {
  const on = setChimera([{ race: 'a', share: 0.3, regions: [] }, { race: 'b', share: 0.7, regions: [] }], true);
  assert.deepEqual(on.map(x => x.regions), [[], ['torso']]);
  assert.equal(isChimera(on), true);
});
