// S7 (ADR 137): the order in which things happen, beside the order in which they are told.
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const order = require('../electron/core/storyOrder.cjs');
const roadmap = require('../electron/core/roadmap.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const chapters = [1, 2, 3, 4, 5].map(n => `Chapters/${n}.md`);
const ev = (id, chapter, more = {}) => ({ id, kind: 'event', title: id.toUpperCase(), chapter: chapter ? chapters[chapter - 1] : null, ...more });
const map = (nodes, links = []) => roadmap.normalize({ nodes, links });
const story = map([ev('a', 1), ev('b', 2), ev('c', 3), ev('d', 4), ev('old', null), { id: 'm', kind: 'character', title: 'Mara' }]);
/** "x y+z": y and z at the same time */
const line = (m, happens) => { const out = []; for (const p of order.arrange(m, chapters, happens).placed) (out[p.rank] = out[p.rank] || []).push(p.id); return out.map(g => g.join('+')).join(' '); };

test('without anything said, things happen as they are told; what has no chapter has no place', () => {
  const r = order.arrange(story, chapters, {});
  assert.equal(line(story, {}), 'a b c d');
  assert.deepEqual(r.unplaced, ['old']);
  assert.equal(r.placed.some(p => p.moved), false);
});

test('before, after, at the same time, and before the book begins', () => {
  assert.equal(line(story, { c: { how: 'before', to: 'a' } }), 'c a b d');
  assert.equal(line(story, { c: { how: 'before', to: null } }), 'c a b d');
  assert.equal(line(story, { a: { how: 'after', to: 'c' } }), 'b c a d');
  assert.equal(line(story, { d: { how: 'with', to: 'b' } }), 'a b+d c');
  assert.equal(line(story, { old: { how: 'before', to: 'b' } }), 'a old b c d', 'backstory without a chapter gets a place');
  assert.deepEqual(order.arrange(story, chapters, { c: { how: 'before', to: 'a' } }).placed.filter(p => p.moved).map(p => p.id), ['c']);
});

test('several at one place keep the order in which they are told, and one can hang on another', () => {
  assert.equal(line(story, { c: { how: 'after', to: 'a' }, d: { how: 'after', to: 'a' } }), 'a c d b');
  assert.equal(line(story, { d: { how: 'before', to: 'a' }, c: { how: 'after', to: 'd' } }), 'd c a b');
  assert.equal(line(story, { d: { how: 'with', to: 'b' }, c: { how: 'before', to: 'd' } }), 'a c b+d', 'before one of two at the same time is before both');
});

test('what can’t be followed counts as told: a circle, itself, an event that is gone or has no place', () => {
  for (const h of [{ a: { how: 'after', to: 'b' }, b: { how: 'after', to: 'a' } }, { a: { how: 'before', to: 'a' } }, { a: { how: 'after', to: 'gone' } }, { a: { how: 'after', to: 'old' } }, { a: { how: 'after', to: 'm' } }, { a: { how: 'later', to: 'b' } }, { a: null }]) assert.equal(line(story, h), 'a b c d', JSON.stringify(h));
});

test('the roadmap checks go by the order of happening: a flashback with someone who dies later is fine', () => {
  const m = map([ev('death', 2, { states: [{ entity: 'm', key: 'status', value: 'dead' }] }), ev('visit', 4), ev('cause', 5), { id: 'm', kind: 'character', title: 'Mara' }],
    [{ id: 'l1', from: 'm', to: 'visit', kind: 'involves' }, { id: 'l2', from: 'cause', to: 'death', kind: 'causes' }]);
  const ids = happens => roadmap.check(m, chapters, () => '', {}, {}, order.arrange(m, chapters, happens)).map(i => i.id).filter(i => /^(status|order)/.test(i)).sort();
  assert.deepEqual(ids({}), ['order-l2', 'status-visit-m']);
  assert.deepEqual(ids({ visit: { how: 'before', to: 'death' }, cause: { how: 'before', to: 'death' } }), []);
  assert.deepEqual(ids({ cause: { how: 'after', to: 'death' }, visit: { how: 'after', to: 'death' } }), ['order-l2', 'status-visit-m'], 'said on purpose, and still wrong');
  assert.deepEqual(roadmap.check(m, chapters, () => '').map(i => i.id).filter(i => /^(status|order)/.test(i)).sort(), ['order-l2', 'status-visit-m'], 'as before without an order');
});

test('the writer hears what is a flashback, and a flashback does not change how someone is now', () => {
  const m = map([ev('death', 2, { states: [{ entity: 'm', key: 'status', value: 'dead' }] }), ev('youth', 5, { states: [{ entity: 'm', key: 'status', value: 'alive' }] }), { id: 'm', kind: 'character', title: 'Mara' }]);
  const happens = { youth: { how: 'before', to: 'death' } };
  assert.match(roadmap.packet(m, chapters, {}), /Mara `m` \[alive\]/);
  const text = roadmap.packet(m, chapters, { story: order.arrange(m, chapters, happens) });
  assert.match(text, /Mara `m` \[dead\]/);
  assert.match(text, /YOUTH \(told here, happens before “DEATH”\)/);
});

test('saved in Inkwright’s own file, checked, and tidied; the roadmap file stays as it is', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-order-')); dirs.push(dir);
  const n = createNovel(dir, 'Orders'); n.store('roadmap.json', story);
  const file = path.join(n.dir, 'roadmap.json'), before = fs.readFileSync(file, 'utf8');
  assert.deepEqual(order.load(n), {});
  order.set(n, 'c', 'before', 'a'); order.set(n, 'd', 'before', null);
  assert.deepEqual(order.load(n), { c: { how: 'before', to: 'a' }, d: { how: 'before', to: null } });
  assert.throws(() => order.set(n, 'a', 'after', 'c'), /circle/);
  assert.throws(() => order.set(n, 'a', 'after', 'a'), /itself/);
  assert.throws(() => order.set(n, 'a', 'after', 'm'), /event/);
  assert.throws(() => order.set(n, 'm', 'after', 'a'), /event/);
  assert.throws(() => order.set(n, 'a', 'after', null), /Pick/);
  assert.throws(() => order.set(n, 'a', 'sideways', 'b'), /before, after/);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  n.store('roadmap.json', { ...story, nodes: story.nodes.filter(x => x.id !== 'd') });
  order.set(n, 'c', '', null);
  assert.deepEqual(order.load(n), {}, 'told again, and what is gone is gone here too');
  assert.equal(JSON.parse(fs.readFileSync(path.join(n.dir, 'inkwright', 'story-order.json'), 'utf8')).schemaVersion, 1);
});
const dirs = [];
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

test('two thousand events, many of them moved, are quick', () => {
  const big = map(Array.from({ length: 2000 }, (_, i) => ev(`e${i}`, 1 + (i % 5)))), happens = Object.fromEntries(Array.from({ length: 900 }, (_, i) => [`e${i + 1}`, { how: 'after', to: `e${i}` }]));
  const best = Math.min(...[1, 2, 3].map(() => { const s = performance.now(); assert.equal(order.arrange(big, chapters, happens).placed.length, 2000); return performance.now() - s; }));
  assert.ok(best < 150, `${best} ms`);
});
