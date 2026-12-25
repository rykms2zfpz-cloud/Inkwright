// The numbers of the story: what a chapter adds, and what the author approves, corrects or refuses afterwards.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { createNovel } = require('../electron/core/novel.cjs');
const { amount, plus } = require('../electron/core/amount.cjs');
const ct = require('../electron/core/continuity.cjs'), roadmap = require('../electron/core/roadmap.cjs'), sheets = require('../electron/builders/sheets.cjs');

/** Chapters written before anything is approved: the ledger takes each change, as pipeline.save does. */
function story(start, changes, field = 'Strength', n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-ledger-')))) {
  n.store('ledger.json', { current: { Mara: start === undefined ? {} : { [field]: start } }, perChapter: [], items: [] });
  ct.save(n, ct.load(n));
  changes.forEach((c, i) => {
    const l = n.load('ledger.json', null), set = typeof c === 'string';
    l.current.Mara[field] = set ? c : plus(l.current.Mara[field], c);
    l.perChapter.push({ chapter: `Ch ${i + 1}`, changes: `Mara ${field} ${set ? `→ ${c}` : `${c > 0 ? '+' : ''}${c}`}`, note: '' });
    n.store('ledger.json', l);
    ct.afterChapter(n, { number: i + 1, text: 'x', reported: [{ who: 'Mara', field, ...(set ? { to: c } : { change: c }) }] });
  });
  const diffs = () => ct.load(n).diffs;
  return { n, field, diffs, now: () => n.load('ledger.json', null).current.Mara[field], row: i => n.load('ledger.json', null).perChapter[i - 1].changes,
    decide: (ch, how, to) => ct.decideAndSync(n, diffs()[ch - 1].id, how, to === undefined ? {} : { to }), approved: () => Object.values(ct.load(n).entities)[0].fields[field] };
}

/** A novel that keeps its files in memory, for the many random stories. */
function inMemory() {
  const files = new Map();
  return { load: (f, none) => (files.has(f) ? JSON.parse(files.get(f)) : none), store: (f, v) => files.set(f, JSON.stringify(v)), write: () => {}, title: () => 'T', chapters: () => [], exists: f => files.has(f) };
}

test('approving two chapters keeps both changes, in either order', () => {
  for (const order of [[1, 2], [2, 1]]) {
    const s = story(10, [2, 3]);
    assert.deepEqual(s.diffs().map(d => [d.from, d.to]), [[10, 12], [12, 15]]);
    for (const ch of order) { s.decide(ch, 'approve'); assert.equal(s.now(), 15); }
    assert.equal(s.approved(), 15);
  }
});

test('a "no" takes back only that change, a correction moves only its part, and the later chapter follows', () => {
  const no = story(10, [2, 3]);
  no.decide(1, 'reject');
  assert.equal(no.now(), 13); assert.equal(no.row(1), ''); assert.deepEqual([no.diffs()[1].from, no.diffs()[1].to], [10, 13]);
  no.decide(2, 'reject'); assert.equal(no.now(), 10);
  const fix = story(10, [2, 3]);
  fix.decide(1, 'approve', 11);
  assert.equal(fix.now(), 14); assert.equal(fix.row(1), 'Mara Strength +1'); assert.equal(fix.diffs()[1].to, 14);
  fix.decide(2, 'approve'); assert.equal(fix.now(), 14); assert.equal(fix.approved(), 14);
});

test('a value named by a later chapter stands, whatever is decided about the one before', () => {
  const s = story(10, [2, '40']);
  s.decide(1, 'reject'); assert.equal(s.now(), '40');
  s.decide(2, 'reject'); assert.equal(s.now(), 10);
  const fresh = story(undefined, [5]); fresh.decide(1, 'reject'); assert.equal(fresh.now(), undefined);
});

test('any mix of changes and answers ends at the start plus what was approved', () => {
  let seed = 7; const next = k => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % k; };
  for (let round = 0; round < 300; round++) {
    const start = next(50), changes = Array.from({ length: 1 + next(5) }, () => next(9) - 4 || 1), s = story(start, changes, 'Strength', inMemory()), kept = new Set();
    for (const ch of changes.map((_, i) => i + 1).sort(() => next(3) - 1)) { const yes = next(2) === 0; s.decide(ch, yes ? 'approve' : 'reject'); if (yes) kept.add(ch); }
    const want = start + changes.reduce((a, c, i) => a + (kept.has(i + 1) ? c : 0), 0);
    assert.equal(s.now(), want); assert.equal(s.approved(), want);
  }
});

test('someone new in two chapters becomes one person', () => {
  const s = story(1, []);
  for (const number of [1, 2]) ct.afterChapter(s.n, { number, text: 'x', reported: [{ who: 'Brannoch', field: 'Level', change: 2 }] });
  assert.deepEqual(s.diffs().map(d => d.to), [2, 4]);
  s.decide(1, 'approve'); s.decide(2, 'approve');
  const people = Object.values(ct.load(s.n).entities).filter(e => /brannoch/i.test(e.name));
  assert.equal(people.length, 1); assert.equal(people[0].fields.Level, 4);
});

test('numbers keep their writing: thousands, per cent and units; words are never turned into numbers', () => {
  assert.deepEqual([plus('1,000', 200), plus('40%', 5), plus('950', 100), plus('1,000', -200), plus('300 m', 50), plus('45/60', -5), plus(undefined, 3), plus(' ', 3), plus(0.1, 0.2)],
    ['1,200', '45%', 1050, '800', '350 m', '40/60', 3, 3, 0.3]);
  assert.equal(plus('B-rank', 1), null); assert.equal(plus('3rd', 1), null); assert.equal(plus('10-20', 1), null);
  assert.deepEqual([amount('-1,500'), amount('−3'), amount('Novice')], [-1500, -3, null]);
  const s = story('B-rank', [], 'Rank'); ct.afterChapter(s.n, { number: 1, text: 'x', reported: [{ who: 'Mara', field: 'Rank', change: 1 }] });
  assert.equal(s.diffs()[0].to, 'B-rank'); s.decide(1, 'approve', 'A-rank'); assert.equal(s.now(), 'A-rank');
});

test('the sheet reads "1,200", and a chapter that was refused does not count backwards', () => {
  const lib = require('../electron/builders/templates.cjs').loadAll(), s = story('1,000', [200, 30]);
  sheets.save(s.n, { schemaVersion: 1, id: 'mara', name: 'Mara', aliases: [], role: '', relations: [], sex: 'other', ancestry: [{ race: 'human', share: 1 }], look: {}, traits: [], handicaps: [], notes: '' }, lib);
  assert.equal(sheets.resolve(s.n, 'mara', null, lib).stats.STR, 1230);
  s.decide(2, 'reject');
  assert.equal(sheets.resolve(s.n, 'mara', 1, lib).stats.STR, 1200);
});

test('the dead with accented or other letters are seen acting, and names count as whole words only', () => {
  for (const name of ['Élodie', 'Zoë', 'André', 'Иван']) {
    const s = ct.empty(); s.entities.x = { id: 'x', name, kind: 'character', aliases: [], status: 'dead', since: 2, fields: {} };
    assert.equal(ct.validate(s, { chapter: 5, text: `${name} said nothing and left.` }).filter(i => i.kind === 'dead').length, 1, name);
  }
  const text = { a: 'Ash lit the lamp. Bo laughed.', b: 'She washed the dishes, bo and all.', c: '李明来了。' };
  const map = roadmap.normalize({ nodes: [{ id: '1', kind: 'character', title: 'Ash' }, { id: '2', kind: 'character', title: 'Bo' }, { id: '3', kind: 'character', title: '李明' }] });
  assert.deepEqual(roadmap.mentions(map, ['a', 'b', 'c'], c => text[c]), { 1: { 0: 1 }, 2: { 0: 1 }, 3: { 2: 1 } });
});
