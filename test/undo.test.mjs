// Undo outside the editor (ADR 151): it puts files back as they were, and never over something written later.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { add } from '../src/toasts.js';
import { undoKey } from '../src/undo.js';
import Toasts from '../src/components/Toasts.jsx';
const require = createRequire(import.meta.url);
const { Undo, STEPS } = require('../electron/core/undo.cjs');
const { Novel } = require('../electron/core/novel.cjs');

const novel = () => { const n = new Novel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-undo-'))); n.ensure(); return n; };
const card = (id, more = {}) => ({ id, kind: 'event', title: id.toUpperCase(), x: 0, y: 0, ...more });
/** A change like the call would make it. */
const change = (u, n, name, args, make) => { const kept = u.start(n, name, args); make(); return kept?.() ?? null; };
const saveMap = (u, n, nodes, links = []) => change(u, n, 'roadmap.save', [], () => n.store('roadmap.json', { version: 1, nodes, links }));
const nodes = n => n.load('roadmap.json', { nodes: [] }).nodes.map(x => x.id);

test('a deleted card comes back with its wires, and can be deleted again', () => {
  const n = novel(), u = new Undo();
  saveMap(u, n, [card('a'), card('b')], [{ id: 'l', from: 'a', to: 'b' }]);
  const before = fs.readFileSync(n.abs('.margin/roadmap.json'));
  const step = saveMap(u, n, [card('b')]);
  assert.deepEqual([step.says, step.show], ['Deleted “A” and its 1 wire.', true]);
  assert.equal(u.go(n, { page: 'roadmap' }).says, step.says);
  assert.ok(fs.readFileSync(n.abs('.margin/roadmap.json')).equals(before), 'to the byte');
  assert.equal(u.go(n, { page: 'roadmap', again: true }).again, true);
  assert.deepEqual(nodes(n), ['b']);
});

test('steps go back one after the other; a new change ends the way forward', () => {
  const n = novel(), u = new Undo();
  saveMap(u, n, [card('a')]); saveMap(u, n, [card('a'), card('b')]); saveMap(u, n, [card('a'), card('b'), card('c')]);
  u.go(n, { page: 'roadmap' }); assert.deepEqual(nodes(n), ['a', 'b']);
  u.go(n, { page: 'roadmap' }); assert.deepEqual(nodes(n), ['a']);
  saveMap(u, n, [card('z')]);
  assert.equal(u.go(n, { page: 'roadmap', again: true }), null);
  assert.equal(u.go(n, { page: 'outline' }), null, 'a change of another page is not taken back unseen');
  u.go(n, { page: 'roadmap' }); u.go(n, { page: 'roadmap' });
  assert.equal(n.exists('.margin/roadmap.json'), false, 'before the first change there was no file');
  assert.equal(u.go(n, { page: 'roadmap' }), null);
});

test('typing is one step; moving a card is a step of its own', () => {
  const n = novel(); let now = 0; const u = new Undo({ now: () => now });
  saveMap(u, n, [card('a')]);
  for (const t of ['N', 'Ne', 'New']) { now += 700; saveMap(u, n, [card('a', { title: t })]); }
  now += 700; saveMap(u, n, [card('a', { title: 'New', x: 90 })]);
  now += 700; saveMap(u, n, [card('a', { title: 'New', x: 200 })]);
  assert.deepEqual(u.done.map(s => s.says), ['Added “A”.', 'Changed “N”.', 'Moved “New”.', 'Moved “New”.']);
  u.go(n, { page: 'roadmap' }); u.go(n, { page: 'roadmap' }); u.go(n, { page: 'roadmap' });
  assert.equal(n.load('roadmap.json', null).nodes[0].title, 'A');
  now += 700; saveMap(u, n, [card('a', { title: 'X' })]);
  assert.equal(u.done.length, 2);
  now += 60000; saveMap(u, n, [card('a', { title: 'XY' })]);
  assert.equal(u.done.length, 3, 'much later: another step');
});

test('something written later is never taken away', () => {
  const n = novel(), u = new Undo();
  saveMap(u, n, [card('a')]);
  const step = saveMap(u, n, []);
  n.store('roadmap.json', { version: 1, nodes: [card('night')], links: [] });   // the night run wrote here
  for (const o of [{ page: 'roadmap' }, { id: step.id }]) assert.throws(() => u.go(n, o), /changed there later/);
  assert.deepEqual(nodes(n), ['night']);
});

test('all files go back, or none', () => {
  const n = novel(), files = ['.margin/a.json', '.margin/b.json'];
  const u = new Undo({ steps: { x: { pages: ['roadmap'], files, about: () => ({ says: 'X' }) } } });
  n.store('a.json', 1); n.store('b.json', 1);
  change(u, n, 'x', [], () => { n.store('a.json', 2); n.store('b.json', 2); });
  const abs = n.abs.bind(n); let asked = 0;
  n.abs = rel => { if (rel === files[1] && ++asked === 2) throw new Error('locked'); return abs(rel); };
  assert.throws(() => u.go(n, { page: 'roadmap' }), /locked/);
  n.abs = abs;
  assert.deepEqual([n.load('a.json', 0), n.load('b.json', 0)], [2, 2]);
  assert.equal(u.go(n, { page: 'roadmap' }).says, 'X');
  assert.deepEqual([n.load('a.json', 0), n.load('b.json', 0)], [1, 1]);
});

test('another novel has its own steps; nothing changed is no step; the list has an end', () => {
  const a = novel(), b = novel(), u = new Undo();
  saveMap(u, a, [card('a')]);
  assert.equal(u.go(b, { page: 'roadmap' }), null);
  assert.equal(saveMap(u, b, [card('b')]).says, 'Added “B”.');
  assert.equal(saveMap(u, b, [card('b')]), null);
  assert.equal(u.start(b, 'novel.read', []), null); assert.equal(u.start(null, 'roadmap.save', []), null);
  for (let i = 0; i < 80; i++) saveMap(u, b, [card(`n${i}`)]);
  assert.equal(u.done.length, 60);
});

test('every call that can be undone exists, and its words read well', () => {
  const calls = new Set(fs.readFileSync(new URL('./fixtures/calls.txt', import.meta.url), 'utf8').split(/\r?\n/));
  for (const [name, k] of Object.entries(STEPS)) {
    assert.ok(calls.has(name), name); assert.ok(k.pages.length, name);
    assert.match(k.about(() => ({ was: null, now: null }), [1, [], true]).says, /^[A-Z].*\.$/, name);
  }
});

test('a deleted sheet, place, faction or skill is named, and its files come back', () => {
  const n = novel(), u = new Undo(), at = (/** @type {string} */ f) => fs.existsSync(n.abs(`.margin/inkwright/${f}`));
  n.store('inkwright/cast/kael.json', { id: 'kael', name: 'Kael' }); n.store('inkwright/codex.json', [{ name: 'Kael', sheetId: 'kael' }]);
  const rm = f => fs.rmSync(n.abs(`.margin/inkwright/${f}`));
  const a = change(u, n, 'cast.delete', ['kael'], () => { rm('cast/kael.json'); n.store('inkwright/codex.json', [{ name: 'Kael' }]); });
  assert.deepEqual([a.says, a.show], ['Deleted the sheet of “Kael”. The codex entry stays.', true]);
  u.go(n, { page: 'cast' });
  assert.ok(at('cast/kael.json')); assert.equal(n.load('inkwright/codex.json', [])[0].sheetId, 'kael');
  n.store('inkwright/world/isle.json', { id: 'isle', name: 'The Isle', seed: 1, edits: [], links: [], laws: [] }); n.store('inkwright/world/maps/isle.json', { big: 1 });
  assert.equal(change(u, n, 'world.save', [{ id: 'isle' }], () => n.store('inkwright/world/isle.json', { id: 'isle', name: 'The Isle', seed: 2, edits: [], links: [], laws: [] })).says, 'Made “The Isle” anew.');
  assert.equal(change(u, n, 'world.remove', ['isle'], () => { rm('world/isle.json'); rm('world/maps/isle.json'); }).says, 'Removed “The Isle”.');
  u.go(n, { page: 'world' }); assert.ok(at('world/maps/isle.json')); u.go(n, { page: 'world' });
  assert.equal(n.load('inkwright/world/isle.json', null).seed, 1);
  const f = (/** @type {any[]} */ ...factions) => n.store('inkwright/factions.json', { schemaVersion: 1, factions });
  f({ id: 'g', name: 'Guild', members: [{ who: 'kael' }], relations: [] });
  assert.equal(change(u, n, 'factions.save', [{ id: 'g' }], () => f({ id: 'g', name: 'Guild', members: [], relations: [] })).says, 'Took a member out of “Guild”.');
  assert.equal(change(u, n, 'factions.remove', ['g'], () => f()).says, 'Removed “Guild”.');
  const p = (/** @type {any} */ x) => n.store('inkwright/powers/system.json', x);
  p({ tiers: [{ name: 'One' }, { name: 'Two' }] });
  assert.equal(change(u, n, 'powers.save', [], () => p({ tiers: [{ name: 'One' }] })).show, true);
  assert.equal(change(u, n, 'powers.save', [], () => p({ tiers: [{ name: 'Oned' }] })).show, false);
});

test('Ctrl+Z is for the page, not while typing, and only where the page has an undo', () => {
  const key = (o, target = { tagName: 'BUTTON' }) => undoKey({ key: 'z', ctrlKey: true, shiftKey: false, altKey: false, metaKey: false, target, ...o }, o.page || 'roadmap');
  assert.equal(key({}), 'undo'); assert.equal(key({ key: 'Z', shiftKey: true }), 'again'); assert.equal(key({ key: 'y' }), 'again');
  assert.equal(key({ ctrlKey: false }), null); assert.equal(key({ page: 'write' }), null); assert.equal(key({ page: 'plan' }), null);
  assert.equal(key({}, { tagName: 'TEXTAREA' }), null); assert.equal(key({}, { tagName: 'INPUT', type: 'text' }), null);
  assert.equal(key({}, { tagName: 'INPUT', type: 'checkbox' }), 'undo'); assert.equal(key({}, { tagName: 'DIV', isContentEditable: true }), null);
});

test('only the newest change is offered in a message, with a button', () => {
  let l = add([], { id: 1, msg: 'Deleted “A”.', step: { id: 1, again: false } });
  l = add(l, { id: 2, msg: 'Saved' }); l = add(l, { id: 3, msg: 'Deleted “A”.', step: { id: 2, again: false } });
  assert.deepEqual(l.map(t => [t.msg, t.count]), [['Saved', 1], ['Deleted “A”.', 1]]);
  assert.match(renderToStaticMarkup(createElement(Toasts, { list: l, onClose() {} })), /Deleted “A”\.<\/span><button type="button" class="act">Undo<\/button>/);
});

test('a task and a change by hand meanwhile: Undo takes back the task only, then the change', () => {
  const n = novel(), u = new Undo(), save = (a, b) => n.store('inkwright/outline.json', { version: 2, arcs: [], chapters: [{ number: 1, summary: a }, { number: 2, summary: b }] }), now = () => n.load('inkwright/outline.json').chapters.map(c => c.summary);
  save('one', 'two');
  const task = u.start(n, 'outline.generate', []);
  change(u, n, 'outline.edit', [2], () => save('one', 'MINE'));
  save('ai', 'MINE');
  assert.match(task().says, /The AI worked on the outline\. What you changed meanwhile stays/);
  u.go(n, { page: 'outline' }); assert.deepEqual(now(), ['one', 'MINE']);
  u.go(n, { page: 'outline' }); assert.deepEqual(now(), ['one', 'two']);
});

test('one step is one field: another field of the same card is a step of its own', () => {
  let t = 0; const n = novel(), u = new Undo({ now: () => (t += 1000) });
  saveMap(u, n, [card('a')]);
  for (const summary of ['T', 'Th', 'The']) saveMap(u, n, [card('a', { summary })]);
  saveMap(u, n, [card('a', { summary: 'The', status: 'done' })]);
  assert.equal(u.done.length, 3);
  u.go(n, { page: 'roadmap' }); assert.equal(n.load('roadmap.json').nodes[0].summary, 'The');
  u.go(n, { page: 'roadmap' }); assert.equal(n.load('roadmap.json').nodes[0].summary, undefined);
});

test('the path of the main character, "Writers follow this outline" and an idea on the roadmap can be undone', () => {
  const n = novel(), u = new Undo(), stops = l => change(u, n, 'path.save', [{ stops: l }], () => n.store('inkwright/path.json', { stops: l }));
  stops([{ id: 'a' }, { id: 'b' }]);
  const step = stops([{ id: 'b' }]);
  assert.deepEqual([step.says, step.show], ['Removed a stop from the path.', true]);
  u.go(n, { page: 'world' }); assert.equal(n.load('inkwright/path.json').stops.length, 2);
  assert.ok(STEPS['outline.follow'].pages.includes('outline')); assert.ok(STEPS['world.ideaToRoadmap'].pages.includes('roadmap'));
});
