import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import LongList from '../src/components/LongList.jsx';

const html = (/** @type {number} */ count, first = 40) => renderToStaticMarkup(h(LongList, { items: Array.from({ length: count }, (_, i) => i), first, children: i => h('p', { key: i }, i) }));
const rows = (/** @type {string} */ s) => s.split('<p>').length - 1;

test('a long list shows its first entries and says how many there are; a list that is only a little longer is whole', () => {
  assert.equal(rows(html(1000)), 40);
  assert.match(html(1000), /Show all 1,000<\/button>/);
  assert.equal(rows(html(50)), 50);
  assert.doesNotMatch(html(50), /button/);
  assert.equal(html(0), '');
});
