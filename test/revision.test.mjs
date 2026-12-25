// Revision passes (ADR 117): what each question points at, and ticks that follow the chapters.
import { test, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const R = require('../electron/core/revision.cjs');

let n;
const put = (i, text) => n.write(`Chapters/${String(i).padStart(2, '0')} Day ${i}.md`, `# Day ${i}\n\n${text}\n`, 'edit', '');
const rel = i => n.chapterPaths()[i - 1];
const says = (pass, i) => R.look(n, pass, rel(i)).findings.map(f => f.message);
beforeEach(() => { n = require('../electron/core/novel.cjs').createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-rev-'))); });

test('paragraphs are the story only, with their place in the file', () => {
  const t = '---\na: b\n---\n# One\n\nFirst.\n\n* * *\n\n```stat-status\nLevel: 3\n```\n> [Quest]\n\nLast one.\n';
  assert.deepEqual(R.paragraphs(t).map(p => p.text), ['First.', 'Last one.']);
  assert.equal(t.slice(R.paragraphs(t)[1].at).startsWith('Last one.'), true);
});

test('openings: waking up, weather, and the same start twice', () => {
  put(1, 'Mara woke before the bell.\n\nMore.'); put(2, 'Rain fell on the quay.'); put(3, 'The morning was grey.'); put(4, '“Get up,” Tom said.'); put(5, 'Mara counted. She woke nobody.'); put(6, 'Mara ran.');
  assert.match(says('openings', 1)[0], /waking up/);
  assert.match(says('openings', 2)[0], /weather/);
  assert.equal(says('openings', 3).some(m => m.includes('same way as chapter 2')), true);
  assert.deepEqual(says('openings', 4), []);
  assert.deepEqual(says('openings', 5), [], 'only the first sentence counts');
  assert.deepEqual(says('openings', 6), ['The first word is the same as in chapter 5.']);
  assert.equal(R.look(n, 'openings', rel(1)).excerpt.text, 'Mara woke before the bell.\n\nMore.');
});

test('endings: sleep, a long last paragraph, the same end three times', () => {
  put(1, 'She closed her eyes.'); put(2, `${'word '.repeat(80)}end.`); put(3, 'Who had the key?'); put(4, 'Was it Tom?'); put(5, 'Or was it her?');
  assert.match(says('endings', 1)[0], /falling asleep/);
  assert.match(says('endings', 2)[0], /81 words/);
  assert.deepEqual(says('endings', 4), []);
  assert.deepEqual(says('endings', 5), ['Ends with a question, like chapter 3 and chapter 4.']);
});

test('dialogue: a long run without a sign of who speaks; a tag or a beat breaks it', () => {
  const eight = Array.from({ length: 8 }, (_, i) => `“Line ${i}.”`);
  put(1, eight.join('\n\n')); put(2, [...eight.slice(0, 4), '“No,” Mara said.', ...eight.slice(4)].join('\n\n'));
  assert.match(says('dialogue', 1)[0], /^8 lines of talk/);
  assert.equal(says('dialogue', 2).some(m => m.includes('in a row')), false);
});

test('repeats: a habit over several chapters is found with its place; names are none', () => {
  for (let i = 1; i <= 6; i++) put(i, `Tom Harrow Finch came in. She let out a breath. ${i === 2 ? 'Nothing else.' : ''} Door ${i} was shut.`);
  const f = R.look(n, 'repeats', rel(2)).findings.filter(x => x.message.startsWith('A habit'));
  assert.ok(f.some(x => x.quote.toLowerCase().includes('out a breath')), JSON.stringify(f));
  assert.match(f[0].message, /6 times in 6 chapters/);
  assert.equal(f.some(x => /tom|harrow/i.test(x.quote)), false);
  assert.match(f[0].line, /^Tom Harrow Finch came in/);
});

test('pace, showing, names and polish use the checks the app has, and lead to the right line', () => {
  for (let i = 1; i <= 6; i++) put(i, 'A plain line. '.repeat(i === 3 ? 100 : 20));
  assert.match(says('pace', 3)[0], /Your chapters usually have about/);
  put(4, 'She came in.\n\nShe felt the cold. The the door.\n\nShe came in.');
  const f = R.look(n, 'polish', rel(4)).findings[0];
  assert.deepEqual([f.quote.toLowerCase(), f.line, f.nth, f.check], ['the the', 'She felt the cold. The the door.', 0, 'repeated-word']);
  assert.deepEqual([f.before, f.after], ['She felt the cold. ', ' door.']);
  assert.ok(says('showing', 4).length >= 1);
  n.store('setup.json', { lists: { characters: [{ name: 'Marabel' }] } });
  put(5, 'Then Marabell came.');
  assert.match(says('names', 5)[0] || '', /[Dd]id you mean “Marabel”/);
});

test('promises: what the reader still waits for at the end of a chapter, whatever the question', () => {
  for (let i = 1; i <= 5; i++) put(i, 'Words.');
  const node = (id, title, chapter, kind = 'event', more = {}) => ({ id, kind, title, chapter: rel(chapter), status: 'open', ...more });
  n.store('roadmap.json', { version: 1, nodes: [node('key', 'The key', 1, 'thread'), node('debt', 'The debt', 2, 'thread'), node('old', 'Given up', 1, 'thread', { status: 'abandoned' }), node('e3', 'She tries it', 3), node('e4', 'The door opens', 4)],
    links: [{ id: 'a', from: 'e3', to: 'key', kind: 'touches' }, { id: 'b', from: 'key', to: 'e4', kind: 'paysOff' }] });
  n.store('inkwright/outline.json', { version: 2, total: 7, chapters: [{ number: 7, title: 'T', happens: ['Come back to “The debt”'] }] });
  const at = i => R.look(n, 'openings', rel(i)).promises.map(p => [p.title, p.from, p.last, p.next?.number ?? null, p.pays]);
  assert.deepEqual(at(1), [['The key', 1, 1, 3, 4]]);
  assert.deepEqual(at(3), [['The debt', 2, 2, 7, null], ['The key', 1, 3, 4, 4]]);
  assert.deepEqual(at(4), [['The debt', 2, 2, 7, null]], 'paid off in this chapter: no longer open');
  assert.deepEqual(at(5), [['The debt', 2, 2, 7, null]]);
});

test('threads: what a chapter sets up and whether it ever returns', () => {
  for (let i = 1; i <= 4; i++) put(i, 'Text.');
  n.store('roadmap.json', { nodes: [{ id: 't', kind: 'thread', title: 'The key', status: 'open' }, { id: 'a', kind: 'event', title: 'Gone', chapter: rel(1) }, { id: 'b', kind: 'event', title: 'Lock', chapter: rel(3) }], links: [{ id: 'x', from: 'a', to: 't', kind: 'plants' }, { id: 'y', from: 'b', to: 't', kind: 'plants' }] });
  assert.deepEqual(says('threads', 1), ['“The key” is set up here. Next time: chapter 3.']);
  assert.deepEqual(says('threads', 3), ['“The key” comes up here. It never comes back after this.']);
  assert.deepEqual(says('threads', 2), []);
});

test('ticks: kept per question, marked when the chapter changes, following a rename, gone with a deletion', () => {
  for (let i = 1; i <= 3; i++) put(i, `Text ${i}.`);
  assert.deepEqual(R.state(n).chapters.map(c => c.state), ['open', 'open', 'open']);
  R.tick(n, 'openings', rel(1), true);
  let s = R.tick(n, 'openings', rel(2), true);
  assert.deepEqual([s.pass, s.passes.find(p => p.id === 'openings').done, s.passes.find(p => p.id === 'endings').done], ['openings', 2, 0]);
  put(2, 'Other text.');
  assert.deepEqual(R.state(n).chapters.map(c => c.state), ['done', 'changed', 'open'], 'the last question is remembered');
  n.movePathEverywhere(rel(1), 'Chapters/00 New.md');
  assert.ok(n.load(R.FILE).done.openings['Chapters/00 New.md']);
  n.movePathEverywhere(rel(2), 'Reference Material/Deleted/x.md', { deleted: true });
  assert.equal(Object.keys(n.load(R.FILE).done.openings).length, 1);
  s = R.restart(n, 'openings');
  assert.equal(s.passes.find(p => p.id === 'openings').done, 0);
  assert.throws(() => R.tick(n, 'nothing', rel(1), true), /no longer there/);
});

test('a question of one’s own can be ticked like the others and removed', () => {
  put(1, 'Text.');
  const s = R.own(n, { question: '  Is Tom   funny? ' }), mine = s.passes.at(-1);
  assert.deepEqual([mine.question, s.pass], ['Is Tom funny?', mine.id]);
  R.tick(n, mine.id, rel(1), true);
  assert.deepEqual(R.look(n, mine.id, rel(1)).findings, []);
  assert.equal(R.own(n, { remove: mine.id }).pass, 'threads');
  assert.equal(n.load(R.FILE).done[mine.id], undefined);
  assert.throws(() => R.own(n, { question: ' ' }), /Write the question/);
});

test('habits of a hundred long chapters are counted quickly', () => {
  const v = 'river stone lantern carried whisper market bridge shadow copper morning gather hollow winter silent broken candle'.split(' ');
  let seed = 7; const next = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return v[seed % v.length]; };
  const texts = Array.from({ length: 100 }, () => Array.from({ length: 250 }, () => `${next()} ${next()} ${next()} ${next()} ${next()} ${next()} ${next()} ${next()}.`).join(' '));
  const t0 = performance.now(); R.habits(texts);
  assert.ok(performance.now() - t0 < 3000);
});

test('lines between two scene breaks written as --- are story, only a block at the very start of the file is not', () => {
  const text = 'He suddenly stopped.';
  for (const end of ['\n', '\r\n']) {
    const t = ['---', 'status: draft', '---', '# One', '', text, '', '---', '', text, '', '---', '', text, ''].join(end);
    assert.equal(R.paragraphs(t).filter(p => p.text === text).length, 3);
    assert.ok(!R.paragraphs(t).some(p => p.text.includes('draft')));
  }
  assert.deepEqual(R.paragraphs('---\n\nThe first scene.\n\n---\n\nThe second.\n').map(p => p.text), ['The first scene.', 'The second.'], 'a chapter may begin with a scene break');
});

test('looking at another question changes no file, so a tick or a removed question can still be undone', () => {
  const { Undo } = require('../electron/core/undo.cjs'), u = new Undo(); put(1, 'Text.'); const one = rel(1);
  const step = (name, args, make) => { const kept = u.start(n, name, args); make(); return kept(); };
  step('revision.tick', ['threads', one, true], () => R.tick(n, 'threads', one, true));
  assert.equal(R.state(n, 'pace').pass, 'pace'); assert.equal(R.state(n).pass, 'pace', 'the page comes back to it');
  u.go(n, { page: 'revise' });
  assert.equal(R.state(n, 'threads').chapters[0].state, 'open');
});
