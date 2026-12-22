// Export to Story Bible (Builders M14b, ADR 076): builder data goes under the numbered headings; the author's lines win.
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const bible = require('../electron/builders/storyBible.cjs');
const sheets = require('../electron/builders/sheets.cjs');
const powers = require('../electron/builders/powers.cjs');
const planner = require('../electron/core/planner.cjs');
const canon = require('../electron/core/canon.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();

const dirs = [];
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-bible-')); dirs.push(d); return createNovel(d, 'Lamps'); };
const FILE = 'Story Bible.md';
const look = n => bible.preview(n, lib, planner.blank);
const person = (n, id, more = {}) => sheets.save(n, { id, name: id[0].toUpperCase() + id.slice(1), ancestry: [{ race: 'human', share: 1 }], ...more }, lib).sheet;
/** Ticks everything (or what `on` says) and exports. */
const run = (n, on = () => true) => { const p = look(n); return bible.apply(n, lib, { stamp: p.stamp, take: Object.fromEntries(p.blocks.map(b => [b.key, b.changes.map((c, i) => i).filter(i => on(b, b.changes[i]))])) }, planner.blank); };
const block = (n, key) => look(n).blocks.find(b => b.key === key);
/** The text between a heading and the next one of that depth or higher. */
const part = (t, h) => { const ls = t.split('\n'), a = ls.findIndex(l => l === h || l.startsWith(`${h} `)); assert.ok(a >= 0, h); const d = h.match(/^#+/)[0].length; const b = ls.findIndex((l, i) => i > a && /^#+ /.test(l) && l.match(/^#+/)[0].length <= d); return ls.slice(a, b < 0 ? undefined : b).join('\n'); };
const cast = n => { person(n, 'tamsin', { age: 20 }); return person(n, 'wren', { age: 34, role: 'lamplighter', ancestry: [{ race: 'human', share: 0.5 }, { race: 'high-elf', share: 0.5 }], look: { description: 'Short copper hair.' }, rank: 'qi-condensation',
  skills: [{ skill: 'qi-blade', status: 'known', fromChapter: 3 }], relations: [{ to: 'tamsin', type: 'ally' }] }); };

test('a novel with only builder data: a new Story Bible with all numbered headings, each block in its section', () => {
  const n = temp();
  powers.start(n, { ids: ['cultivation'] }, lib); cast(n);
  assert.deepEqual(look(n).blocks.map(b => [b.key, b.section, b.state]), [['powers', 2, 'new'], ['races', 2, 'new'], ['skills', 2, 'new'], ['character:tamsin', 3, 'new'], ['character:wren', 3, 'new']]);
  assert.equal(n.exists(FILE), false, 'looking writes nothing');
  assert.equal(run(n).blocks, 5);
  const t = n.read(FILE);
  assert.deepEqual(t.match(/^## \d+\. /gm), Array.from({ length: 16 }, (_, i) => `## ${i + 1}. `), 'the template’s headings, in order');
  assert.match(part(t, '## 2. World rules'), /### Power system\n- \*\*Name:\*\*[\s\S]*### Races and peoples\n[\s\S]*High elf[\s\S]*### Skills and techniques\n[\s\S]*Qi Blade[^\n]*Used by: Wren\./);
  assert.equal(part(t, '### Wren').trim(), ['### Wren', '- **Role in story:** lamplighter', '- **Age / birthday:** 34', '- **Race:** Human 50%, High elf 50%', '- **Appearance:** Short copper hair.',
    '- **Skills / power level:** Rank: Qi Condensation. Skills: Qi Blade (from chapter 3).', '- **Relationships:** Tamsin (Ally)', '- **To fill:** Want (conscious goal): what are they after, and know it?', '- **To fill:** Need: what do they really have to learn or get?',
    '- **To fill:** Wound / lie they believe: what happened to them, and what false idea did it leave?'].join('\n'));
  assert.deepEqual([n.wordsToday().mine, n.streak()], [0, 0], 'an export is not writing');
  assert.ok(look(n).blocks.every(b => b.state === 'same'), 'a second export has nothing to do');
  assert.throws(() => run(n), /Nothing is ticked/);
});

test('the author’s line stays unless they tick the new one; the builders’ version is in History', () => {
  const n = temp(), w = cast(n);
  run(n);
  n.write(FILE, n.read(FILE).replace('Short copper hair.', 'Copper hair, cut with a knife.').replace('- **Role in story:** lamplighter', '- **Role in story:** lamplighter\n- Counts everything twice.'));
  assert.equal(block(n, 'character:wren').state, 'same', 'an edit by hand is not something to export');
  sheets.save(n, { ...w, age: 35, look: { description: 'Grey hair.' } }, lib);
  const b = block(n, 'character:wren');
  assert.deepEqual(b.changes.map(c => [c.del[0], c.add[0], c.clash]), [['- **Age / birthday:** 34', '- **Age / birthday:** 35', false], ['- **Appearance:** Copper hair, cut with a knife.', '- **Appearance:** Grey hair.', true]]);
  run(n, (_, c) => !c.clash);
  const t = part(n.read(FILE), '### Wren');
  assert.match(t, /34|35/); assert.ok(t.includes('birthday:** 35') && t.includes('cut with a knife') && t.includes('Counts everything twice.') && !t.includes('Grey hair'));
  assert.ok(n.versions().some(v => n.versionText(v).includes('Grey hair.')), 'the refused line is in History');
  assert.equal(block(n, 'character:wren').state, 'same', 'a refused line is not offered again');
});

test('a block from the plan is filled up, not doubled; its own lines win', () => {
  const n = temp(); cast(n);
  n.write(FILE, '# Bible\n\n## 3. Characters — main cast\n\n### Wren (30)\n- **Age / birthday:** 30\n- **Want (conscious goal):** The forty-second lamp.\n\n---\n\n## 5. Relationships\nNone.\n');
  const b = block(n, 'character:wren');
  assert.deepEqual(b.changes.filter(c => c.clash).map(c => c.add), [['- **Age / birthday:** 34']]);
  run(n, (_, c) => !c.clash);
  const t = n.read(FILE);
  assert.equal(t.match(/^### Wren/gm).length, 1);
  assert.match(part(t, '### Wren'), /birthday:\*\* 30\n- \*\*Want \(conscious goal\):\*\* The forty-second lamp\.\n- \*\*Role in story:\*\* lamplighter/);
  assert.ok(t.indexOf('## 2. World rules') < t.indexOf('## 3. '), 'a missing section is put where it belongs');
  assert.ok(t.endsWith('## 5. Relationships\nNone.\n'));
});

test('a Story Bible without numbers keeps its own headings', () => {
  const n = temp(); cast(n);
  const before = fs.readFileSync('resources/sample-novel/Story Bible.md', 'utf8').replace(/\r\n/g, '\n');
  n.write(FILE, before); run(n);
  const t = n.read(FILE);
  assert.ok(!/^## \d/m.test(t));
  assert.ok(part(t, '## Characters').includes('### Wren') && part(t, '## World rules').includes('### Races and peoples'));
  for (const l of before.split('\n')) assert.ok(t.includes(l));
});

test('rename, delete, and a block the author took out', () => {
  const n = temp(), w = cast(n);
  run(n);
  sheets.save(n, { ...w, name: 'Renn' }, lib);
  run(n);
  let t = n.read(FILE);
  assert.ok(/^### Renn$/m.test(t) && !/^### Wren$/m.test(t));
  sheets.remove(n, 'tamsin');
  assert.deepEqual([block(n, 'character:tamsin').state, block(n, 'character:tamsin').changes[0].clash], ['gone', true]);
  run(n);
  t = n.read(FILE);
  assert.ok(!/^### Tamsin$/m.test(t) && /^### Renn$/m.test(t));
  n.write(FILE, t.replace(part(t, '### Renn'), ''));
  assert.equal(block(n, 'character:wren').state, 'deleted');
});

test('a review that is out of date is refused, and nothing is written', () => {
  const n = temp(), w = cast(n);
  const old = look(n);
  sheets.save(n, { ...w, age: 40 }, lib);
  assert.throws(() => bible.apply(n, lib, { stamp: old.stamp, take: { 'character:wren': [0] } }, planner.blank), { code: 'BIBLE_STALE' });
  assert.equal(n.exists(FILE), false);
});

test('sexual wording and unchecked drafts are left out, and said', () => {
  const n = temp(), w = cast(n);
  sheets.save(n, { ...w, look: { description: 'She had sex with him, naked and moaning.' } }, lib);
  sheets.saveDraft(n, { id: 'pip', name: 'Pip', ancestry: [{ race: 'human', share: 1 }] }, lib);
  const p = look(n);
  assert.deepEqual([p.left, p.drafts], [['Wren'], ['Pip']]);
  assert.ok(!JSON.stringify(p.blocks).match(/moaning|Pip/));
});

test('planning after an export merges into the file, and an adopted novel’s new file takes the blocks as new', () => {
  const n = temp(); cast(n); run(n);
  const s = planner.fresh('Lamps');
  s.lists.characters = [{ name: 'Orla', fields: { role: 'Bell keeper' } }];
  n.store('setup.json', s);
  n.write(FILE, planner.keepAuthorEdits(n, FILE, planner.render('Story Bible', s), false));
  const t = n.read(FILE);
  for (const h of ['### Wren', '### Tamsin', '### Orla']) assert.equal(t.split('\n').filter(l => l === h).length, 1, h);
  n.write(FILE, planner.keepAuthorEdits(n, FILE, planner.render('Story Bible', s), true));
  assert.equal(block(n, 'character:wren').state, 'new');
});

test('the writers get the author’s own edits before the exported lines', () => {
  const n = temp(); cast(n);
  const s = '# Story Bible\n\n## 3. Characters\n\n## 14. Hard rules\n1. No lamp lights itself.\n';
  n.writeData('brief.md', 'Brief'); n.writeData(`planning-base/${FILE}`, s); n.write(FILE, s);
  run(n);
  n.write(FILE, n.read(FILE).replace('No lamp lights itself.', 'No lamp lights itself twice.'));
  const c = canon.changes(n).split('\n');
  assert.match(c[0], /lights itself twice/);
  assert.ok(c.some(l => l.includes('Role in story: lamplighter')));
});

const names = n => bible.gaps(n).map(g => `${g.title}/${g.label}`);
test('gaps: marked in the export, listed, filled by the author, and never asked for again', () => {
  const n = temp(); powers.start(n, { ids: ['cultivation'] }, lib);
  person(n, 'wren', { age: 34, psych: { text: { core: 'Want: to light the last lamp' } } });
  run(n);
  const all = names(n);
  assert.deepEqual(all.slice(-3), ['Power system/What makes it yours', 'Wren/Need', 'Wren/Wound / lie they believe'], 'Want stands on the Psychology tab');
  assert.ok(all.includes('Series core/Logline') && !all.some(x => /Power \/ magic|Progression|<Name>/.test(x)), 'the template’s empty lines count, not what the export covers');
  const need = bible.gaps(n).find(g => g.label === 'Need');
  bible.fill(n, need, 'To stop\ncounting.');
  assert.match(part(n.read(FILE), '### Wren'), /- \*\*Need:\*\* To stop counting\./);
  assert.ok(!names(n).includes('Wren/Need'));
  assert.throws(() => bible.fill(n, need, 'Again'), { code: 'BIBLE_STALE' });
  assert.equal(block(n, 'character:wren').state, 'same');
  n.write(FILE, n.read(FILE).split('\n').filter(l => !l.includes('Wound / lie')).join('\n'));
  assert.equal(block(n, 'character:wren').state, 'same', 'a gap the author deleted stays away');
  n.store('setup.json', planner.fresh('Lamps'));
  assert.deepEqual(names(n), ['Power system/What makes it yours'], 'with a plan, the planning session asks for the rest');
});

test('gaps: a block from the plan that has the answer is not asked; an own “To fill” line counts too', () => {
  const n = temp(); cast(n);
  n.write(FILE, '## 3. Characters — main cast\n\n### Wren\n- **Want (conscious goal):** The lamp.\n\n## 6. Places\n**To fill:** Who built the wall?\n');
  run(n, b => b.key === 'character:wren');
  assert.deepEqual(names(n), ['Wren/Need', 'Wren/Wound / lie they believe', 'Places/']);
  bible.fill(n, bible.gaps(n)[2], 'Nobody knows.');
  assert.ok(n.read(FILE).includes('## 6. Places\n- Nobody knows.'));
});

test('gaps are no facts for any AI; the brainstorm gets the block around the gap, without sexual lines', () => {
  const n = temp(); cast(n); run(n);
  assert.match(n.read(FILE), /To fill:/);
  assert.ok(!/To fill/.test(canon.known(n.read(FILE))) && !/To fill/.test(bible.facts(n)));
  assert.ok(!JSON.stringify(require('../electron/core/pipeline.cjs').referenceBlocks(n, { arc: null }, '')).includes('To fill'));
  n.write(FILE, n.read(FILE).replace('### Wren\n', '### Wren\n- She had sex with him, naked and moaning.\n'));
  const c = bible.gapCard(n, bible.gaps(n).find(g => g.title === 'Wren' && g.label === 'Need'));
  assert.equal(c.question, 'Wren: Need: what do they really have to learn or get?');
  assert.ok(c.topic.startsWith('gap-Wren') && c.problem.includes('Role in story: lamplighter') && !/moaning|To fill|###/.test(c.problem));
});
