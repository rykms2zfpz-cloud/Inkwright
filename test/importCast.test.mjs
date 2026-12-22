// "Import cast" (Builders M13 item 7, ADR 073): characters the novel knows become draft sheets; nothing else changes.
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const imp = require('../electron/builders/importCast.cjs');
const sheets = require('../electron/builders/sheets.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();

const dirs = [];
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-import-')); dirs.push(d); return createNovel(d, 'Import'); };
const CODEX = 'inkwright/codex.json';
const races = c => c.ancestry.map(a => a.race);

test('the sample novel’s cast imports from its Story Bible', () => {
  const n = temp();
  n.write('Story Bible.md', fs.readFileSync('resources/sample-novel/Story Bible.md', 'utf8'));
  const all = imp.known(n, lib);
  assert.deepEqual(all.map(c => [c.name, c.age]), [['Wren', 19], ['Tamsin', 20], ['Admiral', undefined], ['The keeper', undefined]]);
  assert.deepEqual(all.map(c => c.raceWord), ['', '', '', ''], 'nobody’s race is named');
  imp.make(n, all, lib);
  assert.deepEqual(sheets.list(n).map(s => [s.name, s.age, s.draft]), [['Admiral', undefined, true], ['Tamsin', 20, true], ['The keeper', undefined, true], ['Wren', 19, true]]);
  assert.match(sheets.get(n, 'wren').notes, /^From the Story Bible: lamplighter, third of her family\./);
  assert.deepEqual(imp.known(n, lib), [], 'nobody is offered twice');
});

test('sources are joined by name; the codex wins for age and look; other lists and explicit no-shows stay out', () => {
  const n = temp();
  n.store(CODEX, [{ id: 'orla', name: 'Orla Finch', kind: 'character', aliases: ['The Bell'], text: 'Keeps the bells.', age: 40, appearance: 'A tall half-elf woman.' }, { id: 'quay', name: 'The Quay', kind: 'place', text: '' }]);
  n.store('setup.json', { lists: { characters: [{ name: 'orla finch', fields: { age: '38', look: 'Short.', role: 'Bell keeper' } }, { name: 'Bram Teal', fields: { age: 'late forties', look: 'A broad dwarf with a grey beard' } }],
    antagonists: [{ name: 'The Harbour Council', fields: {} }] } });
  n.store('roadmap.json', { nodes: [{ kind: 'character', title: 'The Bell' }, { kind: 'character', title: 'Pip', proposed: true }, { kind: 'place', title: 'Deep' }], links: [] });
  const all = imp.known(n, lib);
  assert.deepEqual(all.map(c => [c.name, c.suggested]), [['Orla Finch', true], ['Bram Teal', true], ['The Harbour Council', false]]);
  const [orla, bram] = all;
  assert.deepEqual([orla.age, orla.look, orla.role, orla.sex, orla.from], [40, 'A tall half-elf woman.', 'Bell keeper', 'female', ['Codex', 'Plan', 'Roadmap']]);
  assert.deepEqual([races(orla), orla.raceWord], [['human', 'high-elf'], 'half-elf']);
  assert.deepEqual([races(bram), bram.age, bram.ageText], [['dwarf'], undefined, 'late forties']);
});

test('a draft leaves the codex alone; saving it makes a normal sheet, where the codex’s age and look win', () => {
  const n = temp();
  const codex = [{ id: 'bram', name: 'Bram', kind: 'character', aliases: [], text: 'Mine.', age: 41, appearance: 'My own words.' }];
  n.store(CODEX, codex);
  imp.make(n, [{ name: 'Bram', race: 'dwarf' }, { name: 'Nobody known' }], lib);
  assert.deepEqual(n.load(CODEX, null), codex);
  const [draft] = sheets.list(n);
  assert.deepEqual([sheets.list(n).length, races(draft), draft.draft, draft.codexId], [1, ['dwarf'], true, 'bram']);
  const { sheet } = sheets.save(n, { ...draft, look: { description: 'Another look.' } }, lib);
  assert.equal(sheet.draft, undefined);
  assert.equal(sheet.look.description, 'My own words.');
  const e = n.load(CODEX, null)[0];
  assert.deepEqual([e.text, e.age, e.appearance], ['Mine.', 41, 'My own words.']);
});

test('an age that is no number is kept in the notes, a person of 16 stays 16', () => {
  const n = temp();
  n.store('setup.json', { lists: { characters: [{ name: 'A', fields: { age: 'late forties' } }, { name: 'B', fields: { age: '16' } }] } });
  const [a, b] = imp.make(n, [{ name: 'A' }, { name: 'B' }], lib);
  assert.deepEqual([a.age, a.notes, b.age, b.notes], [undefined, 'Age, as written so far: late forties', 16, '']);
});

test('races: named ones are found, everyday words are not mistaken for one', () => {
  const g = t => { const r = imp.guessRace(t, lib); return [r.ancestry.map(a => a.race).join('+'), r.word]; };
  assert.deepEqual(g('A dark elf smuggler'), ['dark-elf', 'dark elf']);
  assert.deepEqual(g('An elf who hunts orcs'), ['high-elf', 'elf']);
  assert.deepEqual(g('A half-orc, scarred'), ['human+orc', 'half-orc']);
  assert.equal(g('A cat-kin thief')[1], 'cat-kin');
  assert.equal(g('He is a shade.')[1], 'shade');
  for (const t of ['She sits in the shade.', 'He swings a giant sword.', 'He keeps a cat.', 'Works for himself, a shelf maker.', '']) assert.deepEqual(g(t), ['human', ''], t);
});

test('a hand-written Story Bible: numbered headings and one sub-heading per person', () => {
  const md = '# Bible\n\n## 3. Main Characters\n\n### Orla Finch (38)\nLook: tall.\n\n### Bram Teal\n- **Age:** 41\n- **Want:** the rope\n\n### Relationships\nThey trade.\n\n## 4. World\n- **Bells**: twelve\n\n## Supporting cast\n* **Teo** — a smuggler\n';
  assert.deepEqual(imp.fromMarkdown(md).map(c => [c.name, c.age]), [['Orla Finch', '38'], ['Bram Teal', '41'], ['Teo', '']]);
});
