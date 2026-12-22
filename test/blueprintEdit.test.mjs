// "Edit blueprint" (ADR 070): a draft of its own, the changes it would make to the plan, and only the approved ones applied.
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const blueprint = require('../electron/core/blueprint.cjs');
const edit = require('../electron/core/blueprintEdit.cjs');
const planner = require('../electron/core/planner.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
const lib = require('../electron/core/storySetup.cjs').load();
const LITRPG = JSON.parse(fs.readFileSync(path.resolve('test/fixtures/litrpg-blueprint.json'), 'utf8'));

const dirs = /** @type {string[]} */ ([]);
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

/** A novel whose planning started from the invented LitRPG, with a first answer given. */
function planned() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-bp-edit-')); dirs.push(d);
  const n = createNovel(d, 'Wick');
  const s = planner.fresh('Wick', { spark: LITRPG.spark });
  const filled = blueprint.applySeeds(s, blueprint.seeds(LITRPG, lib), planner);
  s.card = null; s.reviewed = true;
  n.store('setup.json', s);
  planner.writeDocs(n, s);
  blueprint.save(n, { ...LITRPG, status: 'applied', filled }, lib);
  return n;
}
const setup = n => n.load('setup.json', null);
const diff = (n, bp) => edit.changes(setup(n), edit.inUse(n), bp, lib);
const row = (rows, id) => rows.find(r => r.id === id);

test('the fixture is a valid Blueprint without hard conflicts', () => {
  const { warnings } = blueprint.check(blueprint.save(planned(), LITRPG, lib), lib);
  assert.deepEqual(warnings.filter(w => w.severity === 'conflict'), []);
});

test('editing works on a draft: the plan, the prompts and the Blueprint in use stay as they are', () => {
  const n = planned();
  const before = [JSON.stringify(setup(n)), blueprint.section(n, 'claude'), n.read('Story Bible.md')];
  const o = edit.open(n, lib);
  assert.deepEqual([o.blueprint.status, o.blueprint.step, o.base.status], ['draft', 'step.review', 'applied']);
  edit.save(n, { ...o.blueprint, length: { ...o.blueprint.length, words: 900000 } }, lib);
  assert.deepEqual([JSON.stringify(setup(n)), blueprint.section(n, 'claude'), n.read('Story Bible.md')], before);
  assert.equal(edit.open(n, lib).blueprint.length.words, 900000, 'the draft waits');
  edit.discard(n);
  assert.equal(edit.open(n, lib).blueprint.length.words, 2000000);
});

test('no change in the setup means no change to approve', () => {
  const n = planned();
  assert.deepEqual(diff(n, LITRPG), []);
});

test('changes: suggested where the plan still says what the setup filled in, not where it was worked on', () => {
  const n = planned();
  const s = setup(n);
  s.values['plan.length'] = 'About 700 chapters, my own number';
  s.lists.arcs[1].fields.goal = 'My own goal for the row';
  n.store('setup.json', s);
  const [a, b, c, d] = LITRPG.arcs;
  const bp = { ...LITRPG, genres: [LITRPG.genres[0]], length: { ...LITRPG.length, words: 3000000, volumes: 14 },
    arcs: [a, { ...c, name: c.name }, { ...b, words: 400000 }, { ...d, uid: 'new-1', name: 'The Unlit Floor' }] };
  const rows = diff(n, bp);
  assert.deepEqual([row(rows, 'value:core.genre').next, row(rows, 'value:core.genre').ticked], ['LitRPG', true]);
  assert.deepEqual([row(rows, 'value:plan.length').now, row(rows, 'value:plan.length').ticked], ['About 700 chapters, my own number', false]);
  assert.equal(row(rows, 'value:plan.volumes').ticked, true);
  assert.equal(row(rows, 'arcs:lamplighter row').ticked, false, 'the author wrote its goal');
  assert.equal(row(rows, 'arcs:the brass tournament').ticked, true, 'only its place changed');
  assert.deepEqual([row(rows, 'arcs:the unlit floor').now, row(rows, 'arcs:the unlit floor').ticked], ['', true]);
  assert.deepEqual([row(rows, 'arcs:three lit worlds').next, row(rows, 'arcs:three lit worlds').ticked], ['', true], 'gone from the setup');
  assert.equal(row(rows, 'arcs:the first wick'), undefined);
});

test('an entry the planner added keeps new ones from being suggested', () => {
  const n = planned();
  const s = setup(n);
  planner.upsert(s, 'arcs', 'The planner made this', undefined, { goal: 'x' });
  n.store('setup.json', s);
  const bp = { ...LITRPG, arcs: [...LITRPG.arcs, { ...LITRPG.arcs[0], uid: 'x-2', name: 'Another' }] };
  assert.equal(row(diff(n, bp), 'arcs:another').ticked, false);
});

test('apply: only what was approved changes; the setup is in use; the planner hears of it; the arcs follow the setup', () => {
  const n = planned();
  const [a, b, c, d] = LITRPG.arcs;
  const bp = { ...LITRPG, genres: [LITRPG.genres[0]], length: { ...LITRPG.length, words: 3000000, volumes: 14 }, arcs: [a, c, b, d] };
  edit.save(n, bp, lib);
  const ids = diff(n, bp).map(r => r.id).filter(id => id !== 'value:plan.length');
  const kept = setup(n).values['plan.length'];
  edit.apply(n, bp, [...ids, 'value:core.logline'], lib, planner);
  const s = setup(n);
  assert.equal(s.values['core.genre'], 'LitRPG');
  assert.equal(s.values['plan.length'], kept, 'not approved');
  assert.equal(s.values['core.logline'], undefined, 'an id that is not a change does nothing');
  assert.deepEqual(s.lists.arcs.map(x => x.name), [a, c, b, d].map(x => x.name));
  assert.equal(s.reviewed, false);
  assert.match(planner.message(s, '[ANSWER] x'), /\[EDITED\][\s\S]*core\.genre: LitRPG/);
  assert.match(n.read('Story Bible.md'), /LitRPG/);
  assert.doesNotMatch(n.read('Story Bible.md'), /Tower climbing/);
  const now = blueprint.load(n).blueprint;
  assert.deepEqual([now.status, now.length.words], ['applied', 3000000]);
  assert.match(blueprint.section(n, 'claude'), /3,000,000 words/);
  assert.equal(n.load(edit.DRAFT, null), null, 'the draft is used up');
});

test('approving nothing still puts the setup into use, and leaves the plan and its review alone', () => {
  const n = planned();
  const before = setup(n);
  edit.apply(n, { ...LITRPG, genres: [LITRPG.genres[0]] }, [], lib, planner);
  assert.deepEqual(setup(n), before);
  assert.equal(edit.inUse(n).genres.length, 1);
});

test('a plan that never had a setup: empty fields are suggested, filled ones are not', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-bp-edit-')); dirs.push(d);
  const n = createNovel(d, 'Old');
  const s = planner.fresh('Old', {});
  planner.set(s, 'core.genre', 'Epic fantasy with ships');
  n.store('setup.json', s);
  assert.deepEqual([edit.open(n, lib).blueprint, edit.open(n, lib).base], [null, null]);
  const rows = diff(n, LITRPG);
  assert.equal(row(rows, 'value:core.genre').ticked, false);
  assert.ok(rows.filter(r => r.id !== 'value:core.genre').every(r => r.ticked && !r.now));
});

test('the finished plan of a novel that had its own documents: an edit reaches the Story Bible and keeps the author’s lines', () => {
  const n = planned();
  const s = setup(n);
  Object.assign(s, { adopted: true, done: true });
  n.store('setup.json', s);
  planner.writeDocs(n, s, { final: true });
  n.write('Story Bible.md', n.read('Story Bible.md') + '\nMy own last line.\n', 'edit', 'by hand');
  const bp = { ...LITRPG, genres: [LITRPG.genres[0]] };
  edit.apply(n, bp, diff(n, bp).map(r => r.id), lib, planner);
  assert.doesNotMatch(n.read('Story Bible.md'), /Tower climbing/);
  assert.match(n.read('Story Bible.md'), /My own last line\./);
});
