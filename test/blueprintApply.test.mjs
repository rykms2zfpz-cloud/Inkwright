// Story Setup Wizard PR A11 (ADR 057, Part A §5): the Blueprint seeds empty Story Bible fields (never overwrites, never
// adds keys to setup.json), and the planner gets it as a STORY BLUEPRINT section and on [START], inside the token
// budgets, best first.
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const blueprint = require('../electron/core/blueprint.cjs');
const planner = require('../electron/core/planner.cjs');
const catalog = require('../electron/core/catalog.cjs');
const llm = require('../electron/ai/llm.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
const lib = require('../electron/core/storySetup.cjs').load();

const dirs = /** @type {string[]} */ ([]);
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-bp-apply-')); dirs.push(d); return createNovel(d, 'Apply'); };
const ref = (/** @type {string} */ id) => ({ id, version: 1 });
const arc = (/** @type {string} */ id, /** @type {number} */ words, name = lib.byId.get(id).name) => ({ uid: `${id}-${name}`, fromTemplate: ref(id), name, words, note: '' });
const tokens = (/** @type {string} */ t) => Math.ceil(t.length / 4);

/** The handoff's example: LitRPG + Tower, 2M words, integrated multiverse, grade ladder, 4 arcs. */
function litrpg() {
  return {
    ...blueprint.fresh(lib), status: 'draft',
    genres: [{ fromTemplate: ref('genre.litrpg'), role: 'primary' }, { fromTemplate: ref('genre.tower'), role: 'secondary' }],
    picks: [{ step: 'step.system', items: [{ fromTemplate: ref('system.integrated-multiverse'), values: [{ key: 'crunch', value: 'crunchy' }, { key: 'modules', value: 'status screen, level-up notification' }], mode: 'chosen' }] }],
    ladder: { fromTemplate: ref('ladder.grade-bands'), tiers: lib.byId.get('ladder.grade-bands').tiers, cap: 'hard', costs: 'Each grade evolution takes months of danger.' },
    structure: ref('structure.serial-engine'),
    universe: { fromTemplate: ref('universe.multiverse'), worlds: 3, regions: 4, floors: 0, note: '' },
    length: { words: 2000000, chapterWords: 2600, volumes: 9, tier: 'length.serial' },
    arcs: [arc('arc.tutorial', 200000), arc('arc.town-building', 250000), arc('arc.tournament', 120000), arc('arc.multiverse', 300000)],
    unresolved: ['step.people'],
  };
}

test('seeds: genre, System, ladder, universe, length and the arc and tier lists, all real catalog keys', () => {
  const sd = blueprint.seeds(litrpg(), lib);
  assert.equal(sd.values['core.genre'], 'LitRPG, with Tower climbing');
  assert.match(sd.values['world.system'], /^Integrated multiverse system; crunchy crunch; shows: status screen, level-up notification$/);
  assert.match(sd.values['world.progression'], /F → E → D → C → B → A → S → Godhood \(hard caps.*\)\. Advancing costs: Each grade/);
  assert.equal(sd.values['plan.powerScale'], 'F → E → D → C → B → A → S → Godhood');
  assert.match(sd.values['world.cosmology'], /^Integrated multiverse: 3 world/);
  assert.match(sd.values['plan.length'], /^Long serial, about 2,000,000 words/);
  assert.equal(sd.values['plan.volumes'], '9');
  assert.equal(sd.values['plan.arcCount'], '4');
  assert.deepEqual(sd.lists.arcs.map(a => [a.name, a.fields.span]), [['Tutorial', 'Arc 1, about 200k words'], ['Town / base building', 'Arc 2, about 250k words'], ['Tournament', 'Arc 3, about 120k words'], ['Multiverse expansion', 'Arc 4, about 400k words'.replace('400k', '300k')]]);
  assert.equal(sd.lists.tiers.length, 8);
  assert.equal(sd.lists.tracked[0].name, 'Status screen');                  // crunchy: stats are tracked
  for (const k of Object.keys(sd.values)) assert.ok(catalog.field(k), k);
  for (const k of Object.keys(sd.lists)) assert.ok(catalog.list(k), k);
  for (const v of Object.values(sd.values)) assert.doesNotMatch(v, /\{\w+\}/, 'no unfilled slot');
});

test('applying never overwrites what is there and adds no keys to setup.json', () => {
  const s = planner.fresh('Apply', { spark: 'A courier in a tower' });
  const keys = Object.keys(s).sort();
  s.values['core.genre'] = 'Cozy tower fantasy (mine)';
  planner.upsert(s, 'arcs', 'My own first arc', undefined, { goal: 'Mine' });
  const filled = blueprint.applySeeds(s, blueprint.seeds(litrpg(), lib), planner);
  assert.equal(s.values['core.genre'], 'Cozy tower fantasy (mine)');
  assert.deepEqual(s.lists.arcs.map(e => e.name), ['My own first arc']);
  assert.ok(!filled.includes('Genre') && filled.includes('System text') && filled.includes('Power scale & ceiling'));
  assert.ok(s.lists.tiers.length === 8);
  assert.deepEqual(Object.keys(s).sort(), keys);
});

test('Story Bible.md shows the seeded genre and power system, Series Planning the arcs, the roadmap the tiers', () => {
  const n = temp();
  const s = planner.fresh('Apply', { spark: '' });
  blueprint.applySeeds(s, blueprint.seeds(litrpg(), lib), planner);
  n.store('setup.json', s);
  planner.writeDocs(n, s);
  planner.syncRoadmap(n, s);
  const bible = n.read('Story Bible.md');
  assert.ok(bible.includes('LitRPG, with Tower climbing'));
  assert.ok(bible.includes('Integrated multiverse system; crunchy crunch'));
  const series = n.read('Series Planning.md');
  assert.ok(series.includes('Tutorial') && series.includes('Multiverse expansion'));
  assert.ok(n.load('roadmap.json').nodes.some((/** @type {any} */ x) => x.title === 'Godhood'), 'power tiers reach the roadmap');
});

test('compile: best first, inside the Claude and local budgets; an oversized Blueprint drops low-priority lines', () => {
  const c = blueprint.compile(litrpg(), lib, { audience: 'claude' });
  assert.ok(c.tokens <= blueprint.BUDGET.claude);
  assert.deepEqual(c.dropped, []);
  assert.ok(c.text.indexOf('Genre: LitRPG') < c.text.indexOf('Arcs in order:'), 'genre (95) before arcs (75)');
  assert.ok(c.text.includes('Left to brainstorming (invent freely within the blueprint): Characters and tropes.'));
  // 300 arcs with long names: far over budget
  const big = { ...litrpg(), arcs: Array.from({ length: 300 }, (_, i) => arc('arc.raid', 30000, `The long and winding raid on the sky citadel number ${i + 1}`)) };
  for (const [audience, max] of /** @type {const} */ ([['claude', 2500], ['local', 900]])) {
    const o = blueprint.compile(big, lib, { audience });
    assert.ok(o.tokens <= max, `${audience}: ${o.tokens}`);
    assert.ok(o.dropped.includes('derived.arcs'), 'the giant arc line is dropped');
    assert.ok(o.text.includes('Target: about 2,000,000 words'), 'high-priority lines stay');
  }
  const tiny = blueprint.compile(litrpg(), lib, { budget: 60 });
  assert.ok(tiny.tokens <= 60 && tiny.dropped.length > 3);
});

test('compile by topic: power keeps the System and the ladder, not the universe; "always" cards stay', () => {
  const p = blueprint.compile(litrpg(), lib, { topic: 'power' }).text;
  assert.ok(p.includes('Power ladder:') && p.includes('System: Integrated multiverse'));
  assert.ok(!p.includes('Universe: Integrated multiverse'));
  assert.ok(p.includes('Genre: LitRPG'), 'genre cards are "always"');
  const w = blueprint.compile(litrpg(), lib, { topic: 'world' }).text;
  assert.ok(w.includes('Universe: Integrated multiverse') && !w.includes('Power ladder:'));
});

test('the [START] block: decided, filled, ask first; at most 400 tokens even with 60 arcs', () => {
  const t = blueprint.startBlock(litrpg(), lib, ['Genre', 'Power system']);
  assert.match(t, /^STORY BLUEPRINT \(the author chose this in the setup wizard/);
  assert.match(t, /Genre: LitRPG \(primary\), Tower climbing \(secondary\)\. Target: Long serial, about 2,000,000 words, 9 volume\(s\), ~2,600-word chapters\./);
  assert.match(t, /Ladder: F → E → .* → Godhood \(hard caps\)/);
  assert.match(t, /Already filled from the wizard: Genre, Power system\. Refine them, don't re-ask them\./);
  assert.match(t, /Ask first about \(left to brainstorming\): Characters and tropes\./);
  assert.match(t, /Warnings the author accepted: none\./);
  const long = { ...litrpg(), arcs: Array.from({ length: 60 }, (_, i) => arc('arc.raid', 30000, `Raid on the sky citadel ${i + 1}`)) };
  const lt = blueprint.startBlock(long, lib, []);
  assert.ok(tokens(lt) <= blueprint.BUDGET.start, String(tokens(lt)));
  assert.match(lt, /Arcs in order \(60\): Raid on the sky citadel 1 .* → … → Raid on the sky citadel 60/);
  assert.match(lt, /Ask first about/, 'the shortened arcs leave room for the rest');
});

test('the planner sends the section in its system prompt and the block on [START], only for an applied Blueprint', async () => {
  const n = temp();
  const s = planner.fresh('Apply', { spark: 'A courier climbs a tower' });
  n.store('setup.json', s);
  const seen = /** @type {any[]} */ ([]);
  const orig = llm.complete;
  llm.complete = async (/** @type {any} */ o) => { seen.push(o); return { value: { react: 'Ok.', next: { topic: 'core', problem: 'p', question: 'q?', options: [] } } }; };
  try {
    blueprint.save(n, litrpg(), lib);                                   // a draft: the planner ignores it
    await planner.turn(n, '[ANSWER] x');
    assert.ok(!seen[0].system.includes('STORY BLUEPRINT (the author chose'));
    blueprint.save(n, { ...litrpg(), status: 'applied', filled: ['Genre'] }, lib);
    const st = n.load('setup.json');
    st.card = { ...st.card, first: true };
    const m = planner.answerAction(st, [], 'A courier climbs a tower', blueprint.startBlock(blueprint.load(n).blueprint, lib));
    assert.match(m, /^\[START\] Title: Apply\nTHE AUTHOR'S IDEA[^\n]*A courier climbs a tower\n\nSTORY BLUEPRINT/);
    await planner.turn(n, m);
    const sys = seen[1].system;
    assert.ok(sys.includes('STORY BLUEPRINT (the author chose this in the setup wizard'));
    assert.ok(sys.includes('Genre: LitRPG'));
    assert.ok(tokens(sys.slice(sys.indexOf('STORY BLUEPRINT (the author chose'))) <= blueprint.BUDGET.claude + 40);
    assert.ok(seen[1].prompt.includes('Already filled from the wizard: Genre.'));
  } finally { llm.complete = orig; }
});

test('people and tropes (A15) reach the [START] block and compile; an avoided trope is a "does NOT want" line', () => {
  const bp = { ...litrpg(), people: [{ fromTemplate: ref('protagonist.underdog'), values: [], mode: 'chosen' }, { fromTemplate: ref('antagonist.the-system'), values: [], mode: 'chosen' }, { fromTemplate: ref('theme.found-family'), values: [], mode: 'chosen' }],
    tropes: [{ fromTemplate: ref('trope.status-screen'), stance: 'want' }, { fromTemplate: ref('trope.harem'), stance: 'avoid' }] };
  const start = blueprint.startBlock(bp, lib, []);
  assert.match(start, /Hero: Underdog \/ Trash-to-Genius; opposition: The System \/ the Heavens; themes: Found family; tropes wanted: Status screen; tropes to avoid: Harem\./);
  const c = blueprint.compile(bp, lib).text;
  assert.ok(c.includes('Protagonist type: Underdog') && c.includes('Trope the author wants: Status screen'));
  assert.ok(c.includes('The author does NOT want: Harem.') && !c.includes('Trope the author wants: Harem'));
  assert.ok(blueprint.compile(bp, lib, { topic: 'cast' }).text.includes('Protagonist type: Underdog'));
  assert.ok(!blueprint.compile(bp, lib, { topic: 'power' }).text.includes('Protagonist type: Underdog'));
});

test('the ending tone reaches the planner only when it was decided, and only the topics it matters to', () => {
  const bp = { ...blueprint.fresh(lib), genres: [{ fromTemplate: { id: 'genre.grimdark', version: 1 }, role: 'primary' }] };
  assert.ok(!/Ending tone/.test(blueprint.compile(bp, lib).text), 'an old Blueprint, where nobody chose it');
  const chosen = { ...bp, endingTone: 'tragic', endingBy: 'author' };
  assert.match(blueprint.compile(chosen, lib).text, /Ending tone: tragic\./);
  assert.match(blueprint.compile(chosen, lib, { topic: 'endgame' }).text, /Ending tone/);
  assert.ok(!/Ending tone/.test(blueprint.compile(chosen, lib, { topic: 'power' }).text));
  assert.ok(!/Ending tone/.test(blueprint.compile({ ...bp, endingBy: 'open' }, lib).text));
});
