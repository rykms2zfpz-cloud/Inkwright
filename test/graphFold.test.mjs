// S12 (ADR 142): chapters folded into their arcs, and only what is on screen is drawn.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { area, fold, inside } from '../src/graphFold.js';
const memory = createRequire(import.meta.url)('../electron/core/memory.cjs');

const ch = n => ({ id: `chapter:${n}`, kind: 'chapter', title: `C${n}`, aliases: [], words: 100 });
const nodes = [ch(1), ch(2), ch(3), ch(4), ch(5), { id: 'character:mara', kind: 'character', title: 'Mara', aliases: [] }, { id: 'event:e', kind: 'event', title: 'E', aliases: [] }];
const links = [
  { from: 'chapter:1', to: 'character:mara', kind: 'mentions', weight: 3 }, { from: 'chapter:2', to: 'character:mara', kind: 'mentions', weight: 4 },
  { from: 'chapter:5', to: 'character:mara', kind: 'mentions', weight: 1 }, { from: 'event:e', to: 'chapter:2', kind: 'in' }, { from: 'chapter:1', to: 'chapter:2', kind: 'before' }];
const arcs = [{ arc: 1, name: 'Dawn', from: 1, to: 2 }, { arc: 2, name: 'Noon', from: 3, to: 4 }, { arc: 3, name: 'Dusk', from: 5, to: 9 }];

test('an arc stands for its chapters, and their lines become one', () => {
  const g = fold(nodes, links, arcs, new Set());
  assert.deepEqual(g.nodes.map(n => n.id), ['arc:1', 'arc:2', 'chapter:5', 'character:mara', 'event:e'], 'an arc with one chapter is that chapter');
  const dawn = g.nodes[0];
  assert.deepEqual([dawn.kind, dawn.title, dawn.words, dawn.chapters], ['arc', 'Dawn', 200, ['chapter:1', 'chapter:2']]);
  assert.deepEqual(g.links, [{ from: 'arc:1', to: 'character:mara', kind: 'mentions', weight: 7 }, { from: 'chapter:5', to: 'character:mara', kind: 'mentions', weight: 1 }, { from: 'event:e', to: 'arc:1', kind: 'in' }]);
  assert.deepEqual([g.at('chapter:2'), g.at('chapter:5'), g.at('character:mara'), g.at(null)], ['arc:1', 'chapter:5', 'character:mara', null]);
  assert.equal(links[0].weight, 3, 'the story itself is not changed');
});

test('an open arc shows its chapters, which know where they belong', () => {
  const g = fold(nodes, links, arcs, new Set(['arc:1']));
  assert.deepEqual(g.nodes.map(n => n.id).slice(0, 3), ['chapter:1', 'chapter:2', 'arc:2']);
  assert.equal(g.nodes[0].arc, 'arc:1');
  assert.equal(g.links.length, 5);
});

test('chapters outside every arc stay, and without arcs nothing changes', () => {
  assert.deepEqual(fold(nodes, links, [arcs[1]], new Set()).nodes.map(n => n.id).slice(0, 4), ['chapter:1', 'chapter:2', 'arc:2', 'chapter:5']);
  assert.deepEqual(fold(nodes, links, [], new Set()).nodes.map(n => n.id), nodes.map(n => n.id));
});

test('two relations between the same people stay two lines', () => {
  const two = [{ from: 'a', to: 'b', kind: 'relation', type: 'friend' }, { from: 'a', to: 'b', kind: 'relation', type: 'enemy' }];
  assert.equal(fold(nodes, two, arcs, new Set()).links.length, 2);
});

test('what is on screen: points with a margin, and lines that cross it', () => {
  const box = area({ x: 0, y: 0, k: 1 }, { w: 800, h: 600 });
  assert.ok(box[0] <= -400 && box[2] >= 400 && box[1] <= -300 && box[3] >= 300);
  assert.deepEqual([{ x: 0, y: 0 }, { x: 399, y: 0 }, { x: 5000, y: 0 }, undefined].map(p => inside(box, p)), [true, true, false, false]);
  assert.deepEqual([inside(box, { x: -5000, y: 0 }, { x: 5000, y: 0 }), inside(box, { x: 5000, y: 0 }, { x: 6000, y: 0 })], [true, false]);
  assert.deepEqual(area({ x: 20, y: 9, k: 1 }, { w: 800, h: 600 }), area({ x: 60, y: 40, k: 1 }, { w: 800, h: 600 }), 'a small move draws nothing anew');
  const near = area({ x: 0, y: 0, k: 4 }, { w: 800, h: 600 });
  assert.ok(near[2] < box[2]);
});

test('the arcs are those of the story memory: planned spans, else ten chapters each', () => {
  const novel = setup => ({ load: (f, d) => (f === 'setup.json' ? setup : d) });
  assert.deepEqual(memory.spans(novel(null), 12).map(s => [s.name, s.from, s.to]), [['Chapters 1–10', 1, 10], ['Chapters 11–20', 11, 20]]);
  assert.deepEqual(memory.spans(novel({ lists: { arcs: [{ name: 'Dawn', fields: { span: 'Chapters 1–25' } }, { name: 'Later', fields: {} }] } }), 40), [{ arc: 1, name: 'Dawn', from: 1, to: 25 }]);
});
