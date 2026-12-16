// Story Setup Wizard PR A12 (ADR 057, Part A §5.3): the brainstorm gets the applied Blueprint as inspiration, sliced
// by topic and inside its budgets (Claude 1,200, local 600 tokens). Rule messages never reach a card prompt; they only
// label cards afterwards ("breaks: …"), and an unresolved topic gets its "invent freely" line.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');

const blueprint = require('../electron/core/blueprint.cjs');
const brainstorm = require('../electron/core/brainstorm.cjs');
const catalog = require('../electron/core/catalog.cjs');
const lib = require('../electron/core/storySetup.cjs').load();

const ref = (/** @type {string} */ id) => ({ id, version: 1 });
const tokens = (/** @type {string} */ t) => Math.ceil(t.length / 4);

/** 10M+ words in one city with one POV: fires R1 (and others); a big arc list; people left to brainstorming. */
function risky(over = {}) {
  return {
    ...blueprint.fresh(lib), status: 'applied',
    genres: [{ fromTemplate: ref('genre.litrpg'), role: 'primary' }],
    picks: [{ step: 'step.system', items: [{ fromTemplate: ref('system.integrated-multiverse'), values: [{ key: 'crunch', value: 'crunchy' }], mode: 'chosen' }] }],
    ladder: { fromTemplate: ref('ladder.grade-bands'), tiers: lib.byId.get('ladder.grade-bands').tiers, cap: 'hard', costs: '' },
    structure: ref('structure.serial-engine'),
    universe: { fromTemplate: ref('universe.city'), worlds: 1, regions: 1, floors: 0, note: '' },
    length: { words: 12000000, chapterWords: 2600, volumes: 55, tier: 'length.mega' },
    arcs: Array.from({ length: 80 }, (_, i) => ({ uid: `a${i}`, fromTemplate: ref('arc.raid'), name: `The long raid on citadel number ${i + 1}`, words: 150000, note: '' })),
    unresolved: ['step.people'],
    ...over,
  };
}

/** Collects every prompt the card generators send. */
async function prompts(/** @type {any} */ q) {
  const seen = /** @type {{ source: string, prompt: string }[]} */ ([]);
  const card = (/** @type {number} */ i) => ({ title: `Idea ${i}`, pitch: `A different thing number ${i} about ${'xyz'.repeat(i)}.`, implications: 'i', risks: 'r', probability: 0.05 });
  await brainstorm.generate(q, {
    claude: async (/** @type {any} */ o) => { seen.push({ source: 'claude', prompt: o.prompt }); return { candidates: [1, 2, 3, 4, 5].map(card) }; },
    local: async (/** @type {any} */ o) => { seen.push({ source: 'local', prompt: o.prompt }); return card(10 + seen.length); },
  });
  return seen;
}

test('every topic: the brainstorm text stays inside 1,200 / 600 tokens and holds no rule message', () => {
  const bp = { ...risky(), dismissed: ['rule.r1-10m-one-world'] };     // an accepted warning must not leak either
  const messages = lib.rules.map((/** @type {any} */ r) => r.message);
  for (const t of catalog.topics) {
    const b = blueprint.forBrainstorm(bp, lib, t.id);
    assert.ok(tokens(b.claude) <= 1200, `${t.id} claude ${tokens(b.claude)}`);
    assert.ok(tokens(b.local) <= 600, `${t.id} local ${tokens(b.local)}`);
    for (const m of messages) assert.ok(!b.claude.includes(m) && !b.local.includes(m), `${t.id}: ${m}`);
  }
});

test('card prompts (Claude and local) carry the sized setup text, never a rule message, even when rules fire', async () => {
  const bp = risky();
  const b = blueprint.forBrainstorm(bp, lib, 'world');
  assert.ok(b.checks.length > 0, 'R1 fires for the world topic');
  const seen = await prompts({ question: 'What is the city like?', premise: 'A courier', decisions: ['core.genre: LitRPG'], blueprint: { claude: b.claude, local: b.local }, open: b.open });
  assert.ok(seen.some(x => x.source === 'claude') && seen.some(x => x.source === 'local'));
  for (const x of seen) {
    assert.ok(x.prompt.includes("THE AUTHOR'S STORY SETUP (inspiration, like the decisions):"));
    assert.ok(x.prompt.includes(x.source === 'claude' ? b.claude : b.local));
    for (const r of lib.rules) assert.ok(!x.prompt.includes(r.message), r.id);
  }
});

test('the topic slice: power gets the ladder, world gets the universe', () => {
  const power = blueprint.forBrainstorm(risky(), lib, 'power').claude;
  const world = blueprint.forBrainstorm(risky(), lib, 'world').claude;
  assert.ok(power.includes('Power ladder:') && !power.includes('Universe:'));
  assert.ok(world.includes('Universe:') && !world.includes('Power ladder:'));
});

test('an unresolved step gives its topics the "invent freely" line, and only those', async () => {
  assert.equal(blueprint.forBrainstorm(risky(), lib, 'cast').open, true);
  assert.equal(blueprint.forBrainstorm(risky(), lib, 'power').open, false);
  const seen = await prompts({ question: 'Who is the hero?', blueprint: { claude: 'x', local: 'y' }, open: true });
  for (const x of seen) assert.ok(x.prompt.includes('The author left this to brainstorming: invent freely within the blueprint.'));
  const none = await prompts({ question: 'Who is the hero?' });
  for (const x of none) assert.ok(!x.prompt.includes('STORY SETUP') && !x.prompt.includes('invent freely'));
});

test('a draft Blueprint gives the brainstorm nothing', () => {
  assert.deepEqual(blueprint.forBrainstorm({ ...risky(), status: 'draft' }, lib, 'world'), { claude: '', local: '', open: false, checks: [] });
  assert.deepEqual(blueprint.forBrainstorm(null, lib, 'world'), { claude: '', local: '', open: false, checks: [] });
});

test('labels: the setup checks reach the label step (fake label dep) and a breaking card gets "breaks: …"', async () => {
  const b = blueprint.forBrainstorm(risky(), lib, 'world');
  const cards = [{ id: 'c-1', title: 'One endless city', pitch: 'Ten million words in one street.' }, { id: 'c-2', title: 'Many worlds', pitch: 'Portals everywhere.' }];
  let sent = '';
  const ask = async (/** @type {any} */ o) => { sent = o.prompt; return { labels: [{ id: 'c-1', breaks: ['one world for 10M+ words'] }, { id: 'c-2', breaks: [] }] }; };
  const out = await brainstorm.label(cards, '', ask, b.checks);
  assert.ok(sent.includes("THE AUTHOR'S STORY SETUP CHECKS") && b.checks.every(m => sent.includes(m)));
  assert.deepEqual(out.map(c => c.breaks), [['one world for 10M+ words'], []]);
  // a dismissed (accepted) warning is not a check any more
  const accepted = blueprint.forBrainstorm({ ...risky(), dismissed: ['rule.r1-10m-one-world'] }, lib, 'world');
  const r1 = lib.rules.find((/** @type {any} */ r) => r.id === 'rule.r1-10m-one-world').message;
  assert.ok(b.checks.includes(r1) && !accepted.checks.includes(r1));
});
