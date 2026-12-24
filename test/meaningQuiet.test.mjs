// Plan for the night of 24 December, 1.1 C and G: new passages are read in a quiet moment, and the numbers follow a renamed novel.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const m = require('../electron/core/meaning.cjs'), { reader, MOST } = require('../electron/core/meaningQuiet.cjs');
const { createNovel, renameNovel, Novel } = require('../electron/core/novel.cjs');

const long = (/** @type {number} */ i) => Array.from({ length: 130 }, (_, k) => `word${i}x${k}`).join(' ');
/** A novel that was read once, and then got `more` new passages. */
async function setup(more = 40) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-quiet-')), n = createNovel(base, 'Tide'), dir = path.join(base, 'data');
  n.write('Chapters/01.md', `# A\n\n${long(0)}\n`);
  const at = { idle: 999, busy: false, battery: false, ready: true, novel: n, asked: 0, slow: 0, onAsk: () => {} };
  const embed = async (/** @type {string[]} */ texts) => { at.asked += texts.length; at.onAsk(); if (at.slow) await new Promise(r => setTimeout(r, at.slow)); return texts.map(t => [t.length, 1, 2]); };
  const o = { dir, model: 'e', embed };
  const add = () => n.write('Chapters/02.md', `# B\n\n${Array.from({ length: more }, (_, i) => long(i + 1)).join('\n\n')}\n`);
  const tick = reader({ novel: () => at.novel, busy: () => at.busy, idle: () => at.idle, battery: () => at.battery, ready: async () => at.ready, ...o });
  return { n, base, dir, o, at, add, tick };
}

test('a novel that was never read stays unread; one that was gets its new passages in a quiet moment', async () => {
  const { n, o, add, tick, at } = await setup();
  assert.equal(await tick(), 'never read'); assert.equal(at.asked, 0);
  await m.learn(n, o); add();
  for (const [k, v] of [['idle', 5], ['busy', true], ['battery', true], ['ready', false]]) { const was = at[k]; at[k] = v; assert.equal(await tick(), 'not now', k); at[k] = was; }
  assert.equal(await tick(), 'read');
  assert.equal((await m.search(n, 'x', o)).unread, 0);
  at.asked = 0;
  assert.equal(await tick(), 'nothing new'); assert.equal(at.asked, 0);
});

test('it stops when the author comes back or a task starts, keeps what it read, and goes on later', async () => {
  const { n, o, add, tick, at } = await setup();
  await m.learn(n, o); add();
  at.asked = 0; at.onAsk = () => { if (at.asked >= 12) at.idle = 0; };
  assert.equal(await tick(), 'stopped');
  assert.equal(at.asked, 12); assert.equal(m.known(n, o).count, 13);
  at.onAsk = () => {}; at.idle = 999;
  assert.equal(await tick(), 'read'); assert.equal(m.known(n, o).count, 41);
});

test('a search does not wait for it, and neither loses what the other read', async () => {
  const { n, o, add, tick, at } = await setup(16);
  await m.learn(n, o); add();
  /** @type {Promise<any> | null} */
  let search = null;
  at.asked = 0; at.slow = 40; at.onAsk = () => { if (at.asked === 8 && !search) search = m.search(n, 'x', o); };   // so few are read while searching
  assert.equal(await tick(), 'stopped');
  assert.equal((await search).unread, 0);
  assert.equal(m.known(n, o).count, 17);
});

test('very many new passages wait for the button', async () => {
  const { n, o, add, tick, at } = await setup(MOST + 1);
  await m.learn(n, o); add(); at.asked = 0;
  assert.equal(await tick(), 'nothing new'); assert.equal(at.asked, 0);
});

test('a renamed novel keeps its numbers; those of a novel that is gone for a month are removed', async () => {
  const { n, o, dir } = await setup();
  await m.learn(n, o);
  const r = renameNovel(n.root, 'New Tide');
  assert.notEqual(r.root, n.root);
  m.move(dir, n.root, r.root);
  const now = new Novel(r.root), month = Date.now() + 31 * 86400000;
  assert.equal(m.known(now, o).count, 1);
  assert.equal(m.tidy(dir, month), 0, 'renamed, not gone');
  now.write('Chapters/03.md', `# C\n\n${long(900)}\n`); await m.learn(now, o);
  assert.equal(m.tidy(dir, month), 0, 'the folder is there');
  fs.rmSync(r.root, { recursive: true });
  assert.equal(m.tidy(dir), 0, 'it may come back from the Recycle Bin');
  assert.equal(m.tidy(dir, month), 1); assert.deepEqual(fs.readdirSync(dir), []);
});
