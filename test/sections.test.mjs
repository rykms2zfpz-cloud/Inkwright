// Long forms: which parts are folded, kept per page, and which part the jump list marks.
import { test, expect } from 'vitest';
import { partAt, readFolds, readingLine, withFolds } from '../src/sections.js';

test('folded parts are kept per page; an open part leaves no trace', () => {
  let f = withFolds({}, 'settings', ['look'], true);
  f = withFolds(f, 'cast.psychology', ['dims', 'cause'], true);
  expect(f).toEqual({ settings: ['look'], 'cast.psychology': ['dims', 'cause'] });
  expect(withFolds(f, 'settings', ['look'], true).settings).toEqual(['look']);
  expect(withFolds(f, 'settings', ['look'], false)).toEqual({ 'cast.psychology': ['dims', 'cause'] });
  expect(withFolds(f, 'cast.psychology', ['dims'], false)['cast.psychology']).toEqual(['cause']);
});

test('what was kept is read back; a damaged list opens everything', () => {
  expect(readFolds('{"settings":["look",3,null],"x":"y"}')).toEqual({ settings: ['look'] });
  for (const bad of [null, '', '{', '[]', '3', 'null']) expect(readFolds(bad), String(bad)).toEqual({});
});

const places = [{ id: 'a', top: 0 }, { id: 'b', top: 500 }, { id: 'c', top: 900 }];
test('the part being read is the last one that has begun', () => {
  expect(partAt(places, 16)).toBe('a');
  expect(partAt(places, 499)).toBe('b');   // half a pixel must not matter after a jump
  expect(partAt(places, 700)).toBe('b');
  expect(partAt([{ id: 'a', top: 60 }], 16)).toBe('a');
  expect(partAt([], 16)).toBe('');
});

test('the reading line is at the top, and reaches the bottom at the end of the page', () => {
  expect(readingLine(0, 3000, 800, 16)).toBe(16);
  expect(readingLine(2200, 3000, 800, 16)).toBe(16);
  expect(readingLine(2600, 3000, 800, 16)).toBe(408);
  expect(readingLine(3000, 3000, 800, 16)).toBe(800);
  expect(readingLine(0, 200, 800, 16)).toBe(16);    // a page just over the window still begins with its first part
  expect(readingLine(200, 200, 800, 16)).toBe(800);
  expect(readingLine(0, 0, 800, 16)).toBe(16);      // nothing to scroll
});
