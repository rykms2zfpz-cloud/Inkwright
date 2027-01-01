// The messages at the bottom of the window: an error is not lost because another message comes.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { add, drop, MOST, textOf } from '../src/toasts.js';
import Toasts from '../src/components/Toasts.jsx';

let id = 0;
const list = (...what) => what.reduce((l, w) => add(l, { id: ++id, msg: w.replace(/^!/, ''), kind: w[0] === '!' ? 'error' : undefined }), []);
const says = l => l.map(t => `${t.kind === 'error' ? '!' : ''}${textOf(t)}`);

test('messages stack, the newest last, and an error is not replaced', () => {
  assert.deepEqual(says(list('!No disk', 'Saved', 'Copied')), ['!No disk', 'Saved', 'Copied']);
});

test('the same message counts up where it stands; as an error it is another message', () => {
  assert.deepEqual(says(list('!No disk', 'Saved', '!No disk', '!No disk')), ['!No disk (3)', 'Saved']);
  assert.deepEqual(says(list('Hm', '!Hm')), ['Hm', '!Hm']);
});

test('too many: the oldest ordinary one goes first, never an error', () => {
  assert.equal(MOST, 4);
  assert.deepEqual(says(list('!a', 'b', '!c', 'd', 'e')), ['!a', '!c', 'd', 'e']);
  assert.deepEqual(says(list('!a', '!b', '!c', 'd', '!e')), ['!a', '!b', '!c', '!e']);
});

test('four errors: a short message still shows, one at a time; a fifth error is said to have pushed one out', () => {
  assert.deepEqual(says(list('!a', '!b', '!c', '!d', 'e', 'f')), ['!a', '!b', '!c', '!d', 'f']);
  const l = list('!a', '!b', '!c', '!d', 'e', '!f', '!g');
  assert.deepEqual(says(l), ['!c', '!d', '!f', '!g']);
  assert.deepEqual(l.map(t => t.earlier), [2, 0, 0, 0]);
  assert.match(renderToStaticMarkup(createElement(Toasts, { list: l, onClose() {} })), /2 earlier messages are no longer shown/);
});

test('closing takes one away; what is not a text does not break it', () => {
  const l = list('a', 'b');
  assert.deepEqual(says(drop(l, l[0].id)), ['b']);
  assert.deepEqual(says(add([], { id: 1, msg: undefined })), ['']);
});

test('errors are announced as alerts and have a button to close them; other messages are a status', () => {
  const html = renderToStaticMarkup(createElement(Toasts, { list: list('!No disk', 'Saved'), onClose() {} }));
  assert.match(html, /<div class="toast error" role="alert"><span>No disk<\/span><button[^>]*aria-label="Close this message"/);
  assert.match(html, /<div class="toast info" role="status"><span>Saved<\/span><\/div>/);
  assert.match(renderToStaticMarkup(createElement(Toasts, { list: add([], { id: 1, msg: 'Seen once', kind: 'keep' }), onClose() {} })), /role="status"><span>Seen once<\/span><button/, 'the note about a crash waits to be seen');
});

test('the text can be read in every theme (4.5:1)', () => {
  const css = ['base', 'parts'].map(f => fs.readFileSync(new URL(`../src/styles/${f}.css`, import.meta.url), 'utf8')).join('\n');
  const block = start => Object.fromEntries([...css.slice(css.indexOf(start)).split('}')[0].matchAll(/--([a-z0-9]+): (#[0-9a-f]{6})/g)].map(m => [m[1], m[2]]));
  const light = block(':root {'), themes = { light, sepia: { ...light, ...block("[data-theme='sepia'] {") }, dark: { ...light, ...block("[data-theme='dark'] {") } };
  const lum = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  assert.match(css, /\.toast \{[^}]*background: var\(--ink\); color: var\(--panel\)/); assert.match(css, /\.toast\.error \{ background: var\(--bad\); color: var\(--panel\)/);
  for (const [name, t] of Object.entries(themes)) for (const back of [t.ink, t.bad]) assert.ok(ratio(back, t.panel) >= 4.5, `${name}: ${ratio(back, t.panel).toFixed(2)}`);
});
