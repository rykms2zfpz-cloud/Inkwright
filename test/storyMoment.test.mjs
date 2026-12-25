// A story moment the author marks while writing (ADR 166).
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { mark, titleOf } = require('../electron/core/storyMoment.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
const world = require('../electron/world/store.cjs'), sheets = require('../electron/builders/sheets.cjs'), art = require('../electron/comfy/art.cjs');

const lib = require('../electron/builders/templates.cjs').loadAll();
const base = { schemaVersion: 1, aliases: [], role: '', relations: [], sex: 'other', ancestry: [{ race: 'human', share: 1 }], look: {}, traits: [], handicaps: [], notes: '' };
const CH = 'Chapters/01 - Low Water.md';
function novel() {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-moment-')));
  fs.mkdirSync(n.abs('Chapters'), { recursive: true });
  fs.writeFileSync(n.abs(CH), '# Low Water\n\nMara rang the bell. She thought of Kael.\n\nThe sea let go.\n');
  sheets.save(n, { ...base, id: 'mara', name: 'Mara Voss', aliases: ['Mara'], age: 31 }, lib); sheets.save(n, { ...base, id: 'kael', name: 'Kael', age: 40 }, lib);
  world.add(n, { name: 'Saltmere', scale: 'settlement', parent: null });
  return n;
}
const map = n => n.load('roadmap.json', null);

test('the sentence becomes an event of the chapter, wired to who and where it names, and Images offers it', () => {
  const n = novel();
  n.store('roadmap.json', { version: 1, nodes: [{ id: 'mv', kind: 'character', title: 'Mara' }, { id: 'e0', kind: 'event', title: 'Before' }], links: [] });
  const r = mark(n, CH, 'Mara rings the bell at Saltmere. Nobody answers.', 'Mara rang the bell. She thought of Kael.\nThe sea let go.');
  assert.deepEqual(r, { title: 'Mara rings the bell at Saltmere', people: ['Mara Voss'], place: 'Saltmere' });   // Kael is only thought of
  const { nodes, links } = map(n), e = nodes.find(x => x.title === r.title);
  assert.deepEqual([e.kind, e.chapter, e.summary, e.anchor.quote], ['event', CH, 'Mara rings the bell at Saltmere. Nobody answers.', 'Mara rang the bell. She thought of Kael.']);
  assert.deepEqual(links.map(l => [l.kind, nodes.find(x => x.id === l.from).title, l.to === e.id]), [['involves', 'Mara', true], ['at', 'Saltmere', true]]);   // the card she has is used
  assert.equal(nodes.length, 4);
  const [m] = art.moments(n).filter(x => x.id === e.id);
  assert.deepEqual([m.cast, m.place], [['Mara'], 'Saltmere']);
  assert.ok(require('../electron/core/roadmap.cjs').check(map(n), n.chapterPaths(), p => n.read(p)).every(x => !/changed/.test(x.text)));   // the passage is found again
});

test('a second moment uses the same cards; words that are not in the file are not kept as a passage', () => {
  const n = novel();
  mark(n, CH, 'Mara waits'); mark(n, CH, 'Mara leaves', 'words nobody wrote');
  const { nodes } = map(n);
  assert.equal(nodes.filter(x => x.kind === 'character').length, 1);
  assert.ok(nodes.every(x => !x.anchor)); assert.equal(nodes.find(x => x.title === 'Mara waits').summary, '');
});

test('nothing is made without words or for a chapter that is gone; an explicit chapter gives no picture', () => {
  const n = novel();
  assert.throws(() => mark(n, CH, '  '), /one sentence/); assert.throws(() => mark(n, 'Chapters/09 - Gone.md', 'x'), /no longer there/);
  assert.equal(map(n), null);
  require('../electron/ai/guard.cjs').setLevel(n, CH, 'sexual');
  mark(n, CH, 'The tide turns');
  assert.deepEqual(art.moments(n), []);
});

test('titles: the first sentence, long ones cut at a word', () => {
  assert.equal(titleOf('He falls! Then silence.'), 'He falls!'); assert.equal(titleOf('no stop here'), 'no stop here');
  const long = titleOf('word '.repeat(60)); assert.ok(long.length <= 91 && long.endsWith('word…'));
});
