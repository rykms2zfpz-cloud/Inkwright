// Skill suggestions, clash warnings and the "used too early" check (Builders M14 item 11, ADR 075).
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const advice = require('../electron/builders/skillAdvice.cjs');
const skills = require('../electron/builders/skills.cjs');
const powers = require('../electron/builders/powers.cjs');
const sheets = require('../electron/builders/sheets.cjs');
const continuity = require('../electron/core/continuity.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();
const { clashes } = await import('../src/skillRules.js');

const dirs = [];
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const temp = (...ids) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-advice-')); dirs.push(d); const n = createNovel(d, 'Advice'); if (ids.length) powers.start(n, { ids }, lib); return n; };
const wren = (more = {}) => ({ schemaVersion: 1, id: 'wren', name: 'Wren', aliases: [], ancestry: [{ race: 'human', share: 1, regions: [] }], traits: [], handicaps: [], skills: [], ...more });
const stats = { STR: 10, AGI: 10, VIT: 10, INT: 10, WIS: 10, PER: 10, CHA: 10, MAN: 10 };

test('only possible skills: for every system and rank, each hard condition holds', () => {
  for (const sys of lib.powerSystems.keys()) {
    const l = skills.library(temp(sys), lib);
    l.ranks.forEach((r, i) => { for (const k of advice.eligible(wren({ rank: r.id }), l, stats, 1)) {
      assert.ok(l.ranks.findIndex(x => x.id === k.rank) <= i, `${sys} ${k.id}`);
      assert.deepEqual([k.prerequisites.skills, k.prerequisites.traits], [[], []]);
      for (const [s, n] of Object.entries(k.prerequisites.stats)) assert.ok(stats[s] >= n);
    } });
  }
});

test('what is known opens the next skill, in its chapters only; what is on the sheet is not offered; affinities narrow', () => {
  const l = skills.library(temp('cultivation'), lib), ids = (s, ch = 5) => advice.eligible(wren({ rank: 'immortal-ascension', ...s }), l, stats, ch).map(k => k.id);
  assert.ok(!ids({}).includes('golden-bell-shield'));
  const iron = more => ({ skills: [{ skill: 'iron-skin-art', status: 'known', ...more }] });
  assert.ok(ids(iron()).includes('golden-bell-shield') && !ids(iron()).includes('iron-skin-art'));
  assert.ok(!ids(iron({ fromChapter: 9 })).includes('golden-bell-shield'));
  assert.ok(!ids(iron({ untilChapter: 4 })).includes('golden-bell-shield'));
  assert.ok(!ids({ skills: [{ skill: 'iron-skin-art', status: 'planned' }] }).includes('golden-bell-shield'));
  assert.ok(!ids({ affinities: ['water'] }).includes('qi-blade') && ids({ affinities: ['metal'] }).includes('qi-blade'));
  assert.throws(() => advice.eligible(wren(), l, stats, 1), /Choose the rank Wren has now/);
});

test('the AI only chooses: other ids, doubles and wild chapters are dropped or put right; free text with sexual wording stays out', async () => {
  const n = temp('cultivation');
  let asked = '';
  const ask = async q => { asked = q.prompt; return { cards: [
    { skill: 'qi-blade', why: ' A  blade of her own. ', chapter: 9999, risk: 'Too easy a win.' }, { skill: 'qi-blade', why: 'again', risk: '' },
    { skill: 'fireball', why: 'not in this system', risk: '' }, { skill: 'sword-domain', why: 'far above her rank', risk: '' }, 'nonsense'] }; };
  const r = await advice.suggest(n, wren({ rank: 'qi-condensation', role: 'keeper of the bells' }), lib, { by: 'claude', ask });
  assert.deepEqual(r.cards, [{ skill: 'qi-blade', name: 'Qi Blade', effect: 'Extend qi along a weapon edge.', why: 'A blade of her own.', chapter: 1, risk: 'Too easy a win.' }]);
  assert.match(asked, /keeper of the bells/);
  assert.match(asked, /Wren \(sex not given: write "they"\)/);
  assert.doesNotMatch(asked, /sword-domain/);
  const at = async chapter => (await advice.suggest(n, wren({ rank: 'qi-condensation' }), lib, { by: 'local', ask: async () => ({ cards: [{ skill: 'qi-blade', why: 'x', risk: '', chapter }] }) })).cards[0].chapter;
  assert.deepEqual([await at(6), await at(0), await at(undefined)], [6, 1, 1], 'a novel without an outline keeps the chapter proposed');
  await advice.suggest(n, wren({ rank: 'qi-condensation', role: 'has explicit sex with the captain' }), lib, { by: 'claude', ask });
  assert.doesNotMatch(asked, /captain|THE POWER SYSTEM/);
  await assert.rejects(advice.suggest(n, wren({ rank: 'mortal' }), lib, { by: 'local', ask: async () => ({ cards: [{ skill: 'nope', why: 'x', risk: '' }] }) }), /no skill/i);
});

test('clash warnings: rank, missing and later prerequisites, opposed elements once', () => {
  const l = skills.library(temp('cultivation'), lib), t = s => clashes(wren(s), l).map(c => c.text).join('\n');
  assert.match(t({ rank: 'mortal', skills: [{ skill: 'qi-blade', status: 'known' }] }), /Qi Blade needs the rank Qi Condensation; Wren is Mortal/);
  assert.equal(t({ rank: 'mortal', skills: [{ skill: 'qi-blade', status: 'planned' }] }), '', 'a plan may be above the rank');
  const both = (a, b) => t({ skills: [{ skill: 'golden-bell-shield', status: 'known', fromChapter: a }, ...(b === undefined ? [] : [{ skill: 'iron-skin-art', status: 'known', fromChapter: b }])] });
  assert.match(both(3), /needs Iron Skin Art first, which Wren doesn't have/);
  assert.match(both(3, 7), /only comes in chapter 7/);
  assert.equal(both(7, 3), '');
  const el = a => ({ id: a, name: a, type: 'x', rank: '', affinities: [a], evolvesInto: [], prerequisites: { skills: [] } });
  const two = clashes(wren({ skills: [{ skill: 'fire', status: 'known' }, { skill: 'water', status: 'known' }] }), { ranks: [], affinities: [{ id: 'fire', name: 'Fire', opposes: ['water'] }, { id: 'water', name: 'Water', opposes: ['fire'] }], skills: [el('fire'), el('water')] });
  assert.equal(two.length, 1);
});

/** A novel where Wren gets Qi Blade in chapter 5 and Bram has it from the start. */
function seeded() {
  const n = temp('cultivation');
  sheets.save(n, wren({ aliases: ['the lamplighter'], skills: [{ skill: 'qi-blade', status: 'planned', fromChapter: 5, untilChapter: 8 }] }), lib);
  sheets.save(n, { ...wren(), id: 'bram', name: 'Bram', skills: [{ skill: 'qi-blade', status: 'known' }] }, lib);
  return n;
}
const found = (n, number, text, flashback = false) => continuity.afterChapter(n, { number, text, flashback }).issues.filter(i => i.kind === 'skill');

test('used too early: the seeded chapter is flagged with its sentence, and stays quiet once the chapter has come', () => {
  const n = seeded(), text = 'The gate held.\n\nWren set her feet. She raised the lamp hook and let Qi Blade run along the iron.\n\nThe gate broke.';
  const [i, more] = found(n, 3, text);
  assert.equal(more, undefined);
  assert.deepEqual([i.severity, i.quote], ['warn', 'She raised the lamp hook and let Qi Blade run along the iron.']);
  assert.match(i.message, /Wren seems to use Qi Blade here, but gets it in chapter 5/);
  assert.equal(found(n, 5, text).length, 0);
  assert.match(found(n, 9, text)[0].message, /only until chapter 8/);
  assert.equal(found(n, 3, text, true).length, 0, 'a flashback is not checked');
});

test('used too early: no false alarm for someone who has it, for wishes and memories, or for other words', () => {
  const n = seeded();
  for (const t of ['Bram let Qi Blade run along his axe while Wren watched.', 'Wren wanted Qi Blade more than bread.', 'Wren remembered the Qi Blade of the old master.', 'Wren had qi, and a blade.', 'Qi Blade was a word on a scroll.'])
    assert.deepEqual(found(n, 3, t), [], t);
  const k = skills.save(n, { name: 'Dash' }, lib);
  sheets.save(n, { ...sheets.get(n, 'wren'), skills: [{ skill: k.id, status: 'planned', fromChapter: 5 }] }, lib);
  assert.deepEqual(found(n, 3, 'Wren pointed. Dash across the yard, she told them.'), []);
  assert.equal(found(n, 3, 'Wren used Dash and was gone.').length, 1);
  assert.equal(found(n, 3, 'Wren grinned.\n[Dash activated for Wren]').length, 1);
});

test('used too early: the main character in first person; a novel without sheets is as before', () => {
  const n = seeded();
  continuity.afterChapter(n, { number: 1, text: 'Wren woke.' });
  const s = continuity.load(n); s.entities.wren = { id: 'wren', name: 'Wren', kind: 'character', aliases: [], status: 'alive', fields: {} }; s.main = 'wren'; continuity.save(n, s);
  assert.equal(found(n, 3, 'I let Qi Blade run along the iron.').length, 1);
  assert.equal(found(n, 3, 'I ducked. Bram let Qi Blade run along his axe.').length, 0);
  assert.deepEqual(advice.timed(temp(), () => assert.fail('the templates are not needed')), []);
});

test('the stat window shows the rank by name', () => {
  const n = temp('cultivation');
  assert.match(sheets.preview(n, wren({ rank: 'qi-condensation' }), null, lib).block, /Rank: Qi Condensation/);
  assert.match(sheets.preview(temp(), wren({ rank: 'old-rank' }), null, lib).block, /Rank: old-rank/);
});
