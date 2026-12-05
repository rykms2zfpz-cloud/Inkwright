import { test, expect } from 'vitest';
import { score, search } from '../src/palette.js';

const items = [
  { id: 'v:write', label: 'Write', group: 'Go to' },
  { id: 'v:roadmap', label: 'Roadmap', group: 'Go to' },
  { id: 'c:1', label: 'Chapter 1 · The Storm', group: 'Chapters' },
  { id: 'a:dark', label: 'Switch to dark mode', group: 'Actions' },
  { id: 'a:new', label: 'New chapter', group: 'Actions' },
];

test('letters in order match (fuzzy), case and spacing ignored', () => {
  expect(score('rdmp', 'Roadmap')).toBeGreaterThan(0);
  expect(score('STORM', 'Chapter 1 · The Storm')).toBeGreaterThan(0);
  expect(score('xyz', 'Roadmap')).toBe(0);
});

test('a match at the start of a word ranks above a scattered one', () => {
  expect(score('dark', 'Switch to dark mode')).toBeGreaterThan(score('dark', 'Don and Rick'));
  expect(search(items, 'new')[0].id).toBe('a:new');
});

test('an empty query lists recent items first, then everything', () => {
  const r = search(items, '', ['c:1']);
  expect(r[0].id).toBe('c:1');
  expect(r).toHaveLength(items.length);
});

test('results are capped', () => {
  const many = Array.from({ length: 200 }, (_, i) => ({ id: `x${i}`, label: `Chapter ${i}`, group: 'Chapters' }));
  expect(search(many, 'chap').length).toBeLessThanOrEqual(50);
});
