// S16 (ADR 146): search by meaning. A small local model turns passages into numbers; only those are kept, never text.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const m = require('../electron/core/meaning.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const TOPICS = [/fight|sword|blow|battle/i, /cook|soup|bread|meal/i, /sea|tide|boat|harbour/i, /king|crown|throne/i];
const fake = () => {
  const seen = /** @type {string[]} */ ([]);
  return { seen, embed: async (/** @type {string[]} */ texts) => { seen.push(...texts); return texts.map(t => TOPICS.map(re => (re.test(t) ? 1 : 0.01))); } };
};
const pad = s => `${s} ${'Nothing else happened for a while and the hall was quiet. '.repeat(12)}`.trim();
const setup = () => {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-mean-'))), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-mean-data-'));
  novel.write('Chapters/01 Storm.md', `# Storm\n\n${pad('The boat ran for the harbour.')}\n\n${pad('Mara stirred the *soup* and cut the bread.')}\n`);
  novel.write('Chapters/02 Steel.md', `# Steel\n\n${pad('Kael lifted his sword.')}\n\n${pad('Nobody cooked. The old king took off his crown.')}\n`);
  return { novel, dir };
};

test('passages are whole paragraphs of a useful size, with their place in the file', () => {
  const text = `# Title\n\nShort one.\n\nShort two.\n\n${'word '.repeat(150).trim()}\n\n***\n\n${'A long sentence here. '.repeat(120).trim()}\n`;
  const p = m.passages(text);
  assert.ok(p[0].text.startsWith('Short one.') && p[0].text.includes('Short two.'), 'short paragraphs go together');
  assert.ok(p.every(x => x.text.split(/\s+/).length <= 260), 'a very long paragraph is cut');
  assert.ok(p.every(x => text.startsWith(x.text.slice(0, 8), x.at)), 'the place is right');
  assert.ok(!p.some(x => /Title|\*\*\*/.test(x.text)), 'no headings, no scene breaks');
  assert.deepEqual(m.passages('# Only a title\n'), []);
});

test('finds the passage that means it, best first, with a pattern that leads to it', async () => {
  const { novel, dir } = setup(), f = fake();
  assert.equal((await m.search(novel, 'a meal', { dir, model: 'e', embed: f.embed })).unread, 4, 'not read yet');
  await m.learn(novel, { dir, model: 'e', embed: f.embed });
  const r = await m.search(novel, 'who made a meal', { dir, model: 'e', embed: f.embed });
  assert.equal(r.unread, 0);
  assert.equal(r.hits[0].path, 'Chapters/01 Storm.md'); assert.equal(r.hits[0].title, 'Storm');
  assert.ok(r.hits[0].after.startsWith('Mara stirred the soup'));
  const all = [...novel.read(r.hits[0].path).matchAll(new RegExp(r.hits[0].pattern, 'giu'))];
  assert.ok(novel.read(r.hits[0].path).slice(all[r.hits[0].nth].index).startsWith('Mara stirred the *soup*'));
});

test('only new text is read again, gone text is forgotten, and no text is stored', async () => {
  const { novel, dir } = setup(), f = fake();
  await m.learn(novel, { dir, model: 'e', embed: f.embed });
  f.seen.length = 0;
  novel.write('Chapters/02 Steel.md', `# Steel\n\n${pad('Kael lifted his sword.')}\n\n${pad('A new throne stood there.')}\n`);
  const r = await m.search(novel, 'the throne', { dir, model: 'e', embed: f.embed });
  assert.equal(f.seen.length, 2, 'the changed passage and the question');
  assert.ok(r.hits[0].after.startsWith('A new throne'));
  const files = fs.readdirSync(dir); assert.equal(files.length, 1);
  const raw = fs.readFileSync(path.join(dir, files[0])).toString('latin1');
  assert.ok(!/Kael|throne|Storm/.test(raw), 'no words of the novel');
  assert.equal(m.known(novel, { dir, model: 'e' }).count, 4, 'the old passage is gone');
});

test('stopping keeps what was read; another model or a broken file starts again', async () => {
  const { novel, dir } = setup(), f = fake(), stop = new AbortController();
  await assert.rejects(m.learn(novel, { dir, model: 'e', batch: 2, signal: stop.signal, embed: async t => { const r = await f.embed(t); stop.abort(); return r; } }));
  assert.equal(m.known(novel, { dir, model: 'e' }).count, 2);
  assert.equal(m.known(novel, { dir, model: 'other' }).count, 0);
  fs.writeFileSync(path.join(dir, fs.readdirSync(dir)[0]), 'broken');
  assert.equal(m.known(novel, { dir, model: 'e' }).count, 0);
  await m.learn(novel, { dir, model: 'e', embed: f.embed });
  assert.equal(m.known(novel, { dir, model: 'e' }).count, 4);
});

test('an answer with the wrong number of lists is refused', async () => {
  const { novel, dir } = setup();
  await assert.rejects(m.learn(novel, { dir, model: 'e', embed: async () => [[1, 0]] }), /answer/);
});
