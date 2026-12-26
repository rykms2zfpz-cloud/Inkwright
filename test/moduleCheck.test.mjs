// After a chapter: proposals for the followed lines, and planted mistakes (ADR 171, step 8). The model is a stub.
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const bm = require('../electron/core/bibleModules.cjs');
const ms = require('../electron/core/moduleState.cjs');
const mc = require('../electron/core/moduleCheck.cjs');
const continuity = require('../electron/core/continuity.cjs');
const facts = require('../electron/core/moduleFacts.cjs');
const guard = require('../electron/ai/guard.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const dirs = [], FILE = 'Story Bible.md';
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const BIBLE = `# Bible

## 2. World rules

### Pills, treasures and money
- **Money:** Spirit stones; a Foundation Pill costs thirty.

## 3. Characters

### Wren (19)
- **Role:** protagonist

### Tamsin
- **Role:** knight

### Oswin
- **Role:** baker

## 17. Genre and trope notes

### Death flags and bad ends
- **Secret:** Bad end: The ball: she is accused before the court
`;
const TEXT = 'Tamsin put down her cup. “You are not her,” she said. “You have not been her since spring.”\n\nThe pill cost four hundred stones. Nobody at the ball said a word against Wren.';
function novel(on = ['known-world', 'cultivation'], text = TEXT) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-check-')); dirs.push(d);
  const n = createNovel(d, 'Lamps');
  for (let i = 1; i <= 3; i++) n.write(`Chapters/00${i} - C${i}.md`, `# C${i}\n\n${i === 3 ? text : `Text ${i}.`}`);
  n.write(FILE, BIBLE);
  for (const id of on) bm.set(n, bm.shipped(), `bible.${id}`, { on: true });
  return n;
}
const rel = n => n.chapterPaths()[2];
/** A stub that finds the numbers of the lines in the prompt itself. */
const model = (say, calls = []) => ({ calls, complete: async o => {
  calls.push(o);
  const no = (letter, part) => { const m = o.prompt.split('\n').find(l => new RegExp(`^${letter}\\d+\\. `).test(l) && l.includes(part)); return m ? m.match(/^\w\d+/)[0] : `${letter}99`; };
  return { value: say(no) };
} });
const KNOWS = 'Tamsin: Knows who the hero really is', BALL = 'Bad end: The ball';
const good = no => ({ changes: [{ id: no('L', KNOWS), to: 'Yes', quote: '"You are not her," she said.' }, { id: no('L', BALL), to: 'avoided', quote: 'Nobody at the ball said a word against Wren' }],
  problems: [{ id: no('C', 'costs much more'), quote: 'The pill cost four hundred stones.', note: 'A pill cost thirty before.' }] });
const value = (n, label, ch = 3) => ms.stateAt(n, ch).find(s => s.label === label).value;

test('proposals wait for the author; a planted mistake is found; only a yes changes how things stand', async () => {
  const n = novel(), m = model(good), before = value(n, KNOWS), r = await mc.read(n, rel(n), m);
  assert.deepEqual(r.diffs.map(d => [d.to, d.status, d.chapter, d.evidenceFound]), [['yes', 'pending', 3, true], ['avoided', 'pending', 3, true]]);
  assert.deepEqual(r.problems.map(p => p.message), ['A pill cost thirty before.']);
  assert.equal(value(n, KNOWS), before, 'nothing counts before the yes');
  continuity.decideAndSync(n, r.diffs[0].id, 'approve'); continuity.decideAndSync(n, r.diffs[1].id, 'reject');
  assert.deepEqual([value(n, KNOWS), value(n, KNOWS, 2), value(n, BALL)], ['yes', 'no', 'still possible']);
});

test('the call gets the author’s facts and secrets, only the people of the chapter, and nothing about later chapters', async () => {
  const n = novel();
  ms.setByHand(n, { key: ms.followed(n).find(f => f.label === KNOWS).key, to: 'suspects', chapter: 2 });
  n.write('Chapters/004 - C4.md', '# C4\n\nLater.');
  ms.setByHand(n, { key: ms.followed(n).find(f => f.label === BALL).key, to: 'avoided', chapter: 4 });
  const p = mc.ask(n, 3, TEXT).prompt;
  assert.match(p, /Foundation Pill costs thirty/); assert.match(p, /accused before the court/); assert.match(p, /Tamsin: Knows who the hero really is: suspects; it can be: /);
  assert.ok(!/Oswin/.test(p)); assert.match(p, /Bad end: The ball: still possible/);
  assert.ok(!/accused/.test(JSON.stringify(facts.entries(n, 3).map(e => e.text))), 'the writer’s list stays without secrets');
});

test('what the model makes up is dropped: a quote that is not there, an unknown line, a wrong choice, no change', async () => {
  const n = novel(), r = await mc.read(n, rel(n), model(no => ({ changes: [
    { id: no('L', KNOWS), to: 'yes', quote: 'She knew it all along.' }, { id: 'L77', to: 'yes', quote: 'put down her cup' }, { id: no('L', KNOWS), to: 'perhaps', quote: 'put down her cup' },
    { id: no('L', BALL), to: 'still possible', quote: 'Nobody at the ball' }, null], problems: [{ id: 'C1', quote: 'not in the text', note: 'x' }, { id: 'C99', quote: 'put down her cup', note: 'x' }] })));
  assert.deepEqual([r.diffs, r.problems], [[], []]);
  for (const odd of [null, {}, [], 'x']) assert.deepEqual(await mc.read(n, rel(n), { ...model(() => odd), again: true }), { diffs: [], problems: [] });
});

test('what small models really answer: other quotation marks, "no change" for every line, a made-up value, one sentence for two people', async () => {
  const text = 'Oswin baked. For six days Tamsin sat in the cave. “Foundation Establishment,” old Hu said. Wren swept the shop.\n\n“It’s over,” she thought.', n = novel(undefined, text);
  const realm = who => `${who}: Realm`, line = (no, label, quote, to, chapter = 'shows it clearly') => ({ id: no('L', label), quote, chapter, to });
  const r = await mc.read(n, rel(n), model(no => ({ problems: [], changes: [
    line(no, BALL, "'It's over,' she thought.", 'avoided'), line(no, KNOWS, 'Tamsin sat in the cave', 'suspects', 'no change'), line(no, realm('Wren'), 'Wren swept the shop', 'low, mundane'),
    line(no, realm('Oswin'), 'Foundation Establishment', 'Foundation Establishment'), line(no, realm('Tamsin'), 'Foundation Establishment', 'Foundation Establishment')] })));
  assert.deepEqual(r.diffs.map(d => [d.about || d.newEntity, d.to]), [['The ball', 'avoided'], ['Tamsin', 'Foundation Establishment']]);
  assert.equal(continuity.load(n).diffs.length, 2);
});

test('short answers count too: a number, a letter', async () => {
  const text = 'The core counted: 120 points, no more. The list on the door said it plainly: Tamsin, rank B.', n = novel(['dungeon', 'academy'], text);
  const r = await mc.read(n, rel(n), model(no => ({ problems: [], changes: [{ id: no('L', 'Points now'), quote: '120 points, no more', chapter: 'says it outright', to: '120' }, { id: no('L', 'Tamsin: Rank at school'), quote: 'Tamsin, rank B', chapter: 'says it outright', to: 'B' },
    { id: no('L', 'Wren: Rank at school'), quote: 'Tamsin, rank B', chapter: 'says it outright', to: 'E' }] })));
  assert.deepEqual(r.diffs.map(d => d.to), ['120', 'B']);
});

test('one text is read once; read again, open proposals are replaced and decisions stay', async () => {
  const n = novel(), m = model(good), r = await mc.read(n, rel(n), m);
  assert.equal(await mc.read(n, rel(n), m), null);
  assert.equal(m.calls.length, 1);
  continuity.decideAndSync(n, r.diffs[1].id, 'reject'); mc.fine(n, 3, r.problems[0].id);
  assert.deepEqual(mc.open(continuity.load(n), 3), []);
  const again = await mc.read(n, rel(n), { ...m, again: true }), s = continuity.load(n);
  assert.deepEqual([again.diffs.map(d => d.to), again.problems], [['yes'], []], 'the rejected change and the note that is fine do not come back');
  assert.equal(s.diffs.filter(d => d.status === 'pending').length, 1);
  assert.equal(value(n, KNOWS), 'no');
});

test('nothing on: no call. An explicit chapter is read on this PC, and none of its words travel on in a value', async () => {
  const none = model(good), n0 = novel([]);
  assert.equal(await mc.read(n0, rel(n0), none), null);
  assert.equal(none.calls.length, 0);
  const words = 'the lamp went out and they lay down beside each other until the bells rang twice', n = novel(['known-world', 'cultivation'], `${TEXT}\n\n${words}`);
  for (const [id, f] of [['bible.cultivation', { full: true }]]) bm.set(n, bm.shipped(), id, f);
  guard.setLevel(n, rel(n), 'sexual');
  const m = model(no => ({ changes: [{ id: no('L', 'Tamsin: Bottleneck'), to: words, quote: 'put down her cup' }], problems: [] }));
  assert.deepEqual((await mc.read(n, rel(n), m)).diffs, []);
  assert.equal(m.calls[0].via, 'local');
  assert.deepEqual(m.calls[0].guard, { purpose: 'sections.check', sceneIds: [rel(n)] });
});

test('what the Continuity box shows: names, choices, who waits, and the notes of each chapter', async () => {
  const n = novel(); await mc.read(n, rel(n), model(good));
  const v = mc.view(n);
  assert.deepEqual(v.pending.map(p => [p.label, !!p.options]), [[KNOWS, true], [BALL, true]]);
  assert.deepEqual(v.problems.map(p => [p.chapter, p.message]), [[3, 'A pill cost thirty before.']]);
  assert.ok(v.on && v.rows.find(x => x.label === BALL).secret);
  bm.set(n, bm.shipped(), 'bible.known-world', { on: false });
  assert.deepEqual(mc.view(n).pending.map(p => p.label), [KNOWS, BALL], 'switched off meanwhile: still a readable name');
  assert.deepEqual(mc.view(novel([])), { on: false, rows: [], pending: [], problems: [] });
});

test('forgetting and moving chapters take the notes along', () => {
  const s = { ...continuity.empty(), sections: { 2: ['a'], 3: ['b'] }, read: { 2: 'x', 3: 'y' } };
  const r = require('../electron/core/renumber.cjs').continuity(s, [2]);
  assert.deepEqual([r.sections, r.read], [{ 2: ['b'] }, { 2: 'y' }]);
});

test('Write next: the finished chapter is checked; a failing check costs the check, never the chapter', async () => {
  const llm = require('../electron/ai/llm.cjs'), pipeline = require('../electron/core/pipeline.cjs'), real = llm.complete, n = novel(), purposes = [];
  n.saveSettings({ chapterMin: 100, chapterMax: 3000, revise: false });
  const prose = `${TEXT}\n\n${'She counted the lamps along the river and thought about bread. '.repeat(40)}`;
  let fail = false;
  llm.complete = async o => {
    purposes.push(o.guard.purpose);
    if (o.guard.purpose === 'sections.check') { if (fail) throw new Error('no answer'); return model(good).complete(o); }
    if (o.schema?.properties.scenes) return { value: { title: 'Cup', ending_type: 'question', scenes: [{ summary: 'Talk', words: 400, break_before: false }], system_windows: [], canon_risks: [] } };
    return { value: o.schema ? { summary: 'They talk.', ending_type: 'question', new_names: [], plants_payoffs: [], open_threads: '', ledger: [], events: [], flags: [], canon_additions: [], interlude_next: false } : prose };
  };
  try {
    const job = () => ({ signal: new AbortController().signal, say() {}, setStage() {}, token() {}, result: null });
    const r = await pipeline.writeChapter(n, job(), {});
    assert.deepEqual(r.sections, { changes: 2, problems: 1 });
    assert.ok(r.warnings.some(w => /A pill cost thirty/.test(w)));
    assert.deepEqual(continuity.load(n).diffs.filter(d => d.fieldId).map(d => [d.chapter, d.status]), [[4, 'pending'], [4, 'pending']]);
    assert.ok(!/accused/.test(JSON.stringify(pipeline.chapterLog(n))) && !/accused|avoided/.test(n.exists('Progression Ledger.md') ? n.read('Progression Ledger.md') : ''));
    fail = true;
    const again = await pipeline.writeChapter(n, job(), {});
    assert.ok(n.exists(again.file) && again.warnings.some(w => /was not checked against your genre sections/.test(w)));
    assert.equal(continuity.load(n).read['5'], undefined, 'it can be read later');
  } finally { llm.complete = real; }
  assert.equal(purposes.filter(p => p === 'sections.check').length, 2);
});
