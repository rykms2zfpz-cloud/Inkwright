// What changes in a section of the Story Bible over the story (ADR 171, step 6).
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const bm = require('../electron/core/bibleModules.cjs');
const ms = require('../electron/core/moduleState.cjs');
const continuity = require('../electron/core/continuity.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const dirs = [], FILE = 'Story Bible.md';
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const BIBLE = `# Bible

## 3. Characters

### Wren (19)
- **Role:** protagonist

### Tamsin
- **Role:** knight
- **Bottleneck:** fear of heights

## 17. Genre and trope notes

### Death flags and bad ends
- **Secret:** Bad end: The ball: she is accused
- **Secret:** Bad end: drowns at the old ferry when the winter ice breaks early
- **To fill:** Secret: Bad end: how could it end badly?
`;
function novel(chapters = 6, ...on) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-state-')); dirs.push(d);
  const n = createNovel(d, 'Lamps');
  for (let i = 1; i <= chapters; i++) n.write(`Chapters/${String(i).padStart(3, '0')} - C${i}.md`, `# C${i}\n\nText ${i}.`);
  n.write(FILE, BIBLE);
  for (const id of on.length ? on : ['known-world']) bm.set(n, bm.shipped(), `bible.${id}`, { on: true });
  return n;
}
const at = (n, chapter, label) => { const x = ms.stateAt(n, chapter).find(s => s.label === label); return x && [x.value, x.since]; };
const key = (n, label) => ms.followed(n).find(f => f.label === label).key;
const put = (n, label, to, chapter, status = 'approved') => {
  const s = continuity.load(n), d = { ...ms.change(s, ms.followed(n, s).find(f => f.label === label), chapter), to, status };
  s.diffs.push(d); continuity.save(n, s);
  return d.id;
};
const BALL = 'Bad end: The ball', KNOWS = 'Tamsin: Knows who the hero really is';

test('what is followed: every entry of a list, and the people it is about; the hero does not hide from the hero', () => {
  const n = novel();
  assert.deepEqual(ms.followed(n).map(f => [f.label, f.secret]), [[BALL, true], ['Bad end: drowns at the old ferry when the winter', true], [KNOWS, false]]);
  assert.deepEqual([at(n, 6, BALL), at(n, 6, KNOWS)], [['still possible', 0], ['no', 0]]);
  const none = novel(1); bm.set(none, bm.shipped(), 'bible.known-world', { on: false });
  assert.deepEqual(ms.stateAt(none), []);
});

test('the value of a chapter: approved out of order, nothing from later, nothing that waits', () => {
  const n = novel();
  const five = put(n, BALL, 'avoided', 5, 'pending'), two = put(n, BALL, 'put off', 2, 'pending'), four = put(n, BALL, 'happened', 4, 'pending');
  continuity.decideAndSync(n, five, 'approve');
  assert.deepEqual([at(n, 4, BALL), at(n, 5, BALL), at(n, undefined, BALL)], [['still possible', 0], ['avoided', 5], ['avoided', 5]]);
  continuity.decideAndSync(n, two, 'approve');
  assert.deepEqual([1, 2, 4, 5].map(c => at(n, c, BALL)[0]), ['still possible', 'put off', 'put off', 'avoided']);
  continuity.decideAndSync(n, four, 'reject');
  assert.deepEqual(at(n, 4, BALL), ['put off', 2]);
});

test('a secret never reaches the ledger, a person’s numbers or the checks of the numbers', () => {
  const n = novel();
  n.store('ledger.json', { current: { Tamsin: { Strength: 4 } }, perChapter: [], items: [] });
  for (const [label, to] of [[BALL, 'avoided'], [KNOWS, 'suspects']]) continuity.decideAndSync(n, put(n, label, to, 3, 'pending'), 'approve', { to });
  assert.deepEqual(n.load('ledger.json', null).current, { Tamsin: { Strength: 4 } });
  const s = continuity.load(n);
  assert.deepEqual(Object.values(s.entities).map(e => e.fields), [{ Strength: 4 }]);
  assert.deepEqual(continuity.validate(s, { chapter: 3, text: 'Text.' }), []);
  assert.deepEqual(at(n, 3, KNOWS), ['suspects', 3]);
});

test('a person the ledger learns about later keeps what was said before', () => {
  const n = novel();
  put(n, KNOWS, 'suspects', 2);
  const s = continuity.load(n); s.entities.tam = { id: 'tam', name: 'Tamsin', kind: 'character', aliases: ['Tam'], status: 'alive', fields: {} }; continuity.save(n, s);
  put(n, KNOWS, 'yes', 4);
  assert.deepEqual([at(n, 3, KNOWS), at(n, 4, KNOWS)], [['suspects', 2], ['yes', 4]]);
});

test('deleting a chapter moves what came after it, and drops what it did', () => {
  const n = novel(), list = () => n.chapterPaths();
  n.store('chapter-log.json', list().map((p, i) => ({ number: i + 1, path: p, title: `C${i + 1}` })));
  put(n, BALL, 'put off', 2); put(n, BALL, 'happened', 3); put(n, BALL, 'avoided', 5);
  fs.rmSync(n.abs(list()[2]));
  require('../electron/core/forget.cjs').apply(n);
  assert.deepEqual([3, 4].map(c => at(n, c, BALL)), [['put off', 2], ['avoided', 4]]);
  fs.rmSync(n.abs(list()[4])); fs.rmSync(n.abs(list()[3]));
  require('../electron/core/forget.cjs').apply(n);
  assert.deepEqual(at(n, undefined, BALL), ['put off', 2]);
});

test('by hand: the author’s word counts at once, and is checked', () => {
  const n = novel(6, 'known-world', 'cultivation');
  bm.set(n, bm.shipped(), 'bible.cultivation', { full: true });
  assert.deepEqual(at(n, 6, 'Tamsin: Bottleneck'), ['fear of heights', 0], 'a text starts as the Story Bible has it');
  ms.setByHand(n, { key: key(n, BALL), to: 'put off', chapter: 3 }); ms.setByHand(n, { key: key(n, BALL), to: 'avoided', chapter: 3 });
  ms.setByHand(n, { key: key(n, 'Wren: Realm'), to: 'Qi Condensation 3', chapter: 2 });
  assert.deepEqual([at(n, 3, BALL), at(n, 1, 'Wren: Realm'), at(n, 2, 'Wren: Realm')], [['avoided', 3], ['', 0], ['Qi Condensation 3', 2]]);
  assert.equal(continuity.load(n).diffs.length, 2, 'the same chapter is not said twice');
  assert.throws(() => ms.setByHand(n, { key: key(n, BALL), to: 'maybe', chapter: 3 }), /not one of the choices/);
  assert.throws(() => ms.setByHand(n, { key: key(n, BALL), to: 'avoided', chapter: 0 }), /chapter/);
  assert.throws(() => ms.setByHand(n, { key: 'gone||', to: 'avoided', chapter: 2 }), /not in your Story Bible/);
});
