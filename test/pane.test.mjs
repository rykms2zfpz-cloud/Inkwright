// ADR 162: two pages side by side. What is clicked stays in view; what it opens appears on the other side.
import { test, expect } from 'vitest';
import { canPair, chosen, opened, partner } from '../src/pane.js';

const two = { main: 'outline', beside: 'write' };
test('with one page, everything opens as before', () => {
  expect(chosen({ main: 'outline', beside: '' }, 'main', 'cast')).toEqual({ main: 'cast', beside: '' });
});
test('something chosen on a page opens on the other side, and a page that is open stays where it is', () => {
  expect(chosen(two, 'main', 'cast')).toEqual({ main: 'outline', beside: 'cast' });
  expect(chosen(two, 'beside', 'cast')).toEqual({ main: 'cast', beside: 'write' });
  for (const from of ['main', 'beside', '']) { expect(chosen(two, from, 'write')).toEqual(two); expect(chosen(two, from, 'outline')).toEqual(two); }
  expect(chosen(two, '', 'cast')).toEqual({ main: 'cast', beside: 'write' });
  expect(chosen(two, 'main', 'settings')).toEqual({ main: 'settings', beside: 'write' });
});
test('the menu always opens the first page: the two change places instead of showing the same page twice', () => {
  expect(opened(two, 'cast')).toEqual({ main: 'cast', beside: 'write' });
  expect(opened(two, 'write')).toEqual({ main: 'write', beside: 'outline' });
  expect(opened({ main: 'settings', beside: 'write' }, 'write')).toEqual({ main: 'write', beside: 'outline' });
  expect(opened({ main: 'help', beside: 'cast' }, 'cast')).toEqual({ main: 'cast', beside: 'write' });
});
test('only pages of the novel stand side by side, and a page is never its own partner', () => {
  expect(['write', 'world', 'today', 'home', 'settings', 'help', 'refs', ''].map(canPair)).toEqual([true, true, true, false, false, false, false, false]);
  for (const p of ['write', 'world', 'roadmap', 'graph', 'cast', 'today']) expect(partner(p)).not.toBe(p);
});
