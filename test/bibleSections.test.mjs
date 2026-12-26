// The Story Bible's sections for the genre (ADR 171, step 4): blocks of questions, answers that stay, secrets that stay secret.
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const bible = require('../electron/builders/storyBible.cjs');
const rest = require('../electron/builders/bibleRest.cjs');
const { heroOf } = require('../electron/builders/bibleSections.cjs');
const bm = require('../electron/core/bibleModules.cjs');
const sheets = require('../electron/builders/sheets.cjs');
const planner = require('../electron/core/planner.cjs');
const canon = require('../electron/core/canon.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();

const dirs = [], FILE = 'Story Bible.md';
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const temp = (...on) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-sections-')); dirs.push(d);
  const n = createNovel(d, 'Lamps');
  for (const id of on) bm.set(n, bm.shipped(), `bible.${id}`, { on: true });
  return n;
};
const look = n => bible.preview(n, lib, planner.blank);
const run = (n, on = () => true) => { const p = look(n); return bible.apply(n, lib, { stamp: p.stamp, take: Object.fromEntries(p.blocks.map(b => [b.key, b.changes.map((c, i) => i).filter(i => on(b, b.changes[i]))])) }, planner.blank); };
const block = (n, key) => look(n).blocks.find(b => b.key === key);
const person = (n, id, more = {}) => sheets.save(n, { id, name: id[0].toUpperCase() + id.slice(1), ancestry: [{ race: 'human', share: 1 }], ...more }, lib).sheet;
const gap = (n, title, label) => bible.gaps(n).find(g => g.title === title && g.label === label);

test('without a module nothing changes; with one its basics are offered in the section they belong to', () => {
  const n = temp();
  assert.deepEqual(look(n).blocks, []);
  bm.set(n, bm.shipped(), 'bible.known-world', { on: true });
  assert.deepEqual(look(n).blocks.map(b => [b.key, b.section, b.state]), [['module:known.source', 17, 'new'], ['module:known.plot', 8, 'new'], ['module:known.flags', 17, 'new']]);
  assert.equal(n.exists(FILE), false, 'a tick writes nothing');
  const waiting = () => bm.list(n, bm.shipped(), {}).filter(m => m.waiting).map(m => m.id);
  n.write(FILE, '# Story Bible\n');
  assert.deepEqual(waiting(), ['bible.known-world'], 'the Plan page reminds of it');
  fs.rmSync(n.abs(FILE));
  run(n);
  assert.deepEqual(waiting(), []);
  const t = n.read(FILE);
  assert.match(t, /## 8\. Timeline[\s\S]*### Plot of the original\n- \*\*To fill:\*\* Secret: Event in the original: [^\n]*\?\n[\s\S]*## 9\. /);
  assert.match(t, /## 16\. [\s\S]*\n## 17\. Genre and trope notes\n\n### The original story\n- \*\*To fill:\*\* What it was: [^\n]*\?\n/);
  assert.ok(look(n).blocks.every(b => b.state === 'same'), 'a second export has nothing to do');
  bm.set(n, bm.shipped(), 'bible.known-world', { full: true });
  assert.deepEqual(look(n).blocks.filter(b => b.state === 'new').map(b => b.title), ['What the hero has changed', 'Rules of the game that still hold']);
});

test('answers: a secret becomes a secret line, a list takes several, and an export never asks for them again', () => {
  const n = temp('known-world');
  run(n);
  const flag = () => gap(n, 'Death flags and bad ends', 'Bad end');
  assert.deepEqual([flag().secret, flag().more, gap(n, 'The original story', 'What it was').secret], [true, true, undefined]);
  bible.fill(n, flag(), 'The ball: BADEND1', true);
  bible.fill(n, flag(), 'The ferry: BADEND2');
  bible.fill(n, gap(n, 'The original story', 'What it was'), 'An otome game: SEEN1');
  const t = n.read(FILE);
  assert.match(t, /### Death flags and bad ends\n- \*\*Secret:\*\* Bad end: The ball: BADEND1\n- \*\*Secret:\*\* Bad end: The ferry: BADEND2\n/);
  assert.equal(flag(), undefined);
  assert.ok(look(n).blocks.every(b => b.state === 'same'));
  const writer = canon.known(t), planning = canon.known(t, { secrets: true });
  assert.ok(!/BADEND|To fill/.test(writer) && writer.includes('SEEN1') && /BADEND1[\s\S]*BADEND2/.test(planning));
});

test('people: the hero and the others are asked different things, also those only the Story Bible knows', () => {
  const n = temp('known-world');
  person(n, 'wren', { role: 'protagonist' }); person(n, 'tamsin', { role: 'the hero’s rival' });
  n.write(FILE, '# Bible\n\n## 3. Characters — main cast\n\n### Odo (52)\n- **Role:** innkeeper\n\n### <Name>\n- **Role:**\n\n### Ghost (resting since chapter 2)\n- **Role:** dead\n');
  const lines = key => block(n, key)?.changes.flatMap(c => c.add).join('\n') || '';
  assert.match(lines('character:wren'), /The body's former owner/); assert.doesNotMatch(lines('character:wren'), /Fate in the original/);
  assert.match(lines('character:tamsin'), /Secret: Fate in the original/); assert.doesNotMatch(lines('character:tamsin'), /former owner|Knows who the hero really is/, 'a pure state is never asked for in the bible');
  assert.deepEqual(look(n).blocks.filter(b => b.key.startsWith('person:')).map(b => [b.title, b.state]), [['Odo (52)', 'changed']]);
  run(n);
  assert.match(n.read(FILE), /### Odo \(52\)\n- \*\*Role:\*\* innkeeper\n- \*\*To fill:\*\* Secret: Fate in the original: /);
  bible.fill(n, gap(n, 'Odo (52)', 'Fate in the original'), 'Burns with the inn.');
  assert.ok(look(n).blocks.every(b => b.state === 'same'));
  person(n, 'odo');   // a sheet later takes over the same block
  assert.ok(look(n).blocks.every(b => !['gone', 'new'].includes(b.state)));
  run(n);
  assert.equal(n.read(FILE).match(/Fate in the original: Burns/g).length, 1);
  assert.equal(n.read(FILE).match(/^### Odo/gm).length, 1);
});

test('nobody knows who the hero is: questions that depend on it wait, and the export says so', () => {
  const n = temp('known-world');
  person(n, 'wren'); person(n, 'tamsin', { role: 'mentor' });
  assert.equal(look(n).noHero, true);
  assert.doesNotMatch(JSON.stringify(look(n).blocks.filter(b => b.key.startsWith('character:'))), /former owner|Fate in/);
  const who = (role, name = 'X') => heroOf(n, [{ name, role }])?.name;
  assert.deepEqual(['Protagonist, a clerk', 'the main character', 'Heroine', 'MC'].map(r => who(r)), ['X', 'X', 'X', 'X']);
  assert.deepEqual(['the hero’s rival', 'Protagonist\'s sister', 'heroic knight', 'lead of the guild', ''].map(r => who(r)), [undefined, undefined, undefined, undefined, undefined]);
  n.store('setup.json', { lists: { characters: [{ name: 'Wren', fields: {} }] } });
  assert.equal(look(n).noHero, false, 'the plan’s first person');
});

test('off and on again gives back every line, and nothing that rests reaches an AI or is asked for', () => {
  const n = temp('known-world', 'cultivation'), off = (id, on = false) => rest.change(n, bm.shipped(), `bible.${id}`, { on });
  rest.change(n, bm.shipped(), 'bible.cultivation', { full: true });
  person(n, 'wren', { role: 'protagonist' }); person(n, 'tamsin');
  run(n);
  bible.fill(n, gap(n, 'Wren', 'The body\'s former owner'), 'A clerk: ASLEEP1');
  bible.fill(n, gap(n, 'Tamsin', 'Fate in the original'), 'Drowns: ASLEEP2');
  bible.fill(n, gap(n, 'Death flags and bad ends', 'Bad end'), 'The ball: ASLEEP3');
  n.write(FILE, n.read(FILE).replace('ASLEEP2', 'ASLEEP2\n  - ASLEEP4 below it').replace('### Tamsin', '### Tamsin\n- SEEN1 my own line'));
  const before = n.read(FILE);
  off('known-world');
  const t = n.read(FILE);
  assert.match(t, /### Death flags and bad ends \(resting\)\n/); assert.match(t, /\n\n#### Inside a story the hero knows \(resting\)\n- \*\*Secret:\*\* Fate in the original: Drowns: ASLEEP2\n {2}- ASLEEP4 below it\n/);
  assert.ok(!/ASLEEP/.test(canon.known(t, { secrets: true })) && canon.known(t).includes('SEEN1'));
  assert.ok(!bible.gaps(n).some(g => /original/i.test(g.title + g.label)));
  assert.ok(bible.gaps(n).some(g => g.label === 'Bottleneck'), 'the other module stays awake');
  assert.deepEqual(bm.used(n).map(x => [x.id, x.status]).sort(), [['bible.cultivation', 'active'], ['bible.known-world', 'resting']]);
  assert.ok(look(n).blocks.every(b => b.state === 'same'), 'an export has nothing to do');
  person(n, 'tamsin', { age: 40 }); run(n);
  assert.match(n.read(FILE).split('### Tamsin')[1].split('####')[0], /birthday:\*\* 40/, 'what an export adds later does not fall asleep');
  off('cultivation'); off('known-world', true); off('cultivation', true);
  const sorted = x => x.split('\n').filter(l => l && !/birthday/.test(l)).sort();
  assert.deepEqual(sorted(n.read(FILE)), sorted(before));
  assert.ok(!/resting/.test(n.read(FILE)));
});

test('off and on without anything between gives back the file byte for byte, also with chapters', () => {
  const n = temp('known-world', 'cultivation');
  for (const i of [1, 2, 3]) n.write(`Chapters/${i} - C${i}.md`, `# C${i}\n\nText.`);
  person(n, 'wren', { role: 'protagonist' }); person(n, 'tamsin'); run(n);
  bible.fill(n, gap(n, 'Tamsin', 'Fate in the original'), 'Drowns.');
  const before = n.read(FILE), change = (id, on) => rest.change(n, bm.shipped(), `bible.${id}`, { on });
  change('cultivation', false);
  assert.match(n.read(FILE), /\(resting since chapter 3\)/);
  assert.equal(bm.list(n, bm.shipped(), {}).find(m => m.id === 'bible.cultivation').since, 3);
  change('cultivation', true);
  assert.equal(n.read(FILE), before);
  assert.ok(n.versions().some(v => /Put to rest: Cultivation/.test(v.summary || JSON.stringify(v))), 'both steps are in History');
});

test('a module that never reached the Story Bible is simply gone; a newer one says that it asks more', () => {
  const n = temp('known-world');
  rest.change(n, bm.shipped(), 'bible.known-world', { on: false });
  assert.deepEqual(bm.used(n), []);
  rest.change(n, bm.shipped(), 'bible.known-world', { on: true });
  const newer = () => bm.list(n, bm.shipped(), {}).find(m => m.id === 'bible.known-world').newer;
  n.store(bm.STORE, { schemaVersion: 1, modules: [{ id: 'bible.known-world', version: 0, status: 'active', since: 0 }] });
  assert.equal(newer(), true);
  run(n);
  assert.equal(newer(), false);
});

test('the planning session keeps the sections when it writes the Story Bible again', () => {
  const n = temp('known-world'), s = planner.fresh('Lamps');
  planner.writeDocs(n, s);
  run(n);
  bible.fill(n, gap(n, 'Death flags and bad ends', 'Bad end'), 'The ball.');
  s.values = { ...s.values, 'core.premise': 'A clerk wakes up in a game.' };
  planner.writeDocs(n, s);
  const t = n.read(FILE);
  assert.ok(t.includes('A clerk wakes up in a game.') && /## 17\. Genre and trope notes[\s\S]*Bad end: The ball\./.test(t));
});

test('own sections: made, asked for, changed, put to rest and deleted, and the author’s text stays', () => {
  const n = temp(), lib2 = bm.shipped();
  const id = bm.saveOwn(n, lib2, { title: 'Moods: of the *city*', lines: [{ label: 'Mood', ask: 'how does it feel', about: 'section' }, { label: 'Who owns it', about: 'section', secret: true }, { label: 'Favourite street', about: 'others', tracked: true }] });
  assert.equal(id, 'mine.moods-of-the-city');
  const row = () => bm.list(n, lib2, {}).find(m => m.id === id);
  assert.deepEqual([row().title, row().on, row().mine.lines.map(l => [l.label, l.about, l.secret])], ['Moods of the city', false, [['Mood', 'section', false], ['Who owns it', 'section', true], ['Favourite street', 'others', false]]]);
  rest.change(n, lib2, id, { on: true });
  person(n, 'wren', { role: 'protagonist' }); person(n, 'tamsin');
  run(n);
  const t = n.read(FILE);
  assert.match(t, /### Moods of the city\n- \*\*To fill:\*\* Mood: how does it feel\?\n- \*\*To fill:\*\* Secret: Who owns it: what should [^\n]*\?\n/);
  assert.equal(t.match(/Favourite street/g).length, 1);
  bible.fill(n, gap(n, 'Moods of the city', 'Mood'), 'Tired.');
  const mine = row().mine;
  assert.equal(bm.saveOwn(n, lib2, { id, title: mine.title, lines: [...mine.lines, { label: 'Smell', ask: 'what does it smell of?', about: 'section' }] }), id);
  assert.equal(row().newer, true);
  run(n);
  assert.match(n.read(FILE), /Mood:\*\* Tired\.[\s\S]*Smell: what does it smell of\?/); assert.equal(row().newer, false);
  assert.throws(() => bm.removeOwn(n, id), /Untick/);
  rest.change(n, lib2, id, { on: false });
  assert.match(n.read(FILE), /### Moods of the city \(resting\)\n- \*\*Mood:\*\* Tired\./);
  bm.removeOwn(n, id);
  assert.equal(row(), undefined); assert.ok(n.read(FILE).includes('Tired.') && look(n).blocks.every(b => b.state === 'same'));
});

test('own sections: what can’t work is refused in plain words, and other novels are not touched', () => {
  const n = temp(), save = (title, ...lines) => bm.saveOwn(n, bm.shipped(), { title, lines: lines.map(l => ({ about: 'section', ...l })) });
  assert.throws(() => save('', { label: 'A line' }), /name/);
  assert.throws(() => save('Moods'), /at least one line/);
  assert.throws(() => save('Moods', { label: 'Mood' }, { label: 'mood' }), /Two lines/);
  assert.throws(() => save('Death flags and bad ends', { label: 'Mood' }), /already/);
  assert.throws(() => save('Moods', { label: 'Need', about: 'all' }), /already/);
  assert.throws(() => save('Moods', { label: 'Fate in the original', about: 'hero' }), /already/);
  save('Moods', { label: 'Mood' });
  assert.throws(() => save('moods', { label: 'Mood' }), /already/);
  assert.equal(save('Moods!', { label: 'Mood' }), 'mine.moods-2');
  assert.ok(!bm.list(temp(), bm.shipped(), {}).some(m => m.mine));
  n.store(bm.STORE, { ...n.load(bm.STORE, null), own: [{ id: 'mine.from-later', what: 1 }, ...n.load(bm.STORE, null).own] });
  save('Weather', { label: 'Rain' });
  assert.ok(n.load(bm.STORE, null).own.some(m => m.id === 'mine.from-later'));
});
