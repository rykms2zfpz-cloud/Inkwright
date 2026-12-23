// Story graph and Obsidian notes (ADR 031): one graph of the story, written as linked notes the author can open in
// Obsidian; the author's own writing in those notes survives every update, and the notes never become chapters.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vault = require('../electron/core/vault.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

function story() {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-vault-')));
  novel.store('setup.json', { title: 'The Keeper', lists: { characters: [{ name: 'Mara Venn', fields: { age: '34', look: 'copper hair', secret: 'never shown' } }] } });
  novel.write('Chapters/01 Storm.md', '# Storm\n\nMara ran to the lighthouse. Mara Venn shouted. The Brass Key was gone.');
  novel.write('Chapters/02 Calm.md', '# Calm\n\nNobody came to the lighthouse.');
  novel.write('Chapters/03 After.md', '# After\n\nQuiet.');
  novel.store('roadmap.json', { nodes: [
    { id: 'c1', kind: 'character', title: 'Mara Venn', aliases: ['Mara'], summary: 'Keeper of the light.' },
    { id: 'p1', kind: 'place', title: 'the lighthouse', summary: 'On the cliff.' },
    { id: 'i1', kind: 'item', title: 'The Brass Key' },
    { id: 'e1', kind: 'event', title: 'The wreck', chapter: 'Chapters/01 Storm.md' },
    { id: 't1', kind: 'thread', title: 'Who took the key?' },
    { id: 'x', kind: 'event', title: 'Maybe', proposed: true },
  ], links: [{ from: 'c1', to: 'e1', kind: 'involves' }, { from: 'p1', to: 'e1', kind: 'at' }, { from: 'e1', to: 't1', kind: 'plants' }] });
  novel.store('inkwright/codex.json', [{ name: 'The Old Tide', kind: 'lore', aliases: [], text: 'A legend.', activation: 'mention' }]);
  return novel;
}

test('the graph joins the Story Bible, the roadmap, the codex and the chapters, with who appears where', () => {
  const g = vault.graph(story());
  const ids = g.nodes.map(n => n.id);
  assert.ok(ids.includes('chapter:Chapters/01 Storm.md'));
  assert.ok(!ids.some(i => /maybe/.test(i)), 'proposed entries are left out');
  const mara = g.nodes.filter(n => n.title === 'Mara Venn');
  assert.equal(mara.length, 1, 'the Bible character and the roadmap character are one node');
  assert.equal(mara[0].summary, 'Keeper of the light.');
  assert.deepEqual(mara[0].fields, { age: '34', look: 'copper hair' });   // only the shown fields
  assert.ok(g.nodes.some(n => n.kind === 'lore' && n.title === 'The Old Tide'));
  const l = (from, to, kind) => g.links.find(x => x.from === from && x.to === to && x.kind === kind);
  assert.equal(l('chapter:Chapters/01 Storm.md', mara[0].id, 'mentions').weight, 2);   // "Mara" and "Mara Venn": two mentions, not three
  assert.ok(l('chapter:Chapters/02 Calm.md', 'place:the-lighthouse', 'mentions'));
  assert.ok(l('event:the-wreck', 'chapter:Chapters/01 Storm.md', 'in'));
  assert.ok(l(mara[0].id, 'event:the-wreck', 'involves'));
  assert.ok(l('event:the-wreck', 'thread:who-took-the-key', 'plants'));
});

test('notes are written with wikilinks and frontmatter; Story Notes never become chapters or reference material', () => {
  const novel = story();
  const r = vault.exportNotes(novel);
  assert.ok(r.notes >= 7);
  const mara = novel.read('Story Notes/Characters/Mara Venn.md');
  assert.match(mara, /^---\ntype: character\naliases: \["Mara"\]\ntags: \["inkwright\/character"\]\n---/);
  assert.match(mara, /\[\[Chapters\/01 Storm\|01 Storm\]\] \(2 mentions\)/);
  assert.match(mara, /- involves \[\[Story Notes\/Events\/The wreck\|The wreck\]\]/);
  assert.ok(!mara.includes('never shown'));
  assert.match(novel.read('Story Notes/Events/The wreck.md'), /\[\[Story Notes\/Places\/the lighthouse\|the lighthouse\]\] takes place at this/);
  assert.match(novel.read('Story Notes/The Keeper.md'), /## Chapters\n- \[\[Chapters\/01 Storm\|01 Storm\]\]/);
  assert.equal(novel.chapterFolder(), 'Chapters');   // seven notes in one folder still don't win
  assert.deepEqual(novel.chapters().map(c => c.name), ['01 Storm', '02 Calm', '03 After']);
  assert.ok(!novel.references().some(x => x.path.startsWith('Story Notes/')));
  // Obsidian colours, only because the folder had no Obsidian settings yet
  const cfg = JSON.parse(fs.readFileSync(path.join(novel.root, '.obsidian', 'graph.json'), 'utf8'));
  assert.ok(cfg.colorGroups.some(c => c.query === 'tag:#inkwright/character'));
});

test('the author’s own text in a note is kept; untouched notes of things gone from the story are removed; others stay', () => {
  const novel = story();
  vault.exportNotes(novel);
  const file = 'Story Notes/Characters/Mara Venn.md';
  novel.writeRaw(file, `${novel.read(file)}\nMy own idea: she fears boats.\n`);
  novel.writeRaw('Story Notes/Places/My map.md', 'Hand-made note.');   // the author's own file
  const map = novel.load('roadmap.json');
  map.nodes = map.nodes.filter(n => !['i1', 'p1'].includes(n.id));   // the key and the lighthouse leave the story
  map.links = map.links.filter(l => l.from !== 'p1');
  novel.store('roadmap.json', map);
  novel.write('Chapters/01 Storm.md', '# Storm\n\nMara ran. Mara slept.');
  novel.writeRaw('Story Notes/Places/the lighthouse.md', `${novel.read('Story Notes/Places/the lighthouse.md')}\nKeep this.\n`);
  const r = vault.exportNotes(novel);
  const mara = novel.read(file);
  assert.match(mara, /\(2 mentions\)/);                        // updated
  assert.match(mara, /<!-- inkwright:end -->\n\nMy own idea: she fears boats\.\n$/);   // kept
  assert.equal(novel.exists('Story Notes/Items/The Brass Key.md'), false);   // untouched: removed
  assert.equal(novel.exists('Story Notes/Places/the lighthouse.md'), true);   // written in: kept
  assert.equal(novel.read('Story Notes/Places/My map.md'), 'Hand-made note.');
  assert.deepEqual([r.removed, r.kept], [1, 1]);
});

test('a file with a note’s name that Inkwright didn’t make is never overwritten', () => {
  const novel = story();
  novel.writeRaw('Story Notes/Characters/Mara Venn.md', 'Mine, not Inkwright’s.');
  vault.exportNotes(novel);
  assert.equal(novel.read('Story Notes/Characters/Mara Venn.md'), 'Mine, not Inkwright’s.');
});

// ADR 083: people, factions and how they stand with each other
const F = require('../electron/world/factions.cjs');
const sheets = require('../electron/builders/sheets.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();
const { linksAt, mood, during } = await import('../src/relationships.js');
const sheet = (novel, id, name, relations = [], more = {}) => sheets.save(novel, { schemaVersion: 1, id, name, aliases: [], sex: 'other', role: 'Keeper', ancestry: [{ race: 'human', share: 1 }], relations, ...more }, lib);

test('people and factions join the graph once, with dated relationships that read well from both ends', () => {
  const novel = story();
  sheet(novel, 'mara', 'Mara', [{ to: 'tomas', type: 'friend', strength: 2 }, { to: 'tomas', type: 'enemy', strength: -3, fromChapter: 3 }]);   // "Mara" is an alias of Mara Venn
  sheet(novel, 'tomas', 'Tomas', [{ to: 'mara', type: 'mentor', strength: 1 }]);
  const guild = F.add(novel, { name: 'Tide Guild', kind: 'thieves-guild' }), crown = F.add(novel, { name: 'The Old Tide', kind: 'theocracy' });   // a lore entry of the codex
  F.save(novel, { ...F.list(novel)[0], notes: 'Smugglers.', members: [{ who: 'tomas', role: 'captain', fromChapter: 2, untilChapter: 5 }], relations: [{ to: crown, type: 'vassal' }] });
  const g = vault.graph(novel), one = t => { const n = g.nodes.filter(x => x.title === t); assert.equal(n.length, 1, t); return n[0]; };
  const mara = one('Mara Venn'), tomas = one('Tomas');
  assert.deepEqual([one('The Old Tide').kind, one('The Old Tide').summary, one('Tide Guild').summary], ['faction', 'A legend.', 'Smugglers.']);
  const ties = g.links.filter(l => ['relation', 'member'].includes(l.kind)), between = c => linksAt(ties, c).filter(l => l.from === mara.id && l.to === tomas.id).map(l => l.type);
  assert.deepEqual([between(0), between(2), between(3), between(9)], [['friend', 'enemy'], ['friend'], ['enemy'], ['enemy']]);
  const inGuild = c => linksAt(ties, c).some(l => l.kind === 'member');
  assert.deepEqual([1, 2, 5, 6].map(inGuild), [false, true, true, false]);
  assert.deepEqual([mood('friend'), mood('at-war'), mood('neutral'), during({ fromChapter: 2, untilChapter: 5 })], ['warm', 'cold', 'plain', 'chapters 2 to 5']);

  vault.exportNotes(novel);
  assert.match(novel.read('Story Notes/Factions/Tide Guild.md'), /- vassal: \[\[Story Notes\/Factions\/The Old Tide\|The Old Tide\]\]\n/);
  assert.match(novel.read('Story Notes/Factions/The Old Tide.md'), /- overlord: \[\[Story Notes\/Factions\/Tide Guild/);
  assert.match(novel.read('Story Notes/Characters/Tomas.md'), /- captain: \[\[.*Tide Guild\]\] \(chapters 2 to 5\)/);
  assert.match(novel.read('Story Notes/Characters/Mara Venn.md'), /- student: \[\[.*Tomas\]\]/);

  F.remove(novel, crown);
  assert.deepEqual([F.list(novel).length, F.list(novel)[0].relations, F.list(novel)[0].id], [1, [], guild]);
});

test('factions: no two with one name, a file from a newer version is left alone, and they reach the Story Bible', () => {
  const novel = story(), bible = require('../electron/builders/storyBible.cjs');
  sheet(novel, 'mara', 'Mara Venn');
  F.add(novel, { name: 'Tide Guild', kind: 'thieves-guild', seat: 'Harbour', members: [{ who: 'mara', role: 'spy', fromChapter: 4 }, { who: 'gone', role: '' }] });
  assert.throws(() => F.add(novel, { name: 'tide guild' }), /already a faction/);
  const b = bible.render(novel, lib).blocks.find(x => x.key === 'faction:tide-guild');
  assert.deepEqual([b.section, b.lines.slice(1)], [7, ['- **Seat:** Harbour', '- **Members:** Mara Venn (spy, from chapter 4)']]);
  novel.store(F.FILE, { schemaVersion: 99, factions: 'new' });
  assert.deepEqual([F.read(novel).problem, vault.graph(novel).nodes.some(n => n.kind === 'faction')], [true, false]);
  assert.throws(() => F.add(novel, { name: 'Other' }), /can’t be read/);
  assert.equal(novel.load(F.FILE, null).schemaVersion, 99);
});

test('a generated state joins the story with its relations to the states that are in it', () => {
  const novel = story(), view = { people: { states: [{ name: 'Velmora', type: 'theocracy', capital: 0 }, { name: 'Orm', type: 'tribal-confederation', capital: 1 }], towns: [{ name: 'Aldgate' }, { name: 'Ormhold' }], relations: [{ a: 0, b: 1, type: 'overlord' }] } };
  F.adopt(novel, view, 'saltmere', 0); F.adopt(novel, view, 'saltmere', 1);
  const [a, b] = F.list(novel);
  assert.deepEqual([a.seat, a.kind, a.relations, b.relations[0].to, b.relations[0].type], ['Aldgate', 'theocracy', [], a.id, 'vassal']);
  assert.throws(() => F.adopt(novel, view, 'saltmere', 1), /in the story already/);
});

test('a note the author wrote in stays when its entry leaves the story, also after more exports in between', () => {
  const novel = story(), rel = 'Story Notes/Items/The Brass Key.md';
  vault.exportNotes(novel);
  novel.writeRaw(rel, `${novel.read(rel)}\nMy own words.\n`);
  vault.exportNotes(novel);   // the note is up to date again, with the author's words in it
  novel.store('roadmap.json', { nodes: [], links: [] });
  const r = vault.exportNotes(novel);
  assert.ok(novel.exists(rel) && novel.read(rel).includes('My own words.'));
  assert.ok(r.kept >= 1);
});

test('a note whose marker lines the author took out is theirs: never written over', () => {
  const novel = story(), rel = 'Story Notes/Items/The Brass Key.md';
  vault.exportNotes(novel);
  novel.writeRaw(rel, novel.read(rel).replace(vault.END, 'My own ending.'));
  const mine = novel.read(rel);
  vault.exportNotes(novel); vault.exportNotes(novel);
  assert.equal(novel.read(rel), mine);
});
