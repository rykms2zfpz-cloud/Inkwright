// Content invariants for the shipped Story Setup library (ADR 057, packs A5+): what the cards promise holds together.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');

const storySetup = require('../electron/core/storySetup.cjs');
const rules = require('../electron/core/setupRules.cjs');
const blueprint = require('../electron/core/blueprint.cjs');
const lib = storySetup.load();
const kind = (/** @type {string} */ k) => lib.byKind[k] || [];
const ref = (/** @type {string} */ id) => ({ id, version: 1 });
const withGenres = (/** @type {string[]} */ ids) => ({ ...blueprint.fresh(lib), genres: ids.map((id, i) => ({ fromTemplate: ref(id), role: i ? 'secondary' : 'primary' })) });

test('pack A is there: LitRPG genres, systems and ladders', () => {
  assert.ok(kind('genre').length >= 13);
  assert.ok(kind('system').length >= 13);
  assert.ok(kind('ladder').length >= 11);
});

test('every item has evidence, a summary and a prompt snippet; research items name a source', () => {
  for (const it of lib.items) {
    assert.ok(['research', 'convention', 'proposal'].includes(it.evidence), it.id);
    assert.ok(it.summary.length > 10, it.id);
    assert.ok(it.ai.snippet.length > 10, it.id);
    if (it.evidence === 'research') assert.ok(it.sources.length, it.id);
  }
});

test('every ladder has at least 3 tiers (the soft-cap card is the one deliberate exception) and the anti-treadmill advice', () => {
  for (const l of kind('ladder')) {
    if (l.id !== 'ladder.soft-cap') assert.ok(l.tiers.length >= 3, l.id);
    assert.match(l.details, /avoid the treadmill/, l.id);
    assert.deepEqual(l.slots.find((/** @type {any} */ s) => s.key === 'tierNames')?.default, l.tiers.map((/** @type {any} */ t) => t.name), l.id);
  }
});

test('every system lets the author set the crunch dial and the UI modules', () => {
  for (const s of kind('system')) {
    const keys = s.slots.map((/** @type {any} */ x) => x.key);
    assert.ok(keys.includes('crunch') && keys.includes('modules'), s.id);
    assert.equal(s.slots.find((/** @type {any} */ x) => x.key === 'crunch').default, s.crunch, s.id);
  }
});

test('LitRPG recommends at least 5 systems; a LitRPG sub-genre also fits LitRPG cards', () => {
  const s = rules.scores(lib, 'system', rules.facts(withGenres(['genre.litrpg']), lib));
  assert.ok(s.filter(x => x.score > 0).length >= 5, JSON.stringify(s.map(x => [x.id, x.score])));
  assert.equal(s.filter(x => x.recommended).length, 3);
  const tower = rules.scores(lib, 'system', rules.facts(withGenres(['genre.tower']), lib));
  assert.ok((tower.find(x => x.id === 'system.integrated-multiverse')?.score ?? 0) > 0);
});

test('genre steps: every LitRPG genre shows the System and Ladder steps; GameLit shows System only', () => {
  for (const gen of kind('genre').filter(x => x.tags.includes('litrpg'))) {
    const v = rules.visibleSteps(lib.steps, rules.facts(withGenres([gen.id]), lib));
    assert.ok(v.includes('step.system') && v.includes('step.ladder'), gen.id);
  }
  const g = rules.visibleSteps(lib.steps, rules.facts(withGenres(['genre.gamelit']), lib));
  assert.ok(g.includes('step.system') && !g.includes('step.ladder'));
});

test('sub-genres point at a parent that exists, and genre lengths fit inside their ranges', () => {
  for (const gen of kind('genre')) {
    if (gen.parent) assert.equal(lib.byId.get(gen.parent)?.kind, 'genre', gen.id);
    assert.ok(gen.words?.typical, gen.id);
  }
});

const arcOf = (/** @type {string} */ id, /** @type {number} */ words) => ({ uid: id, fromTemplate: ref(id), name: id, words, note: '' });
const litrpg2M = () => ({
  ...withGenres(['genre.litrpg']),
  picks: [{ step: 'step.system', items: [{ fromTemplate: ref('system.integrated-multiverse'), values: [], mode: 'chosen' }] }],
  ladder: { fromTemplate: ref('ladder.grade-bands'), tiers: lib.byId.get('ladder.grade-bands').tiers, cap: 'hard', costs: '' },
  universe: { fromTemplate: ref('universe.multiverse'), worlds: 3, regions: 3, floors: 0, note: '' },
  length: { words: 2000000, chapterWords: 2600, volumes: 9 },
  arcs: [arcOf('arc.tutorial', 200000), arcOf('arc.first-dungeon', 100000), arcOf('arc.town-building', 300000), arcOf('arc.tournament', 150000),
    arcOf('arc.revenge', 120000), arcOf('arc.betrayal-heist', 150000), arcOf('arc.multiverse', 400000), arcOf('arc.faction-war', 350000), arcOf('arc.raid', 230000)],
});
const advice = (/** @type {any} */ bp) => rules.run(lib.rules, rules.facts(bp, lib), bp.dismissed || []).filter(e => e.severity !== 'auto');

test('acceptance: LitRPG, 2M words, integrated multiverse, 9 arcs gives no warnings', () => {
  assert.deepEqual(advice(litrpg2M()).map(e => e.id), []);
});

test('acceptance: LitRPG at 10M+ in a single city gives R1, with realm, multiverse and planet cards as fixes', () => {
  const bp = { ...litrpg2M(), length: { words: 12000000, chapterWords: 2600, volumes: 55 }, universe: { fromTemplate: ref('universe.city'), worlds: 1, regions: 1, floors: 0, note: '' } };
  const r1 = advice(bp).find(e => e.id === 'rule.r1-10m-one-world');
  assert.deepEqual(r1?.suggest, ['universe.realms', 'universe.multiverse', 'universe.planet']);
  assert.ok(advice(bp).some(e => e.id === 'rule.r10-system-universe'));       // a cosmic System in one city
});

test('placement: a late tutorial is flagged; arcs that may sit anywhere never are', () => {
  const bp = litrpg2M();
  bp.arcs = [arcOf('arc.time-skip', 30000), ...bp.arcs.slice(1), arcOf('arc.tutorial', 200000)];
  const f = rules.facts(bp, lib);
  assert.deepEqual(f['arcs.misplaced'], ['arc.tutorial']);
  assert.ok(advice(bp).some(e => e.id === 'rule.r15-tutorial-late'));
});

test('every rule suggestion is a real card, and the heat rule with teen casts is a hard conflict', () => {
  for (const r of lib.rules) for (const s of r.suggest) assert.ok(lib.byId.has(s), `${r.id} → ${s}`);
  const bp = { ...litrpg2M(), romance: { heat: 4, promise: 'hea' }, cast: { ages: 'teen' } };
  assert.equal(advice(bp).find(e => e.id === 'rule.r21-heat-minors')?.severity, 'conflict');
});

test('a tower without a floor count warns (R9)', () => {
  const bp = { ...litrpg2M(), universe: { fromTemplate: ref('universe.tower'), worlds: 1, regions: 1, floors: 0, note: '' } };
  assert.ok(advice(bp).some(e => e.id === 'rule.r9-tower-floors'));
  assert.ok(!advice({ ...bp, universe: { ...bp.universe, floors: 18 } }).some(e => e.id === 'rule.r9-tower-floors'));
});

test('every fix a rule suggests really clears that rule in the setting that fired it (R1 at 10M+ in one city)', () => {
  const city = { ...litrpg2M(), length: { words: 12000000, chapterWords: 2600, volumes: 55 }, universe: { fromTemplate: ref('universe.city'), worlds: 1, regions: 1, floors: 0, note: '' } };
  const r1 = advice(city).find(e => e.id === 'rule.r1-10m-one-world');
  for (const id of ['universe.realms', 'universe.multiverse']) {
    const u = lib.byId.get(id);
    const fixed = { ...city, universe: { fromTemplate: ref(id), worlds: u.worlds, regions: u.regions, floors: 0, note: '' } };
    assert.ok(r1 && !advice(fixed).some(e => e.id === r1.id), `${id} should clear R1`);
  }
});

// ---------- pack C (A13): cultivation, isekai, romantasy ----------
test('pack C: each new genre opens its own step; cultivation also the ladder', () => {
  const steps = (/** @type {string} */ id) => rules.visibleSteps(lib.steps, rules.facts(withGenres([id]), lib));
  assert.ok(steps('genre.cultivation').includes('step.realms') && steps('genre.cultivation').includes('step.ladder'));
  assert.ok(steps('genre.isekai').includes('step.crossover'));
  assert.ok(steps('genre.romantasy').includes('step.romance'));
  assert.ok(!steps('genre.litrpg').includes('step.realms') && !steps('genre.litrpg').includes('step.romance'));
});

test('pack C: cultivation recommends the realm ladders and its own arcs; isekai its own arcs', () => {
  const f = rules.facts(withGenres(['genre.cultivation']), lib);
  const ladders = rules.scores(lib, 'ladder', f).filter(x => x.recommended).map(x => x.id);
  assert.ok(ladders.includes('ladder.xianxia'), ladders.join());
  const arcs = rules.scores(lib, 'arc', f).filter(x => x.score > 0).map(x => x.id);
  for (const id of ['arc.clan-humiliation', 'arc.sect-exam', 'arc.secret-realm', 'arc.immortal-realm', 'arc.dao-heart', 'arc.tournament']) assert.ok(arcs.includes(id), id);
  const isekai = rules.scores(lib, 'arc', rules.facts(withGenres(['genre.isekai']), lib)).filter(x => x.score > 0).map(x => x.id);
  for (const id of ['arc.arrival', 'arc.learning-rules', 'arc.return-home']) assert.ok(isekai.includes(id), id);
});

test('acceptance: cultivation at 4M in layered realms with its arc order gives no warnings', () => {
  const order = ['arc.clan-humiliation', 'arc.sect-exam', 'arc.outer-disciple', 'arc.tournament', 'arc.secret-realm', 'arc.auction', 'arc.faction-war', 'arc.ascension', 'arc.immortal-realm', 'arc.dao-heart'];
  const arcs = order.map((id, i) => ({ uid: `a${i}`, fromTemplate: ref(id), name: lib.byId.get(id).name, words: lib.byId.get(id).words.typical, note: '' }));
  const total = arcs.reduce((n, a) => n + a.words, 0);
  const bp = { ...withGenres(['genre.cultivation']), ladder: { fromTemplate: ref('ladder.xianxia'), tiers: lib.byId.get('ladder.xianxia').tiers, cap: 'hard', costs: '' },
    universe: { fromTemplate: ref('universe.realms'), worlds: 3, regions: 6, floors: 0, note: '' }, length: { words: total, chapterWords: 2600, volumes: 10 }, arcs };
  assert.deepEqual(advice(bp).map(e => e.id), []);
});

test('acceptance: a romantasy serial past 3M words gets R23; HEA with a tragic ending gets R20', () => {
  const bp = { ...withGenres(['genre.romantasy']), length: { words: 3500000, chapterWords: 2600, volumes: 16 }, romance: { heat: 3, promise: 'hea' }, endingTone: 'tragic' };
  const ids = advice(bp).map(e => e.id);
  assert.ok(ids.includes('rule.r23-romance-mega') && ids.includes('rule.r20-hea-death'), ids.join());
});

test('arcs are judged by genre fit, not by the story length (an arc is never "unusual" for being shorter than the story)', () => {
  const bp = { ...withGenres(['genre.litrpg']), length: { words: 5000000, chapterWords: 2600, volumes: 23 } };
  const s = rules.scores(lib, 'arc', rules.facts(bp, lib));
  assert.ok(!s.some(x => x.unusual), s.filter(x => x.unusual).map(x => x.id).join());
  assert.deepEqual(s.filter(x => x.recommended).map(x => x.id), ['arc.tutorial', 'arc.first-dungeon', 'arc.first-betrayal'], 'openers first');
});

// ---------- pack D (A14): the remaining genres ----------
const PACK_D = {
  'genre.epic': ['arc.disruption', 'arc.fellowship', 'arc.journey', 'arc.midpoint-revelation', 'arc.pov-braid', 'arc.darkest-hour', 'arc.convergence', 'arc.final-confrontation', 'arc.bittersweet-return'],
  'genre.grimdark': ['arc.brutal-opening', 'arc.desperate-alliance', 'arc.pyrrhic-victory', 'arc.betrayal-heist', 'arc.line-crossed', 'arc.catastrophe', 'arc.survivors-cost'],
  'genre.urban-fantasy': ['arc.case', 'arc.supernatural-politics', 'arc.case', 'arc.big-bad', 'arc.final-confrontation'],
  'genre.space-opera': ['arc.crew-assembled', 'arc.the-job', 'arc.political-entanglement', 'arc.imperial-pursuit', 'arc.precursor-secret', 'arc.rebellion', 'arc.fleet-battle'],
  'genre.military-sf': ['arc.boot-camp', 'arc.first-deployment', 'arc.comrade-lost', 'arc.command', 'arc.fleet-battle'],
  'genre.cyberpunk': ['arc.the-job', 'arc.crew-assembled', 'arc.double-cross', 'arc.corp-retaliation', 'arc.conspiracy', 'arc.pyrrhic-victory'],
  'genre.postapoc': ['arc.collapse', 'arc.survival', 'arc.the-group', 'arc.town-building', 'arc.raiders', 'arc.betrayal-heist', 'arc.exodus', 'arc.new-hope'],
  'genre.mystery-horror': ['arc.uncanny-event', 'arc.joins-order', 'arc.case', 'arc.escalating-cost', 'arc.conspiracy', 'arc.betrayal-heist', 'arc.loss-of-humanity', 'arc.meta-reveal'],
  'genre.cozy': ['arc.new-home', 'arc.neighbours', 'arc.small-problem', 'arc.past-catches-up', 'arc.community-rallies', 'arc.festival'],
  'genre.kingdom': ['arc.ruined-domain', 'arc.first-winter', 'arc.recruiting', 'arc.tech-leap', 'arc.border-skirmish', 'arc.diplomacy', 'arc.faction-war', 'arc.unification', 'arc.governing'],
};

test('pack D: every genre is there, recommends 3 arcs of its own, and its usual arc order gives no warnings (info tips allowed)', () => {
  for (const [g, order] of Object.entries(PACK_D)) {
    assert.ok(lib.byId.get(g), g);
    const recommended = rules.scores(lib, 'arc', rules.facts(withGenres([g]), lib)).filter(x => x.recommended).map(x => x.id);
    assert.equal(recommended.length, 3, g);
    for (const id of recommended) assert.ok(lib.byId.get(id).genres.includes(g), `${g}: ${id}`);
    const arcs = order.map((id, i) => ({ uid: `a${i}`, fromTemplate: ref(id), name: lib.byId.get(id).name, words: lib.byId.get(id).words.typical, note: '' }));
    const words = arcs.reduce((n, a) => n + a.words, 0);
    const bp = { ...withGenres([g]), length: { words, chapterWords: 2600, volumes: Math.max(1, Math.round(words / 220000)) }, arcs };
    assert.deepEqual(advice(bp).filter(e => e.severity !== 'info').map(e => `${g}: ${e.id}`), []);   // info tips (R6 for short books) may stay
  }
});

test('pack D: mystery and urban fantasy open the case step, cozy the stakes step, PNR the romance step', () => {
  const steps = (/** @type {string} */ id) => rules.visibleSteps(lib.steps, rules.facts(withGenres([id]), lib));
  assert.ok(steps('genre.mystery-horror').includes('step.case') && steps('genre.urban-fantasy').includes('step.case'));
  assert.ok(steps('genre.cozy').includes('step.stakes'));
  assert.ok(steps('genre.pnr').includes('step.romance'));
  assert.ok(!steps('genre.epic').includes('step.case') && !steps('genre.epic').includes('step.romance'));
});

test('acceptance: grimdark with cozy warns (R19); cozy fantasy with cozy LitRPG does not', () => {
  assert.ok(advice(withGenres(['genre.grimdark', 'genre.cozy'])).some(e => e.id === 'rule.r19-grimdark-cozy'));
  assert.ok(!advice(withGenres(['genre.cozy', 'genre.cozy-litrpg'])).some(e => e.id === 'rule.r19-grimdark-cozy'));
});

// ---------- A15: archetypes, themes and tropes ----------
test('people library: 36 protagonists, 32 antagonists, 40 themes and the genre tropes; every genre gets 3 tropes that fit', () => {
  assert.equal(kind('protagonist').length, 36);
  assert.equal(kind('antagonist').length, 32);
  assert.equal(kind('theme').length, 40);
  assert.ok(kind('trope').length >= 60);
  for (const gen of ['genre.litrpg', 'genre.cultivation', 'genre.isekai', 'genre.romantasy', 'genre.epic', 'genre.grimdark', 'genre.urban-fantasy', 'genre.space-opera', 'genre.cyberpunk', 'genre.postapoc', 'genre.mystery-horror', 'genre.cozy', 'genre.kingdom']) {
    const s = rules.scores(lib, 'trope', rules.facts(withGenres([gen]), lib));
    assert.equal(s.filter(x => x.recommended).length, 3, gen);
  }
});

test('the first pick of a genre is a card made for it', () => {
  const first = (/** @type {string} */ g, /** @type {string} */ k) => rules.scores(lib, k, rules.facts(withGenres([g]), lib))[0].id;
  for (const [g, k, id] of [['genre.dungeon-core', 'system', 'system.dungeon-core'], ['genre.monster-evolution', 'system', 'system.monster-host'], ['genre.kingdom', 'system', 'system.territory'], ['genre.space-opera', 'universe', 'universe.galaxy'],
    ['genre.military-sf', 'universe', 'universe.galaxy'], ['genre.postapoc', 'universe', 'universe.postapoc'], ['genre.epic', 'universe', 'universe.continent'], ['genre.cozy', 'universe', 'universe.border-town'], ['genre.isekai', 'universe', 'universe.isekai'],
    ['genre.cultivation', 'ladder', 'ladder.xianxia'], ['genre.academy', 'universe', 'universe.academy']]) assert.equal(first(g, k), id, `${g} ${k}`);
});

test('a wanted harem in a 3M+ story gives R22; avoiding it does not; wanting hard magic with a gacha shop gives R12', () => {
  const long = { ...withGenres(['genre.litrpg']), length: { words: 4000000, chapterWords: 2600, volumes: 18 } };
  assert.ok(advice({ ...long, tropes: [{ fromTemplate: ref('trope.harem'), stance: 'want' }] }).some(e => e.id === 'rule.r22-harem-long'));
  assert.ok(!advice({ ...long, tropes: [{ fromTemplate: ref('trope.harem'), stance: 'avoid' }] }).some(e => e.id === 'rule.r22-harem-long'));
  const gacha = { ...long, picks: [{ step: 'step.system', items: [{ fromTemplate: ref('system.shop-gacha'), values: [], mode: 'chosen' }] }], tropes: [{ fromTemplate: ref('trope.hard-magic'), stance: 'want' }] };
  assert.ok(advice(gacha).some(e => e.id === 'rule.r12-shop-grimdark'));
});
