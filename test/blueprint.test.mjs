// The Story Blueprint store (ADR 057): .margin/inkwright/blueprint.json round-trips, setup.json is never touched, a
// damaged or foreign file is kept (never deleted or silently overwritten), and check() is fast enough to run on
// every change in the wizard.
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const blueprint = require('../electron/core/blueprint.cjs');
const storySetup = require('../electron/core/storySetup.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const lib = storySetup.load();
const dirs = /** @type {string[]} */ ([]);
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-blueprint-')); dirs.push(d); return createNovel(d); };
const file = (/** @type {any} */ n) => path.join(n.dir, 'inkwright', 'blueprint.json');

test('a new novel has no Blueprint; fresh() is a valid draft at the first step', () => {
  const n = temp();
  assert.deepEqual(blueprint.load(n), { blueprint: null, problem: null });
  const b = blueprint.fresh(lib);
  assert.equal(b.status, 'draft');
  assert.equal(b.step, 'step.start');
  assert.equal(b.libraryHash, lib.hash);
  assert.equal(b.length.words, 2000000);
});

test('save and load round-trip; dates have whole seconds; setup.json is never touched', () => {
  const n = temp();
  const setup = path.join(n.dir, 'setup.json');
  fs.mkdirSync(n.dir, { recursive: true });
  fs.writeFileSync(setup, '{"title":"Mine","values":{"core.genre":"Cozy"}}');
  const before = fs.readFileSync(setup, 'utf8');
  const b = { ...blueprint.fresh(lib), step: 'step.genre', genres: [{ fromTemplate: { id: 'genre.litrpg', version: 1 }, role: 'primary' }], futureKey: { kept: true } };
  const saved = blueprint.save(n, b, lib);
  assert.match(saved.updatedAt, /:\d\dZ$/);
  const back = blueprint.load(n);
  assert.equal(back.problem, null);
  assert.equal(back.blueprint.step, 'step.genre');
  assert.deepEqual(back.blueprint.futureKey, { kept: true });          // loose: a newer Inkwright's keys survive
  assert.equal(fs.readFileSync(setup, 'utf8'), before);
  assert.ok(fs.existsSync(file(n)));
});

test('an invalid Blueprint is refused with a plain sentence and nothing is written', () => {
  const n = temp();
  assert.throws(() => blueprint.save(n, { ...blueprint.fresh(lib), status: 'finished' }, lib), e => e.code === 'BLUEPRINT_INVALID' && /could not be saved: status/.test(e.message));
  assert.ok(!fs.existsSync(file(n)));
});

test('a damaged file is moved aside, not deleted, and the author gets a sentence', () => {
  const n = temp();
  fs.mkdirSync(path.dirname(file(n)), { recursive: true });
  fs.writeFileSync(file(n), '{ "schemaVersion": 1, "status": ');
  const r = blueprint.load(n);
  assert.equal(r.blueprint, null);
  assert.match(r.problem, /damaged .* nothing was deleted/);
  const aside = fs.readdirSync(path.dirname(file(n))).filter(f => f.startsWith('blueprint.json.corrupt-'));
  assert.equal(aside.length, 1);
  assert.equal(fs.readFileSync(path.join(path.dirname(file(n)), aside[0]), 'utf8'), '{ "schemaVersion": 1, "status": ');
});

test('a damaged file comes back from the last good backup', () => {
  const n = temp();
  blueprint.save(n, { ...blueprint.fresh(lib), step: 'step.arcs' }, lib);
  blueprint.save(n, { ...blueprint.fresh(lib), step: 'step.universe' }, lib);
  fs.writeFileSync(file(n), 'garbage');
  const r = blueprint.load(n);
  assert.equal(r.problem, null);
  assert.ok(['step.arcs', 'step.universe'].includes(r.blueprint.step));
});

test('a file from another version is copied aside before anything can overwrite it', () => {
  const n = temp();
  fs.mkdirSync(path.dirname(file(n)), { recursive: true });
  const foreign = JSON.stringify({ schemaVersion: 2, picks: 'new shape' });
  fs.writeFileSync(file(n), foreign);
  const r = blueprint.load(n);
  assert.match(r.problem, /could not be read .* A copy is kept as \.margin\/inkwright\/blueprint\.unreadable-/);
  const copy = fs.readdirSync(path.dirname(file(n))).find(f => f.startsWith('blueprint.unreadable-'));
  assert.ok(copy);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(path.dirname(file(n)), copy), 'utf8')), JSON.parse(foreign));
  assert.equal(fs.readFileSync(file(n), 'utf8'), foreign);                // the original is untouched too
});

test('check() returns warnings, visible steps, scores and facts in under 20 ms', () => {
  const b = { ...blueprint.fresh(lib), length: { words: 12000000, chapterWords: 2600, volumes: 50 }, arcs: [{ uid: 'a', fromTemplate: null, name: 'One arc', words: 100000 }] };
  const r = blueprint.check(b, lib, []);                                    // warm-up
  // the best of five: one sample also measures the pauses of a PC that runs all test files at once
  const ms = Math.min(...[1, 2, 3, 4, 5].map(() => { const t = performance.now(); blueprint.check(b, lib, []); return performance.now() - t; }));
  assert.ok(ms < 20, `${ms.toFixed(1)} ms`);
  assert.ok(r.warnings.some(w => w.id === 'rule.r5-arc-words-off'));
  assert.ok(r.warnings.some(w => w.id === 'rule.r7-deep-auto'));
  assert.ok(r.visibleSteps.includes('step.genre') && !r.visibleSteps.includes('step.system'));
  assert.ok(Array.isArray(r.scores.length) && r.scores.length.length === 8);
  assert.equal(r.facts['length.tier'], 'length.10m');
  assert.ok(!blueprint.check({ ...b, dismissed: ['rule.r5-arc-words-off'] }, lib).warnings.some(w => w.id === 'rule.r5-arc-words-off'));
});

test('library() gives the renderer cards and steps, not the rules', () => {
  const l = blueprint.library(lib);
  assert.equal(l.hash, lib.hash);
  assert.equal(l.steps.length, 26);
  assert.ok(l.parts.families.length > 10 && l.parts.cast.parts.roles.length > 50 && l.parts.ladder.namings.length > 30);
  assert.ok(!('rules' in l));
});
