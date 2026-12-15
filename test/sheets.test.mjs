// Character sheets (M12 PR 3, ADR 055): stored per id in .margin/inkwright/cast/, bridged to the codex (two-way, the
// author's codex edits win) and to the ledger (stats per chapter), and turned into a stat-status block (ADR 042).
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const sheets = require('../electron/builders/sheets.cjs');
const templates = require('../electron/builders/templates.cjs');
const statblock = require('../electron/core/statblock.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const lib = templates.loadAll();
const temp = () => createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-cast-')));
const MARA = { schemaVersion: 1, id: 'mara', name: 'Mara Vell', aliases: ['Mara'], age: 34, sex: 'female', role: 'Lighthouse keeper',
  ancestry: [{ race: 'high-elf', share: 1 }], look: { description: 'Tall, grey-eyed, salt-white hair in a braid.' } };
const codexOf = novel => novel.load('inkwright/codex.json', []);

test('a sheet round-trips through the novel folder; keys a newer Inkwright wrote survive; bad sheets are refused in plain words', () => {
  const novel = temp();
  const r = sheets.save(novel, { ...MARA, futureField: { kept: true } }, lib);
  assert.equal(r.sheet.id, 'mara');
  assert.ok(fs.existsSync(path.join(novel.dir, 'inkwright', 'cast', 'mara.json')));
  const back = sheets.get(novel, 'mara');
  assert.deepEqual(back.futureField, { kept: true });
  assert.equal(back.outfit, 'base-layer', 'the coverage layer is the default');
  assert.ok(back.updatedAt);
  assert.deepEqual(sheets.list(novel).map(s => [s.id, s.name]), [['mara', 'Mara Vell']]);
  assert.equal(sheets.get(novel, 'nobody'), null);
  assert.throws(() => sheets.save(novel, { ...MARA, id: 'Mara Vell' }, lib), /id/);
  assert.throws(() => sheets.save(novel, { ...MARA, ancestry: [] }, lib), /ancestry/i);
  assert.throws(() => sheets.save(novel, { ...MARA, id: 'x', ancestry: [{ race: 'no-such-race', share: 1 }] }, lib), /Unknown race "no-such-race"/);
  assert.throws(() => sheets.get(novel, '../settings'), /id/);
});

test('codex bridge: saving makes or links the character\'s codex entry with age and appearance; its own text stays the author\'s', () => {
  const novel = temp();
  novel.store('inkwright/codex.json', [{ id: 'teo', name: 'Teo', kind: 'character', aliases: [], activation: 'mention', priority: 5, tokenBudget: 300, text: 'A smuggler.', progressions: [] }]);
  const r = sheets.save(novel, MARA, lib);
  const e = codexOf(novel).find(x => x.name === 'Mara Vell');
  assert.equal(r.sheet.codexId, e.id);
  assert.equal(e.sheetId, 'mara');
  assert.equal(e.kind, 'character');
  assert.deepEqual(e.aliases, ['Mara']);
  assert.equal(e.age, 34);
  assert.equal(e.appearance, 'Tall, grey-eyed, salt-white hair in a braid.');
  assert.match(e.text, /Lighthouse keeper/);
  // an entry the author already had is linked, not duplicated, and its text is left alone
  sheets.save(novel, { ...MARA, id: 'teo', name: 'Teo', aliases: [], age: 29, sex: 'male', role: '', look: {} }, lib);
  const teo = codexOf(novel).filter(x => x.name === 'Teo');
  assert.equal(teo.length, 1);
  assert.equal(teo[0].text, 'A smuggler.');
  assert.equal(teo[0].age, 29);
  assert.match(teo[0].appearance, /High elf/i, 'without a description, the appearance comes from race and body');
});

test('codex bridge: the author\'s codex edit wins, and a clash with the sheet is reported', () => {
  const novel = temp();
  sheets.save(novel, MARA, lib);
  const edit = patch => novel.store('inkwright/codex.json', codexOf(novel).map(x => x.sheetId === 'mara' ? { ...x, ...patch } : x));
  edit({ age: 35 });
  // the sheet still says 34 (unchanged): the codex value comes over without a clash
  let r = sheets.save(novel, sheets.get(novel, 'mara'), lib);
  assert.equal(r.sheet.age, 35);
  assert.deepEqual(r.conflicts, []);
  // both changed: the codex wins and the clash is reported
  edit({ appearance: 'Short, dark-haired.' });
  r = sheets.save(novel, { ...sheets.get(novel, 'mara'), look: { description: 'Tall, with a scar.' } }, lib);
  assert.equal(r.sheet.look.description, 'Short, dark-haired.');
  assert.deepEqual(r.conflicts, [{ field: 'appearance', sheet: 'Tall, with a scar.', codex: 'Short, dark-haired.' }]);
  assert.equal(sheets.get(novel, 'mara').look.description, 'Short, dark-haired.');
});

test('deleting a sheet leaves the codex entry (unlinked) and keeps a backup copy', () => {
  const novel = temp();
  sheets.save(novel, MARA, lib);
  sheets.remove(novel, 'mara');
  assert.equal(sheets.get(novel, 'mara'), null);
  assert.deepEqual(sheets.list(novel), []);
  const e = codexOf(novel).find(x => x.name === 'Mara Vell');
  assert.ok(e, 'the codex entry stays');
  assert.equal(e.sheetId, undefined);
  assert.ok(fs.readdirSync(novel.backupDir).some(f => f.includes('mara')), 'a backup of the sheet is kept');
  assert.throws(() => sheets.remove(novel, 'mara'), /no character/i);
});

test('stats per chapter: the ledger\'s changes up to that chapter override the sheet; integration comes from the ledger too', () => {
  const novel = temp();
  sheets.save(novel, { ...MARA, ancestry: [{ race: 'human', share: 1 }] }, lib);
  novel.store('ledger.json', { current: { Mara: { Strength: 13, Mana: 30, Integration: '40%' } }, items: [], perChapter: [
    { chapter: 'Ch 3', changes: 'Mara Strength +2; Mara Mana → 30', note: '' },
    { chapter: 'Ch 5', changes: 'Mara Strength +1; Mara Integration → 40%; Teo Strength +9', note: '' },
  ] });
  assert.deepEqual(sheets.ledgerAt(novel, sheets.get(novel, 'mara'), 4), { ledger: { STR: 12, MAN: 30 } });
  assert.deepEqual(sheets.ledgerAt(novel, sheets.get(novel, 'mara'), 2), { ledger: { STR: 10 } }, 'Mana was only set later: not known yet');
  assert.deepEqual(sheets.ledgerAt(novel, sheets.get(novel, 'mara'), 9), { ledger: { STR: 13, MAN: 30 }, integration: 0.4 });
  const r = sheets.resolve(novel, 'mara', 4, lib);
  assert.equal(r.stats.STR, 12);
  assert.equal(r.stats.AGI, 10);
  assert.equal(r.breakdown.STR.at(-1).label, 'Set by the story (ledger)');
  assert.equal(sheets.resolve(novel, 'mara', null, lib).stats.STR, 13, 'no chapter: the current values');
});

test('the sheet becomes a stat-status block in the ADR 042 format', () => {
  const novel = temp();
  sheets.save(novel, MARA, lib);
  const r = sheets.resolve(novel, 'mara', null, lib);
  assert.match(r.block, /^```stat-status\n\[Status\]\nName: Mara Vell\n---\nStrength: 8\n/);
  const parsed = statblock.parse(r.block.replace(/^```stat-status\n|\n```$/g, ''), 'stat-status');
  assert.ok(parsed.rows.some(x => 'label' in x && x.label === 'Race' && x.value === 'High elf'));
  assert.ok(parsed.rows.some(x => 'label' in x && x.label === 'Mana' && x.value === '13'));
});

test('the sheets module writes to the same codex file the codex reads', () => {
  assert.equal(sheets.CODEX, require('../electron/core/codex.cjs').STORE);
});

test('preview: an unsaved sheet resolves with the ledger, without saving anything; a broken one gives a plain sentence', () => {
  const novel = temp();
  novel.store('ledger.json', { current: { Mara: { Strength: 20 } }, items: [], perChapter: [{ chapter: 'Ch 2', changes: 'Mara Strength +10', note: '' }] });
  const r = sheets.preview(novel, { ...MARA, ancestry: [{ race: 'dragonkin', share: 1 }] }, 1, lib);
  assert.equal(r.stats.STR, 10, 'the ledger at chapter 1');
  assert.equal(r.stats.VIT, 13, 'dragonkin +3');
  assert.match(r.block, /Race: Dragonkin/);
  assert.equal(sheets.preview(novel, { ...MARA, ancestry: [{ race: 'dragonkin', share: 1 }] }, null, lib).stats.STR, 20);
  assert.deepEqual(sheets.list(novel), [], 'nothing saved');
  assert.throws(() => sheets.preview(novel, { ...MARA, ancestry: [{ race: 'no-such', share: 1 }] }, null, lib), /Unknown race "no-such"/);
});

test('a new sheet: an id from the name that no other character has', () => {
  const novel = temp();
  assert.equal(sheets.newId(novel, 'Mara Vell'), 'mara-vell');
  sheets.save(novel, { ...MARA, id: 'mara-vell' }, lib);
  assert.equal(sheets.newId(novel, 'Mara  Vell!'), 'mara-vell-2');
  assert.equal(sheets.newId(novel, 'Ærin Ölund'), 'aerin-olund');
  assert.equal(sheets.newId(novel, '???'), 'character');
});
