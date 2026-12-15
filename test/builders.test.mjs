// Cast and Universe Builder data (ADR 047–049): the shipped template library is valid and cross-referenced, and the
// stat rules the author chose (human 10, hybrids by share, chimeras by body part and soul, integration penalty) hold.
import { test } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fc = require('fast-check');

const stats = require('../electron/builders/stats.cjs');
const { CharacterSheet, STAT_IDS } = require('../electron/builders/schemas.cjs');

// The template library arrives in M12 PR 2. Until then its tests are skipped; the stat rules run on a small fixture
// whose modifiers are copied from resources/templates/races.json (PR 2 checks they still match).
const hasLibrary = fs.existsSync(path.join(import.meta.dirname, '..', 'resources', 'templates', 'races.json'));
const templates = hasLibrary ? require('../electron/builders/templates.cjs') : null;
const lib = hasLibrary ? templates.loadAll() : null;

const race = (/** @type {string} */ id, /** @type {string} */ name, /** @type {Record<string, number>} */ statMods) => [id, { id, name, statMods }];
const fixture = {
  races: new Map(/** @type {any} */ ([
    race('human', 'Human', {}),
    race('high-elf', 'High elf', { AGI: 2, INT: 2, MAN: 3, STR: -2, VIT: -1 }),
    race('homunculus', 'Homunculus', { VIT: 1, MAN: 2, CHA: -1 }),
    race('dragonkin', 'Dragonkin', { STR: 3, VIT: 3, MAN: 2, AGI: -1 }),
    race('beastkin-cat', 'Beast-kin (cat)', { AGI: 4, PER: 3, VIT: -1, WIS: -1 }),
  ])),
  overlays: new Map(),
};
const statLib = lib ?? fixture;

test.skipIf(!hasLibrary)('template library: every file validates and every reference resolves', () => {
  const s = templates.summary(lib);
  assert.ok(s.races >= 50, `races: ${s.races}`);
  assert.ok(s.powerSystems >= 12);
  assert.ok(s.skills >= 400, `skills: ${s.skills}`);
  for (const sys of lib.powerSystems.keys()) assert.ok(lib.skills.get(sys)?.length >= 20, `${sys} has a skill library`);
});

test.skipIf(!hasLibrary)('every race has a male and a female preset, and the human is the 10-baseline', () => {
  for (const r of lib.races.values()) {
    assert.ok(r.presets.male.heightCm > 0 && r.presets.female.heightCm > 0, r.id);
  }
  assert.deepEqual(lib.races.get('human').statMods, {});
});

test.skipIf(!hasLibrary)('coverage rule: the base layer exists and cannot be removed', () => {
  assert.equal(lib.outfits.get('base-layer').removable, false);
});

test.skipIf(!hasLibrary)('a broken reference is reported, not ignored', () => {
  const broken = structuredClone([...lib.races.values()][1]);
  broken.traits = ['no-such-trait'];
  const copy = { ...lib, races: new Map([[broken.id, broken]]) };
  assert.match(templates.crossCheck(copy).join('\n'), /unknown trait "no-such-trait"/);
});

const sheet = (/** @type {object} */ extra) => CharacterSheet.parse({ schemaVersion: 1, id: 'x', name: 'X', ancestry: [{ race: 'human', share: 1 }], ...extra });

test('a plain human resolves to 10 in every stat', () => {
  const r = stats.resolve(sheet({}), statLib);
  for (const id of STAT_IDS) assert.equal(r.stats[id], 10);
  assert.equal(r.chimera, false);
});

test('a race adds its modifiers; author adjustments and the ledger come last', () => {
  const r = stats.resolve(sheet({ ancestry: [{ race: 'high-elf', share: 1 }], statsBase: { STR: 1 } }), statLib, { ledger: { MAN: 21 } });
  assert.equal(r.stats.AGI, 12);
  assert.equal(r.stats.STR, 9, 'elf -2, author +1');
  assert.equal(r.stats.MAN, 21, 'the ledger wins');
  assert.equal(r.breakdown.MAN.at(-1).label, 'Set by the story (ledger)');
});

test('a half-elf averages human and high elf', () => {
  const r = stats.resolve(sheet({ ancestry: [{ race: 'human', share: 0.5 }, { race: 'high-elf', share: 0.5 }] }), statLib);
  assert.equal(r.stats.MAN, 11.5);
  assert.equal(r.stats.STR, 9);
});

test('chimera: physical stats follow the body parts, mental stats the soul, and integration removes the penalty', () => {
  const ancestry = [
    { race: 'homunculus', share: 0.4, regions: ['torso', 'organs', 'channels'] },
    { race: 'high-elf', share: 0.2, regions: ['head', 'eyes', 'ears'] },
    { race: 'dragonkin', share: 0.2, regions: ['arms', 'blood'] },
    { race: 'beastkin-cat', share: 0.2, regions: ['legs', 'tail'] },
  ];
  const fresh = stats.resolve(sheet({ ancestry }), statLib, { integration: 0 });
  const adapted = stats.resolve(sheet({ ancestry }), statLib, { integration: 1 });
  assert.equal(fresh.chimera, true);
  assert.ok(fresh.integrationPenalty > 0, 'a fresh multi-race body is penalised');
  assert.equal(adapted.integrationPenalty, 0);
  assert.ok(adapted.stats.STR > fresh.stats.STR);
  // Mental stats come from the soul (no soul race = human): the elf head does not make her smarter.
  for (const id of stats.SOUL_STATS) assert.equal(adapted.stats[id], 10, id);
  // Dragonkin arms (+3 STR) drive strength more than the cat legs (0).
  assert.ok(adapted.stats.STR > 10);
});

test('property: resolution never yields negative or non-finite stats', () => {
  const races = [...statLib.races.keys()];
  fc.assert(fc.property(
    fc.array(fc.record({ race: fc.constantFrom(...races), share: fc.double({ min: 0.05, max: 1, noNaN: true }) }), { minLength: 1, maxLength: 4 }),
    fc.double({ min: 0, max: 1, noNaN: true }),
    (ancestry, integration) => {
      const r = stats.resolve(sheet({ ancestry }), statLib, { integration });
      return STAT_IDS.every(id => Number.isFinite(r.stats[id]) && r.stats[id] >= 0);
    },
  ), { numRuns: 200 });
});

test('stat block text uses the ADR 042 format', () => {
  const r = stats.resolve(sheet({}), statLib);
  const body = stats.statBlock('Mara', r.stats, ['Race: Human']);
  assert.match(body, /^\[Status\]\nName: Mara\n---\nStrength: 10/);
  assert.match(body, /---\nRace: Human$/);
});

test.skipIf(!hasLibrary)('applyCopy stamps the source and does not share objects with the library', () => {
  const elf = lib.races.get('high-elf');
  const copy = templates.applyCopy(elf, 'races');
  copy.statMods.AGI = 99;
  assert.equal(elf.statMods.AGI, 2);
  assert.equal(copy.fromTemplate.id, 'high-elf');
});
