// Keys of a page (A, B, T, 1–9, Enter) never reach into a text field or into the page beside it (keys.js).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { notMine } from '../src/keys.js';

/** A thing on the page: a tag, in one of the two pages. */
const el = (tagName, region, more = {}) => ({ tagName, closest: s => (region && s.includes('data-region') ? { dataset: { region } } : null), ...more });
const key = (target, more = {}) => ({ key: 'a', target, ...more });

test('a key belongs to the page that listens only outside text, without Ctrl, and on its own side', () => {
  assert.equal(notMine(key(el('BODY', '')), 'main'), false);
  assert.equal(notMine(key(el('BUTTON', 'page')), 'main'), false);
  assert.equal(notMine(key(el('BUTTON', 'beside')), 'beside'), false);
  assert.equal(notMine(key(el('BUTTON', 'beside')), 'main'), true, 'the other page');
  assert.equal(notMine(key(el('BUTTON', 'page')), 'beside'), true);
  assert.equal(notMine(key(el('DIV', 'page', { isContentEditable: true })), 'main'), true, 'the chapter');
  assert.equal(notMine(key(el('INPUT', 'page', { type: 'text' })), 'main'), true);
  assert.equal(notMine(key(el('INPUT', 'page', { type: 'checkbox' })), 'main'), false);
  assert.equal(notMine(key(el('BODY', ''), { ctrlKey: true }), 'main'), true);
  assert.equal(notMine(key(el('BODY', ''), { defaultPrevented: true }), 'main'), true);
});
