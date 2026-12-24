// Smart quotes while typing: nothing stands behind the cursor yet, so after a dash the rest of the paragraph decides.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { typedQuote } from '../src/components/Editor.jsx';

/** Types a text key by key, as the editor does. @param {string} keys */
const type = keys => [...keys].reduce((t, k) => t + (k === '"' || k === "'" ? typedQuote(t, k) : k), '');

test('a quote after a dash closes what is open, and opens when nothing is', () => {
  assert.equal(type('"I thought—" she stopped.'), '“I thought—” she stopped.');
  assert.equal(type('He said—"Go." Then—"Now."'), 'He said—“Go.” Then—“Now.”');
  assert.equal(type('"Go," he said—"now—" and left.'), '“Go,” he said—“now—” and left.');
  assert.equal(type("'I don't—' she stopped—'not now.'"), '‘I don’t—’ she stopped—‘not now.’');
  assert.equal(typedQuote('"An older line with straight quotes—', '"'), '”');
  assert.equal(typedQuote('„Ich dachte—', '"'), '”');
});

test('everywhere else as before', () => {
  assert.equal(type('"Hi," she said. ("No.") It\'s the dogs\' bowl.'), '“Hi,” she said. (“No.”) It’s the dogs’ bowl.');
  assert.equal(type('["Hi"] {"x"}'), '[“Hi”] {“x”}');
});
