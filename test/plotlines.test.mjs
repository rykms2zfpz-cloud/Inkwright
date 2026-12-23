// Plot lines as rows (ADR 116): where a setup shows, where it goes quiet, and planning ahead through the outline.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const P = require('../electron/core/plotlines.cjs');

const chapters = Array.from({ length: 20 }, (_, i) => `Chapters/Chapter ${i + 1} - T${i + 1}.md`);
const ev = (id, n, title = id) => ({ id, kind: 'event', title, chapter: chapters[n - 1] });
const base = {
  nodes: [{ id: 't1', kind: 'thread', title: 'The missing key', status: 'open' }, { id: 't2', kind: 'thread', title: 'The oath', status: 'open' }, { id: 't3', kind: 'thread', title: 'Loose idea', status: 'open' },
    { id: 't4', kind: 'thread', title: 'Only proposed', proposed: true }, { id: 'art', kind: 'character', title: 'Art' }, ev('a', 2, 'A key is gone'), ev('b', 5, 'A second lock'), ev('c', 3, 'Swears'), ev('d', 16, 'Keeps the oath')],
  links: [{ id: 'l1', from: 'a', to: 't1', kind: 'plants' }, { id: 'l2', from: 'b', to: 't1', kind: 'plants' }, { id: 'l3', from: 'c', to: 't2', kind: 'plants' }, { id: 'l4', from: 't2', to: 'd', kind: 'paysOff' },
    { id: 'l5', from: 'd', to: 't1', kind: 'plants', proposed: true }],
};
const row = (g, id) => [...g.threads, ...g.people].find(r => r.id === id);

test('a setup is planted, touched and paid off where the roadmap says, and its silence is found', () => {
  const g = P.grid(base, chapters, null);
  assert.deepEqual(row(g, 't1').cells.map(c => [c.number, c.kind]), [[2, 'plant'], [5, 'touch']], 'a proposed link does not count');
  assert.deepEqual(row(g, 't1').gap, { from: 6, to: 20, length: 15 });
  assert.equal(row(g, 't1').note, 'Quiet for 15 chapters');
  assert.deepEqual(row(g, 't2').cells.map(c => c.kind), ['plant', 'pay']);
  assert.equal(row(g, 't2').note, '12 chapters without it (4–15)');
  assert.deepEqual([row(g, 't2').status, row(g, 't2').to], ['paid', 16], 'the line ends at the payoff');
  assert.equal(row(g, 't3').note, 'Not tied to a chapter yet');
  assert.deepEqual(g.threads.map(t => t.id), ['t1', 't2', 't3'], 'open first, without a chapter last, no proposals');
  assert.equal(g.columns.length, 20);
});

test('the outline shows what is planned, also when its text names the setup; whole words only', () => {
  const outline = { total: 30, follow: true, arcs: [{ name: 'One', from: 1, to: 25 }, { name: 'Two', from: 26, to: 60 }], chapters: [
    { number: 5, title: 'Written', summary: 'The missing key', happens: [] }, { number: 22, title: 'Back', summary: 'They find THE MISSING KEY.', happens: [] },
    { number: 24, title: 'x', summary: 'It started.', happens: [P.line('The oath')] }, { number: 26, title: 'y', summary: 'Art laughs.', happens: [] }] };
  const g = P.grid(base, chapters, outline, { art: { 0: 3, 18: 1 } });
  assert.equal(g.columns.length, 30);
  assert.deepEqual(row(g, 't1').cells.at(-1), { number: 22, kind: 'plan', note: 'Back', ours: false });
  assert.deepEqual(row(g, 't1').gap, { from: 6, to: 21, length: 16 });
  assert.equal(row(g, 't2').cells.at(-1).ours, true);
  assert.deepEqual(row(g, 'art').cells.map(c => c.number), [1, 19, 26], '"started" is not Art');
  assert.equal(row(g, 'art').note, 'Away for 17 chapters (2–18)');
  assert.deepEqual(g.arcs, [{ name: 'One', from: 1, to: 25 }, { name: 'Two', from: 26, to: 30 }]);
});

test('empty input, and a long serial stays quick', () => {
  assert.deepEqual(P.grid({ nodes: [], links: [] }, [], null), { columns: [], written: 0, threads: [], people: [], arcs: [], outline: false, follow: false });
  const many = Array.from({ length: 1000 }, (_, i) => `Chapters/${i}.md`);
  const nodes = [], links = [];
  for (let t = 0; t < 100; t++) { nodes.push({ id: `t${t}`, kind: 'thread', title: `Thread number ${t}` }); for (let i = 0; i < 10; i++) { const id = `e${t}-${i}`; nodes.push({ id, kind: 'event', title: id, chapter: many[(t * 7 + i * 90) % 1000] }); links.push({ id: `l${id}`, from: id, to: `t${t}`, kind: 'plants' }); } }
  const outline = { total: 1200, chapters: Array.from({ length: 200 }, (_, i) => ({ number: 1001 + i, title: 'x', summary: 'word '.repeat(60), happens: [] })) };
  const t0 = performance.now(), g = P.grid({ nodes, links }, many, outline);
  assert.ok(performance.now() - t0 < 1000);
  assert.deepEqual([g.columns.length, g.threads.length], [1200, 100]);
});

test('planning ahead adds one line to the outline, takes back only its own, and says why it cannot', () => {
  const n = require('../electron/core/novel.cjs').createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-plot-')));
  const O = require('../electron/core/outline.cjs');
  n.store('roadmap.json', { nodes: [{ id: 't1', kind: 'thread', title: 'The key' }], links: [] });
  assert.throws(() => P.plan(n, 't1', 3, true), /Make a story outline first/);
  O.setStory(n, 'A story.');
  n.store('inkwright/outline.json', { ...O.load(n), total: 5 });
  O.edit(n, 2, { happens: ['The key turns up'] });
  const g = P.plan(n, 't1', 3, true);
  assert.deepEqual(g.threads[0].cells.map(c => [c.number, c.ours]), [[2, false], [3, true]]);
  assert.deepEqual(O.load(n).chapters.find(c => c.number === 3).happens, ['Come back to “The key”']);
  P.plan(n, 't1', 3, true);
  assert.equal(O.load(n).chapters.find(c => c.number === 3).happens.length, 1, 'twice is once');
  P.plan(n, 't1', 3, false);
  P.plan(n, 't1', 2, false);
  assert.deepEqual(O.load(n).chapters.find(c => c.number === 2).happens, ['The key turns up'], 'the author’s own words stay');
  assert.throws(() => P.plan(n, 't1', 9, true), /ends before chapter 9/);
  assert.throws(() => P.plan(n, 'gone', 3, true), /no longer/);
  O.edit(n, 4, { happens: Array.from({ length: 8 }, (_, i) => `Thing ${i}`) });
  assert.throws(() => P.plan(n, 't1', 4, true), /eight things/);
});
