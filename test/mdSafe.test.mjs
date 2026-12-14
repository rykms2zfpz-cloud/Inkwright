// ADR 043: the Write view is only used for a file it keeps as it is; otherwise the file opens in the Markdown view.
import { test } from 'vitest';
import { createRequire } from 'node:module';
import { sameMarkdown, firstDifference } from '../src/mdSafe.js';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');

test('differences a reader cannot see do not count', () => {
  assert.ok(sameMarkdown('## 1. Core\nText.\n- a\n- b\n\n---\n', '## 1. Core\n\nText.\n\n* a\n\n* b\n\n* * *\n'));
  assert.ok(sameMarkdown('| A | B |\n|---|:---:|\n| x|y |', '| A | B |\n| --- | --- |\n| x | y |'));
  assert.ok(sameMarkdown('1\\. Not a list, \\*really\\*', '1. Not a list, *really*'));
  assert.ok(sameMarkdown('__bold__ and _it_', '**bold** and *it*'));
  assert.ok(sameMarkdown('> quote line one\n> line two', '> quote line one\n> line two\n'));
});

test('lost or changed content counts', () => {
  assert.ok(!sameMarkdown('| A | B |\n|---|---|\n| x | y |', 'ABxy'), 'a table flattened into text');
  assert.ok(!sameMarkdown('> one\n> two', '> > one\n> two'), 'a quote that grew a level');
  assert.ok(!sameMarkdown('> one\n> two', '> one two'), 'two quote lines merged');
  assert.ok(!sameMarkdown('<div>x</div>', 'x'), 'HTML dropped');
  assert.ok(!sameMarkdown('```\nA  B\n```', '```\nA B\n```'), 'a code block changed');
  assert.deepEqual(firstDifference('a\nb', 'a\nc'), { line: 2, file: 'b', editor: 'c' });
});
