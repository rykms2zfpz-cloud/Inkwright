// A local model answers only what the schema demands (checkup, 23 Dec): without these demands qwen3 14B left out the next
// question and never saved the author's answer.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { strict } = require('../electron/core/planner.cjs');
const catalog = require('../electron/core/catalog.cjs');

const plan = (over = {}) => ({ values: {}, lists: {}, topic: 'spark', card: { topic: 'spark' }, ...over });

test('an answer must be saved in a field that exists, and lead to a next question', () => {
  const s = strict(plan(), '[ANSWER] to “What genre?”: picked “Cozy”');
  assert.deepEqual(s.required, ['react', 'set', 'next']);
  assert.equal(s.properties.set.minItems, 1);
  assert.ok(s.properties.set.items.properties.key.enum.every(k => catalog.field(k)));
  assert.ok(s.properties.next.properties.topic.enum.includes('cast'));
  assert.equal(s.properties.next.properties.options.minItems, 3);
});

test('on a topic made of lists the answer becomes an entry', () => {
  const s = strict(plan({ topic: 'cast', card: { topic: 'cast' } }), '[ANSWER] to “Who is the hero?”: a cook');
  assert.deepEqual(s.required, ['react', 'add', 'next']);
  assert.equal(s.properties.add.minItems, 1);
  assert.ok(s.properties.add.items.properties.list.enum.includes('characters'));
});

test('asking for other ideas saves nothing', () => {
  assert.equal(strict(plan(), '[MORE] Fresh, different options for the same question.').properties.set.minItems, undefined);
});
