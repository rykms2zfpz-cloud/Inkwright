// The catalogue of genre sections (ADR 171, step 9): which story asks for which module, and all of them together in one novel.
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
const bible = require('../electron/builders/storyBible.cjs');
const planner = require('../electron/core/planner.cjs');
const facts = require('../electron/core/moduleFacts.cjs');
const check = require('../electron/core/moduleCheck.cjs');
const state = require('../electron/core/moduleState.cjs');
const canon = require('../electron/core/canon.cjs');
const words = [require('../electron/ai/explicitWords.cjs').EXPLICIT, /\b(sex|sexual|naked|nude|aroused|kiss(es|ing)? .*bed)\b/i];
const { createNovel } = require('../electron/core/novel.cjs');
const templates = require('../electron/builders/templates.cjs').loadAll();

const dirs = [], FILE = 'Story Bible.md';
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const ref = (kind, id) => ({ fromTemplate: { id: `${kind}.${id}`, version: 1 } });
/** The modules a setup calls for, without "bible.". */
const calls = ({ genre = [], want = [], avoid = [], arrival, knows, system }) => bm.suggested(bm.load(), rules.facts({
  genres: genre.map((id, i) => ({ ...ref('genre', id), role: i ? 'secondary' : 'primary' })), tropes: [...want.map(id => ({ ...ref('trope', id), stance: 'want' })), ...avoid.map(id => ({ ...ref('trope', id), stance: 'avoid' }))],
  picks: [...(arrival ? [{ step: 'step.crossover', items: [{ fromTemplate: null, values: [{ key: 'crossover', value: arrival }, ...(knows ? [{ key: 'knowledge', value: knows }] : [])] }] }] : []),
    ...(system ? [{ step: 'step.system', items: [{ ...ref('system', system), values: [] }] }] : [])] }, setup)).map(m => m.id.slice(6));

test.each([
  ['an otome villainess', { genre: ['villain-lead'], arrival: 'villainess', knows: 'canon' }, ['known-world', 'villainess']],
  ['a LitRPG', { genre: ['litrpg'] }, ['system']],
  ['an apocalypse', { genre: ['system-apocalypse'] }, ['system']],
  ['a school of magic', { genre: ['academy'] }, ['academy']],
  ['a second chance', { genre: ['epic'], arrival: 'regression', knows: 'future' }, ['regression']],
  ['a time loop', { genre: ['time-loop'] }, ['regression']],
  ['summoned to another world', { genre: ['isekai'], arrival: 'summoned' }, ['isekai']],
  ['a villainess is not wanted', { genre: ['historical'], avoid: ['engagement-annulment'] }, []],
  ['a kingdom', { genre: ['kingdom'] }, ['realm-building']],
  ['a dungeon core', { genre: ['dungeon-core'] }, ['dungeon']],
  ['a dungeon as the System', { genre: ['historical'], system: 'dungeon-core' }, ['dungeon']],
  ['a love story', { genre: ['romantasy'], want: ['slow-burn'] }, ['romance']],
  ['reborn as a monster', { genre: ['monster-evolution'], want: ['reincarnated-as-a-monster'] }, ['new-body']],
  ['an epic', { genre: ['epic'] }, ['epic']],
  ['a space opera', { genre: ['space-opera'] }, ['science-fiction']],
  ['a locked room', { genre: ['historical'], want: ['locked-room'] }, ['mystery']],
  ['a haunted village', { genre: ['historical'], want: ['village-that-says-nothing'] }, ['horror']],
  ['magic in a city', { genre: ['urban-fantasy'] }, ['urban']],
  ['a cosy shop', { genre: ['cozy'] }, ['slice-of-life']],
  ['a sea story', { genre: ['sea'] }, []],
])('%s', (_, story, expected) => { const got = calls(story); assert.deepEqual(expected.filter(x => !got.includes(x)), [], got.join()); if (!expected.length) assert.deepEqual(got, []); });

test('every module: few basics, questions an author can answer, checks, and words that no filter stops', () => {
  const lib = bm.load();
  assert.equal(new Set(lib.modules.map(m => m.order)).size, lib.modules.length, 'the order is the same everywhere');
  for (const m of lib.modules) {
    const all = bm.fieldsOf(m), texts = [m.title, m.summary, ...m.sections.map(s => s.title), ...m.checks.map(c => c.text), ...all.flatMap(f => [f.label, f.ask, ...(f.options || [])])];
    for (const t of texts) { for (const w of words) assert.doesNotMatch(t, w); assert.doesNotMatch(t, /\*\*|resting|to fill/i); assert.equal(t, t.trim()); }
    assert.ok(m.checks.length >= 3, m.id);
    assert.ok(m.sections.some(s => s.level === 'core'), `${m.id}: something to see in a lean start`);
    for (const f of all) if (f.options) assert.equal(new Set(f.options.map(o => o.toLowerCase())).size, f.options.length, f.id);
  }
});

test('all modules in one novel: every section once, each line answered and read back, and the calls stay small', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-all-')); dirs.push(d);
  const n = createNovel(d, 'Lamps'), lib = bm.shipped();
  for (let i = 1; i <= 3; i++) n.write(`Chapters/00${i} - C${i}.md`, `# C${i}\n\nWren met Tamsin at the gate.`);
  n.write(FILE, '# Bible\n\n## 3. Characters\n\n### Wren\n- **Role:** protagonist\n\n### Tamsin\n- **Role:** knight\n');
  for (const m of lib.modules) { bm.set(n, lib, m.id, { on: true }); bm.set(n, lib, m.id, { full: true }); }
  const go = () => { const p = bible.preview(n, templates, planner.blank); bible.apply(n, templates, { stamp: p.stamp, take: Object.fromEntries(p.blocks.map(b => [b.key, b.changes.map((_c, i) => i)])) }, planner.blank); return p; };
  go();
  assert.ok(bible.preview(n, templates, planner.blank).blocks.every(b => b.state === 'same'), 'a second export has nothing to do');
  const t = n.read(FILE);
  for (const m of lib.modules) for (const s of m.sections) assert.equal(t.split('\n').filter(l => l === `### ${s.title}`).length, 1, s.title);
  let open = bible.gaps(n), k = 0;
  while (open.length && k < 400) { open = bible.fill(n, open[0], `Answer${k}: the gate of the old city stands open in winter`); k++; }   // fill gives back the new list
  open = bible.gaps(n);
  assert.deepEqual(open.map(g => g.label), []);
  const secret = lib.modules.flatMap(m => bm.fieldsOf(m)).filter(f => f.secret && !f.stateOnly).length, now = n.read(FILE);
  assert.equal((now.match(/\*\*Secret:\*\*/g) || []).length >= secret, true);
  assert.ok(!canon.known(now).includes('Secret'));
  const text = 'Wren and Tamsin stand at the gate of the old city in winter and speak of magic, ships, love and pills.', r = facts.select(facts.entries(n, 3), { text });
  assert.ok(r.tokens <= facts.LIMIT && r.codex.length > 0, `${r.tokens}`);
  const rows = state.stateAt(n, 3);
  assert.equal(new Set(rows.map(x => x.key)).size, rows.length, 'every followed line has its own key');
  assert.ok(check.ask(n, 3, text).prompt.length < 32000, 'the check of a chapter stays small');
}, 60000);   // about 300 safe saves, each flushed to disk: 14 to 24 s on a slow or busy disk, and the usual limit is 20
