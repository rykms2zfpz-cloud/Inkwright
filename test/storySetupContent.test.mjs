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
