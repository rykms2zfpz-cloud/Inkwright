// M5 part 2: reconciliation at the end (HANDOFF 2.2c; acceptance scenario 19, last part). New or changed entries are
// checked against the rules; each conflict comes with two fixes; nothing changes until the author picks one.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const rc = require('../electron/core/reconcile.cjs');
const bs = require('../electron/core/brainstorm.cjs');
const planner = require('../electron/core/planner.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

function planned() {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-rc-')));
  const s = planner.fresh('Lamps', { spark: 'A lamplighter.' });
  s.values['world.power'] = 'Lighting the green lamp costs one memory per lighting.';
  s.values['core.tone'] = 'Quiet and warm.';
  s.lists.rules = [{ name: 'No free magic', fields: { rule: 'Magic always has a visible cost.', cost: 'Paid at once.' } }];
  novel.store('setup.json', s);
  return novel;
}
/** an applied brainstorm decision, as "Use this" leaves it */
function applied(novel, field, value) {
  const d = bs.start(novel, { topic: 'world', question: 'q', cards: [] });
  return bs.update(novel, 'world', d.id, { merged: { field, value, keptFrom: {}, droppedDetails: [], contradictions: [] }, applied: '2026-12-06T10:00:00Z' });
}
const reply = {
  conflicts: [{
    entry: 'field:world.power', rule: 'list:rules:No free magic:cost', evidence: 'The cost is paid later, but the rule says it is paid at once.',
    fixIdea: { target: 'field:world.power', value: 'Lighting the green lamp costs one memory, taken the moment the flame catches.', summary: 'Make the cost immediate.' },
    fixRule: { target: 'list:rules:No free magic:cost', value: 'Paid at once or, for the green lamp, later and all together.', summary: 'Allow a delayed cost for the green lamp.', knockOn: ['Chapter 3 shows an instant cost; still fine.'] },
  }],
};

test('pending: only applied brainstorm entries that were not checked yet', () => {
  const novel = planned();
  applied(novel, 'world.power', 'x');
  const p = rc.pending(novel);
  assert.deepEqual(p.map(e => e.target), ['field:world.power']);
});

test('check lists each conflict with two fixes and changes nothing (scenario 19)', async () => {
  const novel = planned();
  applied(novel, 'world.power', 'x');
  const before = fs.readFileSync(path.join(novel.dir, 'setup.json'), 'utf8');
  let prompt = '';
  const run = await rc.check(novel, { all: false }, async o => { prompt = o.prompt; return reply; });
  assert.match(prompt, /field:world\.power/);
  assert.match(prompt, /Magic always has a visible cost/);
  assert.equal(run.conflicts.length, 1);
  const c = run.conflicts[0];
  assert.ok(c.fixIdea.value && c.fixRule.value && c.fixRule.knockOn.length === 1);
  assert.equal(c.choice, null);
  assert.equal(c.entryLabel, 'Power / magic');                                 // readable names for the screen
  assert.match(c.ruleLabel, /No free magic/);
  assert.equal(fs.readFileSync(path.join(novel.dir, 'setup.json'), 'utf8'), before);   // nothing applied
});

test('the whole-bible pass checks every entry, not only new ones', async () => {
  const novel = planned();
  let prompt = '';
  await rc.check(novel, { all: true }, async o => { prompt = o.prompt; return { conflicts: [] }; });
  assert.match(prompt, /field:core\.tone/);
  assert.match(prompt, /list:rules:No free magic:rule/);
});

test('fix (a) changes the new idea; fix (b) changes the old rule; each is one step in History', async () => {
  const novel = planned();
  applied(novel, 'world.power', 'x');
  let run = await rc.check(novel, { all: false }, async () => reply);
  run = rc.resolve(novel, run.id, run.conflicts[0].id, 'idea');
  assert.equal(novel.load('setup.json').values['world.power'], reply.conflicts[0].fixIdea.value);
  assert.equal(run.conflicts[0].choice, 'idea');

  const n2 = planned();
  applied(n2, 'world.power', 'x');
  const r2 = await rc.check(n2, { all: false }, async () => reply);
  rc.resolve(n2, r2.id, r2.conflicts[0].id, 'rule');
  assert.equal(n2.load('setup.json').lists.rules[0].fields.cost, reply.conflicts[0].fixRule.value);
  assert.ok(n2.versions().some(v => v.path === 'Story Bible.md' && /Rules checked/.test(v.summary)));   // one History step, named
});

test('"keep as intentional exception" stores a note and changes no value', async () => {
  const novel = planned();
  applied(novel, 'world.power', 'x');
  let run = await rc.check(novel, { all: false }, async () => reply);
  const values = JSON.stringify(novel.load('setup.json').values);
  run = rc.resolve(novel, run.id, run.conflicts[0].id, 'keep', 'The green lamp is the one exception.');
  const s = novel.load('setup.json');
  assert.equal(JSON.stringify(s.values), values);
  assert.deepEqual(s.exceptions.map(e => e.note), ['The green lamp is the one exception.']);
  assert.equal(run.conflicts[0].choice, 'keep');
});

test('once every conflict is settled, the checked entries are no longer pending', async () => {
  const novel = planned();
  applied(novel, 'world.power', 'x');
  const run = await rc.check(novel, { all: false }, async () => reply);
  assert.equal(rc.pending(novel).length, 1);
  rc.resolve(novel, run.id, run.conflicts[0].id, 'keep', 'ok');
  assert.equal(rc.pending(novel).length, 0);
  const clean = planned();
  applied(clean, 'world.power', 'x');
  await rc.check(clean, { all: false }, async () => ({ conflicts: [] }));
  assert.equal(rc.pending(clean).length, 0);                 // no conflicts: checked at once
});

test('a fix aimed at something that does not exist is dropped, not applied blindly', async () => {
  const novel = planned();
  applied(novel, 'world.power', 'x');
  const bad = { conflicts: [{ ...reply.conflicts[0], fixRule: { target: 'list:rules:Ghost:cost', value: 'v', summary: 's' } }, { ...reply.conflicts[0], fixIdea: { target: 'field:nope', value: 'v', summary: 's' } }] };
  const run = await rc.check(novel, { all: false }, async () => bad);
  assert.equal(run.conflicts[0].fixRule, null);
  assert.equal(run.conflicts[1].fixIdea, null);
  assert.throws(() => rc.resolve(novel, run.id, run.conflicts[0].id, 'rule'), /no such fix/i);
});

test('nothing new to check: no AI call', async () => {
  const novel = planned();
  let called = false;
  const run = await rc.check(novel, { all: false }, async () => { called = true; return { conflicts: [] }; });
  assert.equal(called, false);
  assert.equal(run.conflicts.length, 0);
});
