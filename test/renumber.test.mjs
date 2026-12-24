// Plan for the night of 24 December, W9, W12, W13 and 1.1 E: what is kept about a chapter follows it when it is renamed, deleted or forgotten.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { createNovel } = require('../electron/core/novel.cjs');
const forget = require('../electron/core/forget.cjs'), renumber = require('../electron/core/renumber.cjs'), pipeline = require('../electron/core/pipeline.cjs');
const talk = require('../electron/core/characterTalk.cjs'), outline = require('../electron/core/outline.cjs');

/** Five chapters, everything learned from them by number, and the author's own numbers. */
function book() {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'ink-renumber-')), 'Tide');
  const paths = [1, 2, 3, 4, 5].map(i => { const p = `Chapters/0${i} - C${i}.md`; n.write(p, `# C${i}\n\nText ${i}.`); return p; });
  n.store('chapter-log.json', paths.map((p, i) => ({ number: i + 1, path: p, title: `C${i + 1}`, summary: `S${i + 1}` })));
  n.store('roadmap.json', { version: 1, nodes: paths.map((p, i) => ({ id: `ev-${i + 1}`, kind: 'event', title: `E${i + 1}`, chapter: p, origin: 'claude' })).concat([{ id: 'mine', kind: 'lore', title: 'Light', chapter: paths[2], origin: 'author' }]),
    links: [], mapped: Object.fromEntries(paths.map(p => [p, 'x'])), cards: [], ignored: ['a@5', 'b'] });
  n.store('ledger.json', { current: { Mara: { Gold: 31 } }, perChapter: [{ chapter: 'Plan', changes: '' }, ...[1, 2, 3, 4, 5].map(i => ({ chapter: `Ch ${i}`, changes: `c${i}` }))], items: [{ who: 'Mara', item: 'Key', chapter: 'Ch 3' }, { who: 'Mara', item: 'Map', chapter: 'Ch 4' }] });
  n.store('inkwright/continuity.json', { version: 2, entities: { mara: { gold: 31, since: 5 } }, rules: { stats: {} }, days: { 2: 1, 3: 4, 4: 6 }, issues: { 4: ['late'] },
    snapshots: Object.fromEntries([1, 2, 3, 4, 5].map(i => [i, { mara: { gold: i, since: i } }])), diffs: [1, 3, 4].map(c => ({ id: `d${c}`, chapter: c })) });
  n.store('inkwright/memory.json', { arcs: { 1: { chapters: [1, 2], summary: 'a' }, 2: { chapters: [3, 4], summary: 'b' } }, book: { summary: 'y' } });
  n.store('inkwright/factions.json', { version: 1, relations: [{ a: 'x', b: 'y', fromChapter: 4, untilChapter: 5 }, { a: 'x', b: 'z', fromChapter: 1 }] });
  n.store('inkwright/path.json', { version: 1, stops: [{ id: 's1', from: 1, to: 3 }, { id: 's2', from: 4 }] });
  n.store(outline.FILE, { version: 2, follow: true, total: 8, story: null, arcs: [{ name: 'A', from: 1, to: 4 }, { name: 'B', from: 5, to: 8 }],
    chapters: [1, 2, 3, 4, 5, 6, 7, 8].map(i => ({ number: i, title: `O${i}`, summary: '', happens: [], written: i < 6 })) });
  return { n, paths };
}

test('deleted with Inkwright’s own button: the notes say so, and forgetting removes what came from that chapter', () => {
  const { n, paths } = book();
  const gone = n.removeChapter(paths[2]);
  assert.equal(n.load('roadmap.json').nodes.find(x => x.id === 'ev-3').chapter, gone);
  assert.match(pipeline.nextInfo(n, 'auto').notes.join(' '), /1 entry is for chapters that are no longer in the book/);
  const p = forget.plan(n);
  assert.deepEqual([p.log, p.roadmap, p.untied, p.ledger, p.continuity, p.summaries, p.up], [1, 1, 1, 2, 1, 2, true]);
  forget.apply(n);
  const map = n.load('roadmap.json');
  assert.deepEqual(map.nodes.map(x => [x.id, x.chapter]), [['ev-1', paths[0]], ['ev-2', paths[1]], ['ev-4', paths[3]], ['ev-5', paths[4]], ['mine', null]]);
  assert.ok(!(gone in map.mapped));
  assert.deepEqual(map.ignored, ['a@4', 'b']);
});

test('the chapters after it move up, and so does what Inkwright keeps by number', () => {
  const { n, paths } = book();
  n.removeChapter(paths[2]); forget.apply(n);
  assert.deepEqual(n.load('chapter-log.json').map(e => [e.number, e.title]), [[1, 'C1'], [2, 'C2'], [3, 'C4'], [4, 'C5']]);
  const l = n.load('ledger.json');
  assert.deepEqual(l.perChapter.map(x => `${x.chapter} ${x.changes}`.trim()), ['Plan', 'Ch 1 c1', 'Ch 2 c2', 'Ch 3 c4', 'Ch 4 c5']);
  assert.deepEqual(l.items, [{ who: 'Mara', item: 'Map', chapter: 'Ch 3' }]); assert.deepEqual(l.current, { Mara: { Gold: 31 } });
  const c = n.load('inkwright/continuity.json');
  assert.deepEqual(c.days, { 2: 1, 3: 6 }); assert.deepEqual(c.issues, { 3: ['late'] }); assert.deepEqual(c.diffs, [{ id: 'd1', chapter: 1 }, { id: 'd4', chapter: 3 }]);
  assert.deepEqual(Object.entries(c.snapshots).map(([k, v]) => [k, v.mara.gold, v.mara.since]), [['1', 1, 1], ['2', 2, 2], ['3', 4, 3], ['4', 5, 4]]);
  assert.deepEqual(Object.keys(n.load('inkwright/memory.json').arcs), ['1'], 'an arc before it keeps its summary');
  assert.equal(forget.plan(n).log, 0);
});

test('the author’s own numbers move only when they say so', () => {
  const { n, paths } = book(), before = n.load('inkwright/factions.json');
  n.removeChapter(paths[2]);
  assert.equal(forget.plan(n).own, 2 + 2 + 6);   // two in the factions, two stops, six chapters of the outline
  const other = book(); other.n.removeChapter(other.paths[2]);
  forget.apply(n);
  assert.deepEqual(n.load('inkwright/factions.json'), before);
  assert.equal(n.load(outline.FILE).chapters.length, 8);
  forget.apply(other.n, { own: true });
  assert.deepEqual(other.n.load('inkwright/factions.json').relations, [{ a: 'x', b: 'y', fromChapter: 3, untilChapter: 4 }, { a: 'x', b: 'z', fromChapter: 1 }]);
  assert.deepEqual(other.n.load('inkwright/path.json').stops, [{ id: 's1', from: 1, to: 2 }, { id: 's2', from: 3 }]);
  const o = other.n.load(outline.FILE);
  assert.deepEqual(o.chapters.map(c => `${c.number} ${c.title}`), ['1 O1', '2 O2', '3 O4', '4 O5', '5 O6', '6 O7', '7 O8']);
  assert.deepEqual(o.arcs.map(a => [a.from, a.to]), [[1, 3], [4, 7]]); assert.equal(o.total, 7);
  assert.equal(pipeline.nextInfo(other.n, 'auto').card.title, 'O6', 'the next chapter to write is the next one of the outline');
});

test('a log that no longer says which number is which chapter: nothing in the middle is touched', () => {
  const { n, paths } = book();
  n.removeChapter(paths[2]);
  n.write('Chapters/06 - New.md', '# New\n\nText.');
  n.store('chapter-log.json', [...n.load('chapter-log.json'), { number: 5, path: 'Chapters/06 - New.md', title: 'New', summary: 'S' }]);
  const p = forget.plan(n);
  assert.equal(p.sure, false); assert.equal(p.up, false);
  forget.apply(n, { own: true });
  assert.equal(n.load('ledger.json').perChapter.length, 6);
  assert.deepEqual(n.load('chapter-log.json').map(e => e.number), [1, 2, 3, 4, 5], 'the log itself is right again');
  assert.equal(n.load('inkwright/path.json').stops[1].from, 4);
});

test('the ends of a stretch, and an arc that is gone altogether', () => {
  const s = renumber.shift([3, 4]);
  assert.deepEqual([1, 3, 4, 5, 9].map(s.at), [1, 0, 0, 3, 7]);
  assert.deepEqual([2, 3, 4, 5].map(s.from), [2, 3, 3, 3]);
  assert.deepEqual([2, 3, 4, 5].map(s.until), [2, 2, 2, 3]);
  const { n } = book();
  n.store(outline.FILE, { version: 2, total: 5, arcs: [{ name: 'A', from: 1, to: 1 }, { name: 'B', from: 2, to: 5 }], chapters: [] });
  assert.equal(renumber.own(n, [1]).files[outline.FILE].total, 4);
  assert.deepEqual(renumber.own(n, [1]).files[outline.FILE].arcs, [{ name: 'B', from: 1, to: 4 }]);
});

test('talks stay with their chapter when it is renamed or another one is deleted; talks kept by number are still there', () => {
  const { n, paths } = book(), say = t => [{ id: t, role: 'author', text: t }];
  n.store(talk.FILE, { version: 1, talks: { 'mara@4': say('old'), 'mara@0': say('before') } });   // as 1.19 kept them
  assert.equal(talk.thread(n, 'mara', 4)[0].text, 'old');
  const to = n.renameChapter(paths[3], 'The Pier');
  assert.equal(talk.thread(n, 'mara', 4)[0].text, 'old');
  n.removeChapter(paths[1]);
  assert.equal(talk.thread(n, 'mara', 3)[0].text, 'old'); assert.deepEqual(talk.thread(n, 'mara', 4), []);
  assert.equal(talk.thread(n, 'mara', 0)[0].text, 'before');
  assert.deepEqual(Object.keys(n.load(talk.FILE).talks).sort(), ['mara@0', `mara@${to}`].sort());
  talk.clear(n, 'mara', 3);
  assert.deepEqual(talk.thread(n, 'mara', 3), []);
});

test('a waiting merge, the agent’s review, the notes desk and the pictures follow a renamed chapter', () => {
  const { n, paths } = book(), from = paths[1];
  n.store('inkwright/merges.json', { [from]: { base: 'a' } });
  n.store('inkwright/agent-review.json', { id: 'r', changes: [{ id: '1', path: from }, { id: '2', path: 'Notes.md' }] });
  n.store('notes-desk.json', { notes: [], proposals: [{ id: 'p', file: from, text: 'x' }] });
  fs.mkdirSync(n.abs('Art/Moments'), { recursive: true });
  fs.writeFileSync(n.abs('Art/Moments/a.json'), JSON.stringify({ kind: 'moment', chapter: from, seed: 7 }));
  fs.writeFileSync(n.abs('Art/Moments/broken.json'), '{');
  const to = n.renameChapter(from, 'The Pier');
  assert.deepEqual(n.load('inkwright/merges.json'), { [to]: { base: 'a' } });
  assert.deepEqual(n.load('inkwright/agent-review.json').changes.map(c => c.path), [to, 'Notes.md']);
  assert.equal(n.load('notes-desk.json').proposals[0].file, to);
  assert.deepEqual(JSON.parse(fs.readFileSync(n.abs('Art/Moments/a.json'), 'utf8')), { kind: 'moment', chapter: to, seed: 7 });
});

test('no clip is made from the picture of an explicit chapter, also after the chapter was renamed', async () => {
  const { n, paths } = book(), video = require('../electron/comfy/video.cjs');
  n.store('inkwright/mature.json', { version: 1, files: { [paths[1]]: 'sexual' } });
  fs.mkdirSync(n.abs('Art/Moments'), { recursive: true });
  fs.writeFileSync(n.abs('Art/Moments/a.png'), 'x');
  fs.writeFileSync(n.abs('Art/Moments/a.json'), JSON.stringify({ kind: 'moment', chapter: paths[1] }));
  n.renameChapter(paths[1], 'Other');
  await assert.rejects(async () => video.source(n, 'Art/Moments/a.png'), /marked explicit/);
});
