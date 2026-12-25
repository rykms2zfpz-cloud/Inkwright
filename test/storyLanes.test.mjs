// One lane of the timeline per faction or region (ADR 164).
import { test } from 'vitest';
import { createRequire } from 'node:module';
import { columnsOf } from '../src/storyLanes.js';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { lanes } = require('../electron/core/storyLanes.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
const world = require('../electron/world/store.cjs'), factions = require('../electron/world/factions.cjs');

const event = (id, title, more = {}) => ({ id, kind: 'event', title, ...more });
const names = r => Object.fromEntries(r.map(l => [l.name, l.events.sort()]));

test('factions: by name in the event or by a wire; a member alone does not count', () => {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-lanes-')));
  factions.add(n, { name: 'Salt Guild' }); factions.add(n, { name: 'Lamp Order' });
  const map = { nodes: [event('a', 'The Salt Guild closes the harbour'), event('b', 'A fire', { summary: 'The Lamp Order watches the Salt Guild.' }), event('c', 'Mara leaves'), { id: 'g', kind: 'lore', title: 'The Guild', aliases: ['salt guild'] }, { id: 't', kind: 'thread', title: 'Salt Guild debt' }],
    links: [{ id: 'l', from: 'g', to: 'c', kind: 'involves' }, { id: 'm', from: 'a', to: 'b', kind: 'causes' }] };
  assert.deepEqual(names(lanes(n, map, 'faction')), { 'Salt Guild': ['a', 'b', 'c'], 'Lamp Order': ['b'] });
  assert.deepEqual(lanes(n, map, 'place'), []);
});

test('regions: a town counts for the region it lies in, a place outside of every region for itself', () => {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-lanes-')));
  const add = (name, scale, parent) => { const r = world.add(n, { name, scale, parent }); return typeof r === 'string' ? r : r.id; };
  const planet = add('Ostra', 'body', null), coast = add('North Coast', 'region', planet), town = add('Saltquay', 'settlement', coast);
  add('Lamp Tower', 'site', town);
  const map = { nodes: [event('a', 'Ships reach Saltquay'), event('b', 'The Lamp Tower falls'), event('c', 'Ostra shakes'), event('d', 'Nothing here')], links: [] };
  assert.deepEqual(names(lanes(n, map, 'place')), { 'North Coast': ['a', 'b'], Ostra: ['c'] });
});

test('columns: only chapters with an event, or the order of happening', () => {
  const st = { chapters: ['Chapters/01 One.md', 'Chapters/02 Two.md', 'Chapters/03 Three.md'], map: { nodes: [event('x', 'Late', { chapter: 'Chapters/03 Three.md' }), event('y', 'Early', { chapter: 'Chapters/01 One.md' }), event('z', 'Before all'), { id: 'p', kind: 'thread', title: 'T', chapter: 'Chapters/02 Two.md' }] },
    order: { placed: [{ id: 'x', rank: 0 }, { id: 'y', rank: 1 }], unplaced: ['z'] } };
  assert.deepEqual(columnsOf(st, false).map(c => [c.label, c.events.map(n => n.id)]), [['Not tied to a chapter', ['z']], ['1. 01 One', ['y']], ['3. 03 Three', ['x']]]);
  assert.deepEqual(columnsOf(st, true).map(c => [c.label, c.events.map(n => n.id)]), [['1', ['x']], ['2', ['y']], ['No place yet', ['z']]]);
  assert.equal(columnsOf(st, true)[0].told.x, 3);
  assert.deepEqual(columnsOf(st, false, 'late').map(c => c.key), ['3']);
});
