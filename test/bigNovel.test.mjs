// M11: the generated novel behind the performance budgets is the same every run and has the promised size.
import { test, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bigNovel, chapterText } from '../scripts/bigNovel.mjs';

test('chapter text is deterministic Markdown with the asked number of words', () => {
  const a = chapterText('Chapter 7', 1000, 42);
  expect(a).toBe(chapterText('Chapter 7', 1000, 42));
  expect(a.startsWith('# Chapter 7\n\n')).toBe(true);
  expect(a.split('\n').slice(2).join(' ').split(/\s+/).filter(Boolean)).toHaveLength(1000);
  expect(a).toMatch(/\n\n[A-Z]/);   // paragraphs start with a capital
});

test('the novel has its chapters, a long first chapter and the total word count', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-big-'));
  try {
    expect(bigNovel(dir, { chapters: 5, words: 10_000, first: 4000 })).toBe(10_000);
    const files = fs.readdirSync(path.join(dir, 'Chapters'));
    expect(files).toEqual(['001 Chapter 1.md', '002 Chapter 2.md', '003 Chapter 3.md', '004 Chapter 4.md', '005 Chapter 5.md']);
    const count = f => fs.readFileSync(path.join(dir, 'Chapters', f), 'utf8').split('\n').slice(2).join(' ').split(/\s+/).filter(Boolean).length;
    expect(count(files[0])).toBe(4000);
    expect(count(files[1])).toBe(1500);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
