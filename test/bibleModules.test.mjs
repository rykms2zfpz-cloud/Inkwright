// Bible modules (ADR 171): the shipped files load, a wrong file is refused with a sentence that names the mistake, and a
// story setup suggests the modules that fit it.
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bm = require('../electron/core/bibleModules.cjs');
const rules = require('../electron/core/setupRules.cjs');
const setup = require('../electron/core/storySetup.cjs').load();

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iw-modules-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const loadWith = (...files) => {
  const dir = path.join(tmp, String(n++));
  fs.mkdirSync(dir);
  files.forEach((f, i) => fs.writeFileSync(path.join(dir, `${i}.json`), typeof f === 'string' ? f : JSON.stringify(f)));
  return bm.load(dir, setup);
};
const field = (o = {}) => ({ id: 'x.a', label: 'Label A', ask: 'what is it?', level: 'core', writer: 'mentioned', ...o });
const module = (o = {}) => ({ kind: 'bible-module', id: 'bible.x', version: 1, order: 1, title: 'X', summary: 'About x.', activateIf: { fact: 'tags', op: 'contains', value: 'cultivation' },
  sections: [{ id: 'x.s', section: 17, title: 'Part', level: 'core', fields: [field()] }], ...o });

test('the shipped modules load, in order, and the hash is stable', () => {
  const lib = bm.load();
  assert.deepEqual(lib.modules.map(m => m.id).slice(0, 2), ['bible.known-world', 'bible.cultivation']);
  assert.equal(lib.hash, bm.load().hash);
  for (const m of lib.modules) {
    assert.ok(bm.fieldsOf(m).filter(f => f.level === 'core').length <= 8, `${m.id}: a lean start asks for few things`);
    assert.ok(m.checks.length, `${m.id} has a check`);
  }
});

test('a wrong file is refused, with the file and the mistake', () => {
  assert.equal(loadWith(module()).modules.length, 1);
  const section = o => module({ sections: [{ id: 'x.s', section: 17, title: 'Part', level: 'core', fields: [field()], ...o }] });
  for (const [files, says] of [
    [['{ nope'], /0\.json: not valid JSON/],
    [[module({ extra: 1 })], /0\.json: .*[Uu]nrecognized key/],
    [[module({ id: 'reinc.originalFate' })], /lower-case words/],
    [[module({ id: 'x.y' })], /starts with "bible\."/],
    [[section({ section: 9 })], /0\.json: sections\.0\.section/],
    [[module(), module()], /1\.json: id "bible\.x" is already used in 0\.json/],
    [[module(), module({ id: 'bible.y', sections: [{ id: 'y.s', section: 17, title: 'part', level: 'core', fields: [field({ id: 'y.a' })] }] })], /title "part" in section 17 is already used/],
    [[module({ suggests: ['bible.gone'] })], /unknown module "bible\.gone"/],
    [[module({ activateIf: { fact: 'genres', op: 'contains', value: 'cultivation' } })], /unknown fact "genres"/],
    [[module({ activateIf: { any: [{ fact: 'tropes.want', op: 'contains', value: 'transmigration' }] } })], /asks for "transmigration", which "tropes\.want" can never be/],
    [[module({ activateIf: { fact: 'tags', operator: 'contains', value: 'cultivation' } })], /activateIf/],
    [[section({ fields: [] })], /either fields or one repeated line/],
    [[section({ fields: [field({ secret: true })] })], /a secret has "writer": "never"/],
    [[section({ fields: [field({ writer: 'never' })] })], /and only a secret/],
    [[section({ fields: [field({ type: 'select' })] })], /needs options/],
    [[section({ fields: [field({ type: 'select', options: ['a'], start: 'b' })] })], /starts with "b"/],
    [[section({ fields: [field({ stateOnly: true })] })], /must be tracked/],
    [[section({ fields: [field({ label: 'A: b' })] })], /no colon/],
    [[section({ fields: [field({ ask: 'say something' })] })], /must be a question/],
  ]) assert.throws(() => loadWith(...files), says);
});

const temp = () => { const dir = path.join(tmp, `n${n++}`); fs.mkdirSync(dir); return require('../electron/core/novel.cjs').createNovel(dir, 'Lamps'); };

test('nothing is on before the author ticks it; what they tick is kept per novel, and a damaged file is moved aside', () => {
  const lib = bm.load(), novel = temp(), facts = { tags: ['cultivation'] };
  const row = id => bm.list(novel, lib, facts).find(m => m.id === id);
  assert.deepEqual([row('bible.cultivation').fits, row('bible.cultivation').on, row('bible.known-world').fits], [true, false, false]);
  assert.deepEqual(bm.active(novel, lib), []);
  bm.set(novel, lib, 'bible.known-world', { on: true });
  bm.set(novel, lib, 'bible.cultivation', { on: true });
  assert.deepEqual(bm.active(novel, lib).map(x => x.module.id), ['bible.known-world', 'bible.cultivation']);
  const lean = row('bible.cultivation');
  assert.ok(lean.on && lean.more && !lean.full && lean.adds.some(a => /^Pills, treasures and money \(World rules\)$/.test(a)) && !lean.adds.some(a => /Dao/.test(a)) && lean.follows.includes('Realm'));
  bm.set(novel, lib, 'bible.cultivation', { full: true });
  assert.ok(row('bible.cultivation').adds.some(a => /Dao/.test(a)));
  bm.set(novel, lib, 'bible.known-world', { on: false });
  assert.deepEqual(bm.active(novel, lib).map(x => [x.module.id, x.full]), [['bible.cultivation', true]]);
  assert.throws(() => bm.set(novel, lib, 'bible.nope', { on: true }), /not in this version/);
  const file = novel.abs(`.margin/${bm.STORE}`);
  novel.store(bm.STORE, { schemaVersion: 1, modules: [...bm.used(novel), { id: 'bible.from-later', version: 3, status: 'active', since: 4 }] });
  bm.set(novel, lib, 'bible.cultivation', { full: false });
  assert.ok(bm.used(novel).some(x => x.id === 'bible.from-later'), 'a module of a newer Inkwright stays in the file');
  fs.writeFileSync(file, '{"modules": "x"}');
  assert.ok(Array.isArray(bm.used(novel)));
});

const bp = o => ({ genres: [], ...o });
const genre = id => ({ fromTemplate: { id, version: 1 }, role: 'primary' });
const arrival = (kind, knows) => ({ step: 'step.crossover', items: [{ values: [{ key: 'crossover', value: kind }, { key: 'knowledge', value: knows }] }] });
const ids = b => bm.suggested(bm.load(), rules.facts(b, setup)).map(m => m.id);

test('the setup suggests what fits: both for a cultivator reborn into a novel, none for a cosy shop', () => {
  assert.deepEqual(ids(bp({ genres: [genre('genre.cultivation')], picks: [arrival('story-world', 'canon')] })), ['bible.known-world', 'bible.cultivation']);
  assert.deepEqual(ids(bp({ genres: [genre('genre.cultivation')], picks: [arrival('reincarnated', 'modern')] })), ['bible.cultivation', 'bible.isekai'], 'reborn, but not into a story they know');
  assert.ok(ids(bp({ genres: [genre('genre.second-life')], tropes: [{ fromTemplate: { id: 'trope.doom-flags', version: 1 }, stance: 'want' }] })).includes('bible.known-world'));
  assert.ok(!ids(bp({ genres: [genre('genre.cozy')] })).some(x => /known-world|cultivation/.test(x)));
  assert.deepEqual(ids({}), []);
});
