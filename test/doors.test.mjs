// Every name is a door (ADR 152).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { cut, doorOf, named } from '../src/doors.js';
import { ChapterDoor, Door, Named } from '../src/components/Door.jsx';

const k = (/** @type {string} */ name, /** @type {any} */ o = {}) => ({ name, names: [name, ...(o.also || [])], kind: o.kind || 'character', sheet: '', text: '', ...o });
const mara = k('Mara Vell', { also: ['Mara', 'the Keeper'], sheet: 'mara' }), will = k('Will', { sheet: 'will' }), isle = k('Dry Isle', { kind: 'place', place: 'isle' }), guild = k('Salt Guild', { kind: 'faction' });
const book = [mara, will, isle, guild], says = (/** @type {string} */ t) => cut(t, book).map(p => (typeof p === 'string' ? p : `[${p.text}>${p.of.name}]`)).join('');

test('names in a text are found once each, the longest first, and only written as names', () => {
  assert.equal(says('Mara Vell meets Will on Dry Isle.'), '[Mara Vell>Mara Vell] meets [Will>Will] on [Dry Isle>Dry Isle].');
  assert.equal(says('Mara will wait. Mara waits for Will.'), '[Mara>Mara Vell] will wait. Mara waits for [Will>Will].');
  assert.equal(says('Willow and Maras'), 'Willow and Maras');
  assert.equal(says("Mara's debt to the Salt Guild"), "[Mara>Mara Vell]'s debt to the [Salt Guild>Salt Guild]");
  assert.equal(says(''), ''); assert.equal(says('nothing here'), 'nothing here');
  assert.equal(cut('Mara and Will', []).join(''), 'Mara and Will');
});

test('a very long text is cut quickly', () => {
  const many = Array.from({ length: 400 }, (_, i) => k(`Person ${i}`)), text = 'Somebody Went Over The Hill And Met Person 399 There. '.repeat(200), t = performance.now();
  assert.equal(cut(text, many).filter(p => typeof p !== 'string').length, 1);
  assert.ok(performance.now() - t < 300);
});

test('each kind of thing leads to its page', () => {
  assert.deepEqual(doorOf(mara), { ask: { page: 'cast', id: 'mara', tab: 'identity', chapter: null } });
  assert.deepEqual(doorOf(isle), { ask: { page: 'world', id: 'isle' } });
  assert.deepEqual(doorOf(guild), { ask: { page: 'graph', name: 'Salt Guild', chapter: null } });
  assert.equal(named(book, 'the keeper'), mara); assert.equal(named(book, ' SALT GUILD '), guild); assert.equal(named(book, 'Nobody'), null); assert.equal(named(book, ''), null);
});

test('what the story does not know stays plain text', () => {
  assert.equal(renderToStaticMarkup(createElement('p', null, createElement(Door, { name: 'Nobody' }), ' ', createElement(Named, null, 'Mara <b>waits</b>'), ' ', createElement(ChapterDoor, { number: 4 }, 'ch 4'))), '<p>Nobody Mara &lt;b&gt;waits&lt;/b&gt; ch 4</p>');
});
