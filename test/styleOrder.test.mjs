// ADR 163: repeated words and heavy sentences come first; every hint is shown exactly once.
import { test, expect } from 'vitest';
import { styleGroups } from '../src/styleOrder.js';

const f = (check, category) => ({ check, category });
test('the first two groups come first whatever the order of the hints, the rest by category', () => {
  const flags = [f('cliches', 'Freshness'), f('long-sentence', 'Rhythm'), f('double-space', 'Typos'), f('echo', 'Repetition'), f('repeated-word', 'Typos'), f(undefined, 'Canon')];
  const g = styleGroups(flags);
  expect(g.map(x => [x.title, x.first, x.flags.length])).toEqual([['Repeated words', true, 2], ['Heavy sentences', true, 1], ['Freshness', false, 1], ['Typos', false, 1], ['Canon', false, 1]]);
  expect(g.flatMap(x => x.flags)).toHaveLength(flags.length);
  expect(styleGroups([])).toEqual([]);
});
