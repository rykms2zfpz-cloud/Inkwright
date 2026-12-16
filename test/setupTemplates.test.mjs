// Story Setup Wizard PR A16 (ADR 058): the author's own templates are shared by all novels (<userData>/story-setup/),
// validated like library cards, never overwrite a library id, survive library updates, and a re-saved template shows
// as "updated" in a Blueprint that used the old version. The decisions themselves stay in each novel's Blueprint.
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const S = require('../electron/core/storySetup.cjs');
const blueprint = require('../electron/core/blueprint.cjs');
const { StoryItem, Blueprint } = require('../electron/builders/schemas.cjs');
const lib = S.load();
const dirs = /** @type {string[]} */ ([]);
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const userData = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-templates-')); dirs.push(d); return d; };

/** @type {() => Promise<any>} */
const ui = () => import('../src/storySetup.js');
const ref = (/** @type {string} */ id, version = 1) => ({ id, version });

async function myLadder(name = 'My grades') {
  const { pick, editLadder, templateFrom } = await ui();
  let bp = pick(blueprint.fresh(lib), 'step.ladder', lib.byId.get('ladder.grade-bands'));
  bp = editLadder(bp, { tiers: [{ name: 'Iron' }, { name: 'Bronze' }, { name: 'Silver' }, { name: 'Gold' }], cap: 'soft', costs: 'Years of risk' });
  return { bp, t: templateFrom(bp, 'ladder', 'step.ladder', lib.byId, name) };
}

test('a ladder template keeps the author\'s tiers, cap and costs, and is a valid card', async () => {
  const { t } = await myLadder();
  assert.equal(t.id, 'mine.ladder.my-grades');
  assert.deepEqual(t.tiers.map((/** @type {any} */ x) => x.name), ['Iron', 'Bronze', 'Silver', 'Gold']);
  assert.equal(t.cap, 'soft');
  assert.equal(t.slots.find((/** @type {any} */ s) => s.key === 'costs').default, 'Years of risk');
  assert.ok(StoryItem.safeParse({ ...t, version: 1, source: 'user' }).success);
});

test('save, load, update and delete in <userData>; library ids are refused; the novel folder is never touched', async () => {
  const ud = userData();
  const { t } = await myLadder();
  const saved = S.saveUser(ud, t, lib);
  assert.equal(saved.version, 1);
  assert.equal(saved.source, 'user');
  assert.ok(fs.existsSync(path.join(ud, 'story-setup', 'templates.json')));
  assert.equal(S.saveUser(ud, { ...t, name: 'My grades v2' }, lib).version, 2);
  assert.deepEqual(S.loadUser(ud).items.map(x => [x.id, x.version]), [['mine.ladder.my-grades', 2]]);
  assert.throws(() => S.saveUser(ud, { ...t, id: 'ladder.grade-bands' }, lib), /must start with "mine\."/);
  assert.throws(() => S.saveUser(ud, { ...t, id: 'mine.genre.x', kind: 'genre' }, lib), /could not be saved/);
  S.removeUser(ud, 'mine.ladder.my-grades');
  assert.deepEqual(S.loadUser(ud).items, []);
});

test('a damaged templates file is moved aside, not deleted', () => {
  const ud = userData();
  fs.mkdirSync(path.join(ud, 'story-setup'), { recursive: true });
  fs.writeFileSync(path.join(ud, 'story-setup', 'templates.json'), '{ not json');
  const r = S.loadUser(ud);
  assert.deepEqual(r.items, []);
  assert.match(r.problems[0], /moved aside/);
  assert.ok(fs.readdirSync(path.join(ud, 'story-setup')).some(f => f.startsWith('templates.json.corrupt-')));
});

test('templates join the library for every novel (scores, check) and survive a library reload; the hash stays the library\'s', async () => {
  const ud = userData();
  const { t } = await myLadder();
  S.saveUser(ud, t, lib);
  const merged = S.withUser(S.load(), S.loadUser(ud).items);   // a fresh load stands for a library update
  assert.equal(merged.hash, lib.hash);
  assert.ok(merged.byKind.ladder.some((/** @type {any} */ x) => x.id === 'mine.ladder.my-grades'));
  assert.ok(blueprint.check(blueprint.fresh(lib), merged).scores.ladder.some((/** @type {any} */ s) => s.id === 'mine.ladder.my-grades'));
  const { pick } = await ui();
  const bp = pick(blueprint.fresh(lib), 'step.ladder', merged.byId.get('mine.ladder.my-grades'));
  assert.equal(bp.ladder.costs, 'Years of risk');                 // deep-copied into the Blueprint
  assert.ok(Blueprint.safeParse(bp).success);
});

test('"updated": a re-saved template or a newer library card is reported; acknowledging moves the reference only', async () => {
  const ud = userData();
  const { t } = await myLadder();
  S.saveUser(ud, t, lib);
  const { pick, acceptUpdates } = await ui();
  let bp = pick(blueprint.fresh(lib), 'step.ladder', S.withUser(lib, S.loadUser(ud).items).byId.get('mine.ladder.my-grades'));
  bp = { ...bp, genres: [{ fromTemplate: ref('genre.academy', 0), role: 'primary' }] };   // an older library version
  S.saveUser(ud, { ...t, summary: 'Changed' }, lib);
  const merged = S.withUser(lib, S.loadUser(ud).items);
  const up = blueprint.updated(bp, merged);
  assert.deepEqual(up.map(u => [u.id, u.from, u.to]), [['genre.academy', 0, 1], ['mine.ladder.my-grades', 1, 2]]);
  const after = acceptUpdates(bp, up);
  assert.deepEqual(blueprint.updated(after, merged), []);
  assert.deepEqual(after.ladder.tiers, bp.ladder.tiers, 'the Blueprint keeps its own values');
});

test('system and universe templates carry the author\'s dial and size', async () => {
  const { pick, setSlot, setUniverse, templateFrom } = await ui();
  let bp = pick(blueprint.fresh(lib), 'step.system', lib.byId.get('system.integrated-multiverse'));
  bp = setSlot(bp, 'step.system', 'crunch', 'crunchy');
  const sys = templateFrom(bp, 'system', 'step.system', lib.byId, 'Crunchy multiverse');
  assert.equal(sys.slots.find((/** @type {any} */ s) => s.key === 'crunch').default, 'crunchy');
  bp = setUniverse(pick(bp, 'step.universe', lib.byId.get('universe.tower')), { worlds: 2, regions: 5, floors: 40 });
  const uni = templateFrom(bp, 'universe', 'step.universe', lib.byId, '');
  assert.equal(uni.name, `My ${lib.byId.get('universe.tower').name}`);
  assert.deepEqual([uni.worlds, uni.regions, uni.slots.find((/** @type {any} */ s) => s.key === 'floors').default], [2, 5, 40]);
  for (const x of [sys, uni]) assert.ok(StoryItem.safeParse({ ...x, version: 1, source: 'user' }).success, x.id);
  assert.equal(pick(blueprint.fresh(lib), 'step.universe', { ...uni, version: 1 }).universe.floors, 40);
});
