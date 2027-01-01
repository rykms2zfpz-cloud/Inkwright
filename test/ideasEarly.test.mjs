// Ideas one by one (ADR 177): each card is handed over as soon as it is complete; what counts is the checked answer at the end.
import { afterEach, test, expect } from 'vitest';
import { EventEmitter } from 'node:events';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { itemReader } = require('../electron/ai/jsonItems.cjs'), claude = require('../electron/ai/providers/claude.cjs');
const bs = require('../electron/core/brainstorm.cjs'), cards = require('../electron/core/storyCards.cjs');

const LIST = [{ title: 'A "quoted" [title]', text: 'Braces } and { and a back\\slash.\nA new line, ünïcode 🌊.' }, { title: 'Two', text: '', tags: ['a', { deep: [1, { x: 2 }] }] }, { title: 'Three', text: 'End.' }];
const real = { ...claude.deps };
afterEach(() => { Object.assign(claude.deps, real); });

test('every object of the list comes once and whole, however the answer is cut into pieces', () => {
  const answer = JSON.stringify({ note: 'first { a word', cards: LIST }, null, 1);
  for (const size of [1, 2, 3, 7, 50, 5000]) {
    const got = [], r = itemReader(c => got.push(c));
    for (let i = 0; i < answer.length; i += size) r.push(answer.slice(i, i + size));
    expect(got).toEqual(LIST);
  }
});

test('an unfinished object is not handed over, and a new answer starts from the beginning', () => {
  const got = [], r = itemReader(c => got.push(c.title));
  r.push('{"cards":[{"title":"One"},{"title":"Tw');
  expect(got).toEqual(['One']);
  r.reset(); r.push('{"cards":[{"title":"Again"}]}');
  expect(got).toEqual(['One', 'Again']);
});

/** A Claude that says these lines, and goes away only when `leave` is called. */
function fakeClaude(lines) {
  const p = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), exitCode: null, kill() {}, args: [] });
  p.stdin = { on() {}, end() { setImmediate(() => { for (const l of lines) p.stdout.emit('data', `${JSON.stringify(l)}\n`); }); } };
  p.leave = () => { p.exitCode = 0; p.emit('close', 0); };
  claude.deps.find = () => 'claude'; claude.deps.spawn = (_exe, args) => { p.args = args; return p; };
  return p;
}
const delta = partial_json => ({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'input_json_delta', partial_json } } });
const start = { type: 'stream_event', event: { type: 'content_block_start', content_block: { type: 'tool_use' } } };
const ask = o => claude.once({ guard: { purpose: 'plan.cards' }, system: 's', prompt: 'p', schema: {}, ...o });

test('Claude: cards come while it writes, and the answer does not wait for the program to go away', async () => {
  const final = { cards: [{ title: 'One' }, { title: 'Two' }] }, got = [];
  const p = fakeClaude([start, delta('{"cards":[{"title":"O'), delta('ne"},{"tit'), start, delta('{"cards":[{"title":"One"},'), delta('{"title":"Two"}]}'), { type: 'result', result: '', structured_output: final }]);
  const r = await ask({ onItem: c => got.push(c.title) });
  expect(r.value).toEqual(final);
  expect(got).toEqual(['One', 'One', 'Two']);   // it began again: the reader may hear of a card twice
  expect(p.args).toContain('--include-partial-messages');
  expect(p.args).toContain('--json-schema');
  p.leave();
});

test('Claude: a conversation is over only when the program is gone, because the next question carries it on', async () => {
  const p = fakeClaude([{ type: 'result', result: 'hi', structured_output: { a: 1 }, session_id: 's' }]);
  let over = false;
  const r = ask({ session: { id: 's' } }).then(v => { over = true; return v; });
  await new Promise(go => { setTimeout(go, 20); });
  expect(over).toBe(false);
  p.leave();
  expect((await r).value).toEqual({ a: 1 });
});

test('Claude: an error in the answer is still an error when cards came before it', async () => {
  const got = [];
  fakeClaude([start, delta('{"cards":[{"title":"One"}'), { type: 'result', is_error: true, result: 'overloaded' }]);
  await expect(ask({ onItem: c => got.push(c) })).rejects.toThrow('overloaded');
  expect(got).toHaveLength(1);
});

const idea = (n, probability) => ({ title: `Idea ${n}`, pitch: `Word${n}a word${n}b word${n}c.`, implications: '', risks: '', probability });

test('brainstorm: a card that was shown stays, in its place, and the round is filled up to eight', async () => {
  const seen = [], all = [idea(1, 0.09), idea(2, 0.3), idea(3, 0.08), idea(4, 0.07), idea(5, 0.01)];
  let n = 10;
  const r = await bs.generate({ question: 'Q?' }, {
    claude: async o => { for (const c of all) { o.onItem(c); await null; } return { candidates: all }; },
    local: async () => { await new Promise(go => { setImmediate(go); }); return idea(n++); }, localModel: 'm',
    onCards: c => seen.push(c.map(x => x.id)),
  });
  expect(seen).toHaveLength(8);
  for (const s of seen) expect(r.cards.slice(0, s.length).map(c => c.id)).toEqual(s);
  expect(r.cards.filter(c => c.source === 'claude').map(c => c.title)).toEqual(['Idea 1', 'Idea 3', 'Idea 4', 'Idea 5']);   // not the obvious one (0.3)
  expect(r.cards).toHaveLength(8);
});

test('brainstorm: near copies are not shown, and what came before an error is kept', async () => {
  const seen = [];
  let n = 20;
  const r = await bs.generate({ question: 'Q?' }, {
    claude: async o => { if (o.onItem) { o.onItem(idea(1, 0.05)); o.onItem({ ...idea(1, 0.05), title: 'idea 1!' }); } throw new Error('overloaded'); },
    local: async () => idea(n++), localModel: 'm', onCards: c => seen.push(c.length),
  });
  expect(seen).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);   // the one of Claude, then each of the local model
  expect(r.cards.map(c => c.title)).toContain('Idea 1');
  expect(r.warnings.join()).toContain('before it had written all');
});

test('story cards: only usable cards are shown, and the result is the same as without showing them', async () => {
  const deck = { id: 'own', question: 'What is hidden?' }, seen = [];
  const answer = { cards: [{ title: 'Salt.', text: 'A' }, { title: '', text: 'B' }, { title: 'salt', text: 'C' }, { title: 'Old', text: 'D' }, { title: 'Rope', text: 'E' }] };
  const o = { seen: ['Old'] };
  const shown = await cards.ideas({}, deck, o, async q => { for (const c of answer.cards) q.onItem(c); return answer; }, [], c => seen.push(c.map(x => x.title)));
  expect(seen).toEqual([['Salt'], ['Salt', 'Rope']]);
  expect(shown).toEqual(await cards.ideas({}, deck, o, async () => answer, []));
});
