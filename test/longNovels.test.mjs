// Long novels stay quick (ADR 127): shortcuts must give exactly what reading everything again would give.
import { test, afterEach } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import fc from 'fast-check';
const require = createRequire(import.meta.url);
const { History } = require('../electron/storage/history.cjs');
const { io, real } = require('../electron/storage/io.cjs');
const { Novel, words } = require('../electron/core/novel.cjs');
const provenance = require('../electron/core/provenance.cjs');

const made = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-long-')); made.push(d); return d; };
afterEach(() => { Object.assign(io, real); for (const d of made.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });
/** How often a file whose name matches is read while `fn` runs. */
const reads = (re, fn) => { let n = 0; io.readFileSync = (p, ...a) => { if (re.test(String(p))) n++; return real.readFileSync(p, ...a); }; try { fn(); } finally { io.readFileSync = real.readFileSync; } return n; };
const agrees = (h, dir) => { const fresh = new History(dir, 'inkwright-1'); assert.deepEqual(h.versions(), fresh.versions()); assert.deepEqual([...h.cache.hashes].map(([k, v]) => [k, [...v]]), [...fresh.cache.hashes].map(([k, v]) => [k, [...v]])); };

const step = fc.oneof(
  fc.record({ do: fc.constant('add'), id: fc.constantFrom('a', 'b', 'c', undefined), path: fc.constantFrom('x.md', 'y.md'), text: fc.constantFrom('1', '2', '3'), date: fc.constantFrom(undefined, '2020-01-01T00:00:00.000Z', '2999-01-01T00:00:00.000Z') }),
  fc.record({ do: fc.constant('move'), from: fc.constantFrom('x.md', 'y.md'), to: fc.constantFrom('x.md', 'y.md', 'z.md') }),
  fc.record({ do: fc.constant('other'), at: fc.constantFrom('2020-01-01T00:00:00.000Z', '2999-01-01T00:00:00.000Z'), path: fc.constantFrom('x.md', 'y.md') }),
  fc.record({ do: fc.constant('look') }));

test('property: the history kept in memory is the history a new start reads', () => {
  fc.assert(fc.property(fc.array(step, { maxLength: 14 }), steps => {
    const dir = tmp(), h = new History(dir, 'inkwright-1');
    let n = 0;
    for (const s of steps) {
      if (s.do === 'add') h.add({ id: s.id, path: s.path, text: s.text, kind: 'edit', summary: 's', date: s.date, wordsAdded: 1 });
      else if (s.do === 'move') h.move(s.from, s.to);
      else if (s.do === 'look') h.versions();
      else { fs.mkdirSync(h.logDir, { recursive: true }); fs.appendFileSync(path.join(h.logDir, 'margin-1.jsonl'), JSON.stringify({ op: 'version', at: s.at, id: `m${n++}`, path: s.path, date: s.at, kind: 'edit', summary: 'Mac', hash: 'a'.repeat(64), wordsAdded: 1, wordsRemoved: 0 }) + '\n'); }
    }
    agrees(h, dir);
  }), { numRuns: 60 });
}, 60000);

test('a save does not read the whole history again', () => {
  const h = new History(tmp(), 'inkwright-1');
  h.add({ path: 'x.md', text: 'one', kind: 'edit', summary: 's' });
  h.versions();
  assert.equal(reads(/\.jsonl$/, () => { const t = Date.now(); while (Date.now() === t); h.add({ path: 'x.md', text: 'two', kind: 'edit', summary: 's' }); assert.equal(h.versions().length, 2); }), 0);
});

test('a step that could not be written is not in the history', () => {
  const dir = tmp(), h = new History(dir, 'inkwright-1');
  h.add({ path: 'x.md', text: 'one', kind: 'edit', summary: 's' });
  h.versions();
  io.writeSync = (fd, data, ...a) => { if (String(data).includes('"op"')) throw Object.assign(new Error('full'), { code: 'ENOSPC' }); return real.writeSync(fd, data, ...a); };
  assert.throws(() => h.add({ path: 'x.md', text: 'two', kind: 'edit', summary: 's' }), /full/);
  Object.assign(io, real);
  assert.equal(h.versions().length, 1);
  agrees(h, dir);
});

test('chapters are counted once and again when they change, inside or outside Inkwright', () => {
  const root = tmp(), n = new Novel(root), rel = 'Chapters/1.md', file = path.join(root, 'Chapters', '1.md');
  n.write(rel, '# The Quay\n\nThree more words.\n');
  assert.deepEqual(n.facts(rel), { title: 'The Quay', words: 3, allWords: 5 });
  assert.equal(reads(/1\.md$/, () => n.facts(rel)), 0);
  n.write(rel, '# The Quay\n\nThree other words.\n');
  assert.equal(n.facts(rel).words, 3);
  assert.equal(reads(/1\.md$/, () => { n.writeRaw(rel, '# The Quay\n\nOnly two.\n'); n.facts(rel); }), 1);
  fs.writeFileSync(file, '# Low Tide\n\nWritten in another app.\n');
  assert.deepEqual(n.facts(rel), { title: 'Low Tide', words: 4, allWords: words('Low Tide Written in another app') });
  fs.writeFileSync(path.join(root, 'Chapters', '2.md'), 'No heading here.');
  assert.deepEqual(n.facts('Chapters/2.md'), { title: '', words: 3, allWords: 3 });
});

test('the authorship of a whole book reads its record once, with the same answer per chapter', () => {
  const n = new Novel(tmp());
  for (let i = 1; i <= 6; i++) n.write(`Chapters/${i}.md`, `# ${i}\n\nThe tide turned ${i}.\n`, i % 2 ? 'claude' : 'edit');
  fs.writeFileSync(n.abs('Chapters/7.md'), 'Never saved in Inkwright.');
  fs.writeFileSync(n.abs('Chapters/1.md'), 'Changed elsewhere since then.');
  let s;
  assert.equal(reads(/provenance\.json$/, () => { s = provenance.summary(n); }), 1);
  assert.deepEqual(s.chapters, n.chapterPaths().map(p => provenance.share(n, p)));
  assert.equal(s.chapters[2].aiShare, 1);
  assert.equal(s.chapters[1].aiShare, 0);
});
