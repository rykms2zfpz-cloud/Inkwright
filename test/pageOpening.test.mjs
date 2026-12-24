// Opening a page (ADR 125): the app loads a page and then switches to it, without the loading placeholder; the story graph is
// laid out before it is drawn.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createElement, Suspense } from 'react';
import { renderToString } from 'react-dom/server';
import { forceSimulation, forceManyBody } from 'd3-force';
import { lazyPage, pageSwitch } from '../src/lazyPage.js';
import { settle } from '../src/graphLayout.js';

const show = page => renderToString(createElement(Suspense, { fallback: 'LOADING' }, createElement(page, { name: 'Mara' })));

test('a page that has arrived is drawn at once; one that has not shows the placeholder first', async () => {
  let loads = 0;
  const page = lazyPage(async () => { loads++; return { default: ({ name }) => createElement('p', null, `Hello ${name}`) }; });
  assert.match(show(page), /LOADING/);
  await page.preload();
  assert.match(show(page), /Hello Mara/);
  assert.doesNotMatch(show(page), /LOADING/);
  await page.preload();
  assert.equal(loads, 1, 'loaded once, however often it is asked for');
});

const gate = () => { let open; const wait = new Promise(r => { open = r; }); return { open, wait }; };

test('the app switches to a page once it has arrived, and at once when it is already there', async () => {
  const g = gate(), seen = [];
  const cast = lazyPage(() => g.wait.then(() => ({ default: () => 'cast' })));
  const go = pageSwitch({ cast }, v => seen.push(v));
  go('cast');
  assert.deepEqual(seen, [], 'the old page stays until the new one is here');
  g.open(); await cast.preload(); await null;
  assert.deepEqual(seen, ['cast']);
  go('home'); go('cast');
  assert.deepEqual(seen, ['cast', 'home', 'cast'], 'no waiting any more');
});

test('the last page asked for wins, even when an earlier one arrives later', async () => {
  const g = gate(), seen = [];
  const slow = lazyPage(() => g.wait.then(() => ({ default: () => 'slow' })));
  const go = pageSwitch({ slow }, v => seen.push(v));
  go('slow'); go('home');
  g.open(); await slow.preload(); await null;
  assert.deepEqual(seen, ['home']);
});

test('a page that can not load is shown anyway and asked for again', async () => {
  let tries = 0; const seen = [];
  const page = lazyPage(async () => { if (++tries === 1) throw new Error('busy'); return { default: () => 'here' }; });
  pageSwitch({ page }, v => seen.push(v))('page');
  await new Promise(r => { setTimeout(r); });
  assert.deepEqual(seen, ['page']);
  await page.preload();
  assert.match(show(page), /here/);
});

test('the graph settles before it is drawn, but never takes longer than its time', () => {
  const sim = () => forceSimulation(Array.from({ length: 20 }, (_, i) => ({ id: i }))).force('charge', forceManyBody().strength(-160)).stop();
  const s = sim();
  assert.equal(settle(s, 1000, () => 0), true);
  assert.ok(s.alpha() < s.alphaMin());
  const slow = sim(); let t = 0;
  assert.equal(settle(slow, 100, () => (t += 30)), false, 'a big graph goes on moving on screen');
  assert.ok(slow.alpha() > slow.alphaMin());
});
