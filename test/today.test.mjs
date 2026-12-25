// The Today page (ADR 155): what waits, and exactly one next step.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { today } = require('../electron/core/today.cjs');
const staging = require('../electron/core/staging.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

function novel(titles = ['Arrival', 'The Ledger', 'Low Tide']) {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-today-')));
  titles.forEach((t, i) => fs.writeFileSync(path.join((fs.mkdirSync(path.join(n.root, 'Chapters'), { recursive: true }), n.root), 'Chapters', `0${i + 1} ${t}.md`), `# ${t}\n\nMara counted boats.\n`));
  return n;
}
const look = (n, o = {}) => today(n, { chapters: n.chapters().map(c => ({ path: c.path, title: c.name.replace(/^\d+ /, ''), words: 3 })), issues: [], planned: true, ...o });
const draft = (n, title, night) => staging.stage(n, { title, night, scenes: [{ beats: [{ text: 'a b', words: 2 }] }] });

test('an empty novel: plan it, or write the first chapter once the plan is ready', () => {
  const n = novel([]);
  assert.deepEqual(look(n, { planned: false }).next.go, { page: 'plan' });
  const t = look(n);
  assert.equal(t.next.label, 'Write the first chapter');
  assert.deepEqual([t.carry, t.drafts, t.night, t.release, t.checks], [null, [], null, null, { numbers: 0, conflicts: [], open: 0 }]);
});

test('carry on where the author wrote last, not where the AI did', () => {
  const n = novel(), [, two, three] = n.chapterPaths();
  assert.equal(look(n).carry.number, 3);   // nothing written here yet: the newest one
  n.write(two, '# The Ledger\n\nMara counted boats again.\n', 'edit', 'Edited in Inkwright');
  n.write(three, '# Low Tide\n\nThe sea went out.\n', 'ai', 'Written');
  const t = look(n);
  assert.deepEqual([t.carry.number, t.carry.title, !!t.carry.when, t.next.go], [2, 'The Ledger', true, { open: two }]);
});

test('one next step: a draft first, then the release, changes, contradictions, the outline', () => {
  const n = novel(), bad = { severity: 2, text: 'It happens later.', nodes: ['e1'] }, issues = [bad, { severity: 1, text: 'Open for long.' }, { severity: 0, text: 'Alone.' }];
  n.store('inkwright/outline.json', { version: 2, chapters: [{ number: 3, title: 'Low Tide' }] });
  assert.equal(look(n).next.go.page, 'outline');
  n.store('inkwright/outline.json', { version: 2, chapters: [{ number: 3 }, { number: 4 }] });
  assert.deepEqual(look(n).next.go, { open: n.chapterPaths()[2] });
  let t = look(n, { issues });
  assert.deepEqual([t.next.go, t.checks.open], [{ page: 'roadmap', ask: { node: 'e1' } }, 1]);
  const C = require('../electron/core/continuity.cjs'), s = C.load(n);
  C.save(n, { ...s, diffs: [{ id: 'a', status: 'pending' }, { id: 'b', status: 'approved' }] });
  t = look(n, { issues });
  assert.match(t.next.why, /^1 change found/);
  const [one, two, three] = n.chapterPaths(), all = d => ({ days: [1, 2, 3, 4, 5, 6, 7], perDay: 5, posted: Object.fromEntries(d.map(p => [p, '2026-01-01T10:00:00Z'])) });
  n.store('schedule.json', all([one]));
  assert.match(look(n, { issues }).next.label, /^Post “/);
  n.store('schedule.json', all([one, two, three]));
  assert.equal(look(n, { issues }).next.label, 'Write the next chapter');
  const first = draft(n, 'Undertow', 'night#1'); draft(n, 'Undertow II', 'night#2');
  t = look(n, { issues });
  assert.deepEqual([t.next.go, t.drafts.length, t.release.ready], [{ page: 'write', ask: { draft: first } }, 2, 0]);
});

test('the overnight run is news for three days, or as long as it can go on', () => {
  const n = novel(), run = o => n.store('inkwright/overnight.json', { version: 1, status: 'done', chapters: 3, done: [{}, {}], events: [{ msg: 'The card got too hot.', level: 'warn' }], updated: new Date().toISOString(), ...o });
  run({});
  assert.deepEqual({ ...look(n).night, when: 0 }, { written: 2, asked: 3, when: 0, resumable: false, trouble: 'The card got too hot.' });
  run({ done: [{}, {}, {}] }); assert.equal(look(n).night.trouble, '');
  run({ updated: '2026-01-01T00:00:00Z' }); assert.equal(look(n).night, null);
  run({ updated: '2026-01-01T00:00:00Z', status: 'paused' }); assert.equal(look(n).night.resumable, true);
});

test('damaged data does not close the page', () => {
  const n = novel();
  for (const f of ['schedule.json', 'inkwright/outline.json', 'inkwright/overnight.json', 'inkwright/continuity.json']) { const p = path.join(n.dir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, '{"half":'); }
  assert.equal(look(n).carry.number, 3);
});
