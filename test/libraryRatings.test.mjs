// Online ratings for the reference books (ADR 063): only numbers that stand in the search results are kept. No network here.
import { test, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const settings = require('../electron/core/settings.cjs');
const claude = require('../electron/ai/providers/claude.cjs');
const { open } = require('../electron/library/store.cjs');
const ratings = require('../electron/library/ratings.cjs');

/** @type {(() => void)[]} */
const cleanup = [];
afterEach(() => { for (const f of cleanup.splice(0).reverse()) f(); });
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-ratings-')); cleanup.push(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const store = () => { const s = open(temp()); cleanup.push(() => s.close()); return s; };
const add = (/** @type {any} */ s, /** @type {string} */ c, /** @type {string} */ title, author = 'Ann Writer') => s.addBook({ sha256: c.repeat(64), title, author, words: 900, chapters: 1 }, []);
const G = 'https://www.goodreads.com/book/show/1';
const R = (o = {}) => ({ url: G, value: 4.35, max: 5, count: 1179, ...o });
const S = [{ query: 'Sand Bell Ann Writer ratings', text: 'Links: []\n- **Goodreads:** One page shows 4.35 with 1,179 ratings. The author\'s overall average is 4.50 across 9,000 ratings.\n- **Amazon:** 4.6 out of 5 stars (1,596).\n- **Amazon UK:** 4.7 out of 5 stars (1,498).' }];

test('a rating is kept only when its numbers stand together in the results for that book', () => {
  const p = (/** @type {any} */ r, title = 'The Sand Bell', s = S) => ratings.proven(title, [r], s).length;
  assert.equal(p(R()), 1);
  assert.equal(p(R({ count: 1180 })), 0, 'invented count');
  assert.equal(p(R({ value: 4.6 })), 0, 'numbers of two different lines');
  assert.equal(p(R({ value: 4.5, count: 9000 })), 0, 'average of the whole author');
  assert.equal(p(R({ url: 'https://free-novels.example/x' })), 0, 'unknown site');
  assert.equal(p(R({ url: 'https://goodreads.com.evil.example/x' })), 0);
  assert.equal(p(R({ max: 4 })), 0);
  assert.equal(p(R(), 'Iron Harvest Moon'), 0, 'found in the search for another book');
  assert.deepEqual(ratings.proven('The Sand Bell', 'nonsense', S), []);
  const amazon = ratings.proven('The Sand Bell', [R({ url: 'https://www.amazon.co.uk/x', value: 4.7, count: 1498 }), R({ url: 'https://www.amazon.com/x', value: 4.6, count: 1596 })], S);
  assert.deepEqual(amazon.map(r => [r.source, r.count]), [['Amazon', 1596]], 'one rating per site');
});

test('volumes of a series are looked up once; other authors and titles stay apart', () => {
  const b = (/** @type {string} */ title, author = 'Z') => ({ sha256: title, title, author });
  const sizes = ratings.series([b('Primal 2: A LitRPG Adventure'), b('Primal 7: A LitRPG Adventure'), b('Primal'), b('Spider, So What?, Vol. 2'), b('Spider, So What?'), b('Primal', 'Q'), b('100')]).map(g => g.length);
  assert.deepEqual(sizes, [3, 2, 1, 1]);
  assert.equal(ratings.clean('Amber (STUBBING BOOK 4 TODAY) [LitRPG]'), 'Amber');
});

test('found ratings are saved, the author’s own stay, and nothing is looked up twice', async () => {
  const s = store();
  add(s, 'a', 'The Sand Bell'); add(s, 'b', 'The Sand Bell 2'); add(s, 'c', 'Iron Harvest'); add(s, 'd', 'Own Rating');
  s.setRatings('d'.repeat(64), [{ source: 'author', value: 5, count: 3 }]);
  /** @type {string[]} */
  const prompts = [];
  const lookup = async (/** @type {any} */ q) => {
    prompts.push(q.prompt);
    const n = (/** @type {string} */ t) => Number(q.prompt.match(new RegExp(`(\\d)\\. ${t}`))[1]);
    return { value: { books: [{ n: n('The Sand Bell'), ratings: [R()] }, { n: n('Iron Harvest'), ratings: [R()] }] }, searches: S };
  };
  assert.deepEqual(await ratings.find(s, { count: 20, lookup }), { total: 2, found: 1, none: 1, failed: 0 });
  assert.equal(prompts.length, 1);
  assert.ok(!prompts[0].includes('Own Rating'));
  const by = Object.fromEntries(s.list().map((/** @type {any} */ b) => [b.title, b]));
  assert.deepEqual([by['The Sand Bell'].ratings[0].source, by['The Sand Bell 2'].ratings.length, by['Iron Harvest'].ratings.length, by['Own Rating'].ratings[0].source], ['Goodreads', 1, 0, 'author']);
  assert.ok(by['The Sand Bell'].weight > by['Iron Harvest'].weight);
  add(s, 'e', 'The Sand Bell 3');
  assert.equal((await ratings.find(s, { count: 20, lookup })).total, 0);
  assert.equal(s.list().find((/** @type {any} */ b) => b.title === 'The Sand Bell 3')?.ratings.length, 1, 'a new volume takes the rating of its series');
  s.saveFound('d'.repeat(64), [{ source: 'Goodreads', value: 1, max: 5, count: 9, url: G }]);
  assert.equal(s.list().find((/** @type {any} */ b) => b.title === 'Own Rating')?.ratings[0].value, 5);
});

test('a used-up plan stops the lookup at once and the books stay open for later', async () => {
  const s = store();
  for (const [i, c] of [...'abcdef0123456789'].entries()) add(s, c, `Title${'abcdefghijklmnop'[i]}`);
  let calls = 0;
  await assert.rejects(ratings.find(s, { count: 20, lookup: async () => { calls++; throw new Error('Your Claude plan’s usage limit is reached.'); } }), /usage limit is reached\. 0 rating/);
  assert.ok(calls <= 2);
  assert.ok(s.list().every((/** @type {any} */ b) => !b.looked));
});

test('the Claude call has web search as its only tool and returns what the searches said', async () => {
  settings.init(temp()); settings.set({ backend: 'claude' });
  const real = { ...claude.deps }; cleanup.push(() => Object.assign(claude.deps, real));
  /** @type {any} */
  const rec = {};
  claude.deps.find = () => 'fake-claude';
  claude.deps.spawn = /** @type {any} */ ((/** @type {string} */ _e, /** @type {string[]} */ args) => {
    const p = /** @type {any} */ (new EventEmitter());
    p.stdout = new EventEmitter(); p.stderr = new EventEmitter(); p.exitCode = null;
    p.stdin = { on() {}, end(/** @type {string} */ t) {
      Object.assign(rec, { args, stdin: t });
      setImmediate(() => {
        for (const o of [{ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'WebSearch', input: { query: 'Sand Bell' } }] } },
          { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'Goodreads: 4.35 – 1,179 ratings' }] } },
          { type: 'result', structured_output: { books: [] } }]) p.stdout.emit('data', JSON.stringify(o) + '\n');
        p.emit('close', 0);
      });
    } };
    return p;
  });
  const r = await claude.search({ guard: { purpose: 't' }, system: 's', prompt: 'BOOKS:\n1. The Sand Bell', schema: { type: 'object' } });
  assert.deepEqual(r, { value: { books: [] }, searches: [{ query: 'Sand Bell', text: 'Goodreads: 4.35 – 1,179 ratings' }] });
  const at = (/** @type {string} */ f) => rec.args[rec.args.indexOf(f) + 1];
  assert.deepEqual([at('--tools'), at('--allowedTools'), at('--setting-sources')], ['WebSearch', 'WebSearch', '']);
  assert.ok(rec.args.includes('--strict-mcp-config') && !rec.args.some((/** @type {string} */ a) => a.includes('Sand Bell')));
  assert.match(rec.stdin, /Sand Bell/);
});
