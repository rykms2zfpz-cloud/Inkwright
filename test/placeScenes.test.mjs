// ADR 159: the scenes of a place count for everything around it; pins hide by group.
import { test, expect } from 'vitest';
import { pinOf, readPins, scenesAt, shows, within } from '../src/placeScenes.js';

const nodes = [{ id: 'w', name: 'Saltmere' }, { id: 'r', name: 'The Coast', parent: 'w' }, { id: 't', name: 'Aldgate', parent: 'r' }, { id: 'x', name: 'Far Moon', parent: 'w' }];
const table = { scenes: [{ id: 'a', in: { aldgate: { count: 2 }, Mara: { count: 1 } } }, { id: 'b', in: { Aldgate: { count: 1, set: false } } }, { id: 'c', in: { 'The Coast': { count: 0, set: true } } }] };

test('a scene in a town is also one of its region and planet; one that only talks about it is not', () => {
  expect([...within(nodes, 'r')]).toEqual(['r', 't']);
  expect(scenesAt(table, nodes, 't').map(s => [s.scene.id, s.at])).toEqual([['a', ['aldgate']]]);
  expect(scenesAt(table, nodes, 'w').map(s => s.scene.id)).toEqual(['a', 'c']);
  expect([scenesAt(table, nodes, 'x'), scenesAt(null, nodes, 't')]).toEqual([[], []]);
});

test('places that contain each other by mistake do not hang the page', () => {
  expect([...within([{ id: 'a', parent: 'b' }, { id: 'b', parent: 'a' }], 'a')]).toEqual(['a', 'b']);
});

test('pins hide by group, or all but where a scene plays', () => {
  const mine = { id: 't', tier: 'city' }, idea = { key: 1, tier: 'city' }, all = { off: [], played: false };
  expect([pinOf(mine), pinOf(idea)]).toEqual(['yours', 'city']);
  expect([shows(idea, all, new Set()), shows(idea, { off: ['city'], played: false }, new Set()), shows(mine, { off: ['city'], played: false }, new Set())]).toEqual([true, false, true]);
  expect([shows(mine, { off: [], played: true }, new Set(['t'])), shows(mine, { off: [], played: true }, new Set()), shows(idea, { off: [], played: true }, new Set(['t']))]).toEqual([true, false, false]);
  for (const bad of [null, '', '{', '[]', 'null', '{"off":7}']) expect(readPins(bad)).toEqual(all);
  expect(readPins('{"off":["city","moon"],"played":true}')).toEqual({ off: ['city'], played: true });
});
