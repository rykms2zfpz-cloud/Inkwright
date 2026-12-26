// ADR 171, step 1: two marks in the Story Bible. "**Secret:** …" is for the author, the planner and the director, never for
// the call that writes prose. A heading that ends in "(resting since chapter N)" is switched off: no AI reads its block.
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const canon = require('../electron/core/canon.cjs');
const director = require('../electron/core/director.cjs');
const pipeline = require('../electron/core/pipeline.cjs');
const bible = require('../electron/builders/storyBible.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const FILE = 'Story Bible.md';
const dirs = [];
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-marks-')); dirs.push(d); return createNovel(d, 'Marks'); };

const PLAIN = '# Story Bible\n\n## 3. Characters\n\n### Mara\n- **Age:** 29\n- **Fate:** drowns at the lock\n\n## 7. Factions\n\n### Romance\n- **Stage:** lovers\n';
const MARKED = `# Story Bible

## 3. Characters

### Mara
- **Age:** 29
- **Secret:** Fate: HIDDEN1 drowns at the lock
  HIDDEN2 on the second line
  - HIDDEN3 below it
- **Look:** SEEN1 tall

> **Secret:** HIDDEN4 in a quote

### Romance (resting since chapter 212)
- **Stage:** ASLEEP1 lovers
- **To fill:** Pace: how fast?

#### Scenes
\`\`\`
## ASLEEP2 not a heading
\`\`\`
ASLEEP3

### Teo
SEEN2 a smuggler
`;
const novelWith = (now, base = null) => {
  const n = temp();
  if (base != null) { n.writeData('brief.md', '# Brief\n\nPOV: Mara, close third.'); n.writeData(`planning-base/${FILE}`, base); }
  n.write(FILE, now);
  return n;
};
const has = (text, words) => words.filter(w => String(text).includes(w));
const HIDDEN = ['HIDDEN1', 'HIDDEN2', 'HIDDEN3', 'HIDDEN4'], ASLEEP = ['ASLEEP1', 'ASLEEP2', 'ASLEEP3', 'resting since'], SEEN = ['SEEN1', 'SEEN2'];

test('what the writer may read: no secret, with everything that belongs to it, and no resting block', () => {
  const t = canon.known(MARKED);
  assert.deepEqual([has(t, HIDDEN), has(t, ASLEEP), has(t, SEEN)], [[], [], SEEN]);
  assert.deepEqual(has(canon.facts(MARKED).map(f => f.line).join('\n'), [...HIDDEN, ...ASLEEP]), []);
});

test('the planner and the director read secrets, still marked, and no resting block', () => {
  const t = canon.known(MARKED, { secrets: true });
  assert.deepEqual([has(t, HIDDEN), has(t, ASLEEP), has(t, SEEN)], [HIDDEN, [], SEEN]);
  assert.match(t, /\*\*Secret:\*\*/);
});

test('the ways to write a secret, and what is none', () => {
  for (const l of ['**Secret:** X', '- **Secret**: X', '* **secret:** X', '1. **Secret:** X', '- __Secret:__ X', '- **Secrets** (who knows what): X', '- **Secrets:** X']) assert.equal(canon.known(l).trim(), '', l);
  for (const l of ['- **Secret society:** X', 'A secret: X', '- **Age:** 3 (a secret)']) assert.equal(canon.known(l), l);
  assert.equal(canon.known('- **Secret:** X\n\nAnother paragraph.').trim(), 'Another paragraph.');
  assert.equal(canon.known('- **Secret:** X\n\n  still X\n- Y').trim(), '- Y');
  assert.equal(canon.known('## A (resting)\nX\n## B\nY\r\n').trim(), '## B\nY');
});

test('both marks in a planned novel: nothing hidden in the changes the writer gets', () => {
  const n = novelWith(MARKED, PLAIN);
  const open = canon.changes(n), all = canon.changes(n, { secrets: true });
  assert.deepEqual([has(open, HIDDEN), has(open, ASLEEP), has(open, SEEN)], [[], [], SEEN]);
  assert.deepEqual([has(all, HIDDEN), has(all, ASLEEP)], [HIDDEN, []]);
  assert.ok(!/drowns|lovers/.test(open), 'the old wording of a line that is a secret now is not told as "removed"');
  assert.ok(!/REMOVED[^\n]*lovers/.test(all), 'a resting line is not "no longer true"');
});

test('a block the plan knows and that rests now: the AI hears that it rests, not what is in it', () => {
  const rests = PLAIN.replace('### Romance', '### Romance (resting since chapter 212)');
  for (const o of [{}, { secrets: true }]) {
    const c = canon.changes(novelWith(rests, PLAIN), o);
    assert.match(c, /RESTING[^\n]*Romance/);
    assert.ok(!/lovers/.test(c));
  }
  assert.equal(canon.changes(novelWith(PLAIN, rests)).trim(), '- Story Bible › Factions › Romance: Stage: lovers', 'awake again: its lines are news');
});

test('a line that only got the mark: the director hears that it is secret now, the writer hears nothing', () => {
  const n = novelWith(PLAIN.replace('- **Fate:**', '- **Secret:** Fate:'), PLAIN);
  assert.match(canon.changes(n, { secrets: true }), /Mara: Secret: Fate: drowns/);
  assert.equal(canon.changes(n), '');
});

test('the local writer and a rewrite never get a secret; the director does', () => {
  for (const n of [novelWith(MARKED, PLAIN), novelWith(MARKED)]) {
    const c = director.context(n);
    assert.deepEqual(has(c.rules + JSON.stringify(c.codex), [...HIDDEN, ...ASLEEP]), []);
    assert.deepEqual(has(c.brief + c.changes, HIDDEN), HIDDEN);
    assert.deepEqual(has(c.brief + c.changes, ASLEEP), []);
    assert.deepEqual(has(director.factsFor(n, 'Mara and Teo'), [...HIDDEN, ...ASLEEP]), []);
  }
});

test('Write next: the plan call may see secrets, the calls that write prose may not', () => {
  for (const n of [novelWith(MARKED, PLAIN), novelWith(MARKED)]) {
    n.write('Series Planning.md', '# Plan\n\n- **Secret:** HIDDEN9\n\n## Old (resting since chapter 3)\nASLEEP9\n');
    n.write('Lore.md', '# Lore\n\n- **Secret:** HIDDEN8\n- SEEN8\n');
    const text = o => pipeline.referenceBlocks(n, { arc: null }, 'lore', o).map(b => b.text).join('\n');
    assert.deepEqual(has(text(), [...HIDDEN, 'HIDDEN8', 'HIDDEN9', 'ASLEEP9', ...ASLEEP]), []);
    assert.deepEqual(has(text(), ['SEEN8']), ['SEEN8']);
    assert.deepEqual(has(text({ secrets: true }), HIDDEN), HIDDEN);
    assert.deepEqual(has(text({ secrets: true }), [...ASLEEP, 'ASLEEP9']), []);
  }
});

test('brainstorm, notes desk and the first reading of an adopted novel leave out what rests', () => {
  const n = novelWith(MARKED);
  assert.deepEqual(has(bible.facts(n), ASLEEP), []);
  assert.deepEqual(has(require('../electron/core/notes.cjs').context(n), ASLEEP), []);
  assert.deepEqual(has(require('../electron/core/planner.cjs').adoptMessage(n), ASLEEP), []);
});

test('no gap is asked for in a resting block', () => {
  assert.equal(bible.gaps(novelWith(MARKED)).filter(g => g.label === 'Pace').length, 0);
  assert.equal(bible.gaps(novelWith(MARKED.replace(' (resting since chapter 212)', ''))).filter(g => g.label === 'Pace').length, 1);
});

test('a character who rests is not exported a second time, and secrets stay out of a sheet made from the bible', () => {
  const lib = require('../electron/builders/templates.cjs').loadAll(), planner = require('../electron/core/planner.cjs');
  const n = temp();
  require('../electron/builders/sheets.cjs').save(n, { id: 'wren', name: 'Wren', ancestry: [{ race: 'human', share: 1 }] }, lib);
  const p = bible.preview(n, lib, planner.blank);
  bible.apply(n, lib, { stamp: p.stamp, take: Object.fromEntries(p.blocks.map(b => [b.key, b.changes.map((_, i) => i)])) }, planner.blank);
  n.write(FILE, n.read(FILE).replace('### Wren', '### Wren (resting since chapter 9)'));
  assert.deepEqual(bible.preview(n, lib, planner.blank).blocks.map(b => [b.key, b.state]).filter(b => b[0] === 'character:wren'), [['character:wren', 'same']]);
  const known = require('../electron/builders/importCast.cjs').known(novelWith(MARKED), lib);
  assert.deepEqual(known.map(c => c.name), ['Mara', 'Teo']);
  assert.deepEqual(has(JSON.stringify(known), [...HIDDEN, ...ASLEEP]), []);
});

test('an age in a secret still reaches the sheet, for the age check', () => {
  const lib = require('../electron/builders/templates.cjs').loadAll();
  const known = require('../electron/builders/importCast.cjs').known(novelWith('# B\n\n## 3. Characters\n\n### Mara\n- **Look:** tall\n- **Secret:** HIDDEN1, age: 16\n'), lib);
  assert.deepEqual(known.map(c => [c.name, c.age]), [['Mara', 16]]);
  assert.ok(!JSON.stringify(known).includes('HIDDEN1'));
});

test('the “Secrets” of a character in the plan stay with the director, also when nobody put them on the roadmap', () => {
  const n = novelWith(PLAIN, PLAIN);
  n.store('setup.json', { title: 'T', lists: { characters: [{ name: 'Mara', fields: { look: 'SEEN1', secrets: 'HIDDEN1' } }] } });
  const blocks = o => pipeline.referenceBlocks(n, { arc: null }, 'mara', o).filter(b => /^Character/.test(b.label)).map(b => b.text).join();
  assert.match(blocks(), /SEEN1/);
  assert.ok(!blocks().includes('HIDDEN1') && blocks({ secrets: true }).includes('HIDDEN1'));
  const c = director.context(n);
  assert.ok(JSON.stringify(c.codex).includes('SEEN1') && !JSON.stringify(c.codex).includes('HIDDEN1') && c.digest.includes('HIDDEN1'));
});

test('the finished prompts of Write next: secrets only in the private plan', async () => {
  const llm = require('../electron/ai/llm.cjs'), real = llm.complete, seen = [];
  const plan = { title: 'Lock', ending_type: 'question', scenes: [{ summary: 'Mara waits.', words: 1500, break_before: false }], system_windows: [], canon_risks: [] };
  llm.complete = async o => { seen.push(`${o.system}\n${o.prompt}`); if (seen.length > 1) throw new Error('enough'); return { value: plan }; };
  try {
    const job = { signal: new AbortController().signal, say() {}, setStage() {}, token() {}, result: null };
    await assert.rejects(pipeline.writeChapter(novelWith(MARKED, PLAIN), job, {}), /enough/);
  } finally { llm.complete = real; }
  assert.equal(seen.length, 2);
  assert.deepEqual([has(seen[0], HIDDEN), has(seen[0], ASLEEP)], [HIDDEN, []]);
  assert.deepEqual([has(seen[1], HIDDEN), has(seen[1], ASLEEP), has(seen[1], SEEN)], [[], [], SEEN]);
});

test('the finished prompts of a draft: the director knows the secrets, no beat of the local writer does', async () => {
  const direct = [], write = [], beats = [{ goal: 'Mara waits', words: 500 }, { goal: 'Teo comes', words: 500 }];
  await director.draftChapter(novelWith(MARKED, PLAIN), {}, { model: 'mistral-nemo:12b', helper: async () => ({ minorRisk: 'none' }),
    direct: async o => { if (o.guard?.purpose === 'canon-check') return { conflicts: [] }; direct.push(`${o.system}\n${o.prompt}`); return { title: 'Lock', scenes: [{ summary: 'Mara and Teo meet.', cast: ['Mara', 'Teo'], mature: 'none', words: 1000, beats }] }; },
    write: async r => { write.push(JSON.stringify(r)); return 'She waited by the lock and counted lamps. '.repeat(60); } });
  assert.ok(direct.length && write.length);
  assert.deepEqual([has(direct[0], HIDDEN), has(direct[0], ASLEEP)], [HIDDEN, []]);
  for (const w of write) assert.deepEqual([has(w, HIDDEN), has(w, ASLEEP)], [[], []]);
  assert.ok(write.some(w => w.includes('SEEN1')));
});

test('no code hands the raw Story Bible to an AI: every reader goes through canon.cjs', () => {
  // these work on the file for the author: the export, and the cast import (it reads known() for the text, all of it for ages)
  const own = new Set(['builders/storyBible.cjs', 'builders/importCast.cjs', 'core/canon.cjs']);
  const root = require('node:url').fileURLToPath(new URL('../electron', import.meta.url)), bad = [];
  for (const f of fs.readdirSync(root, { recursive: true }).map(x => String(x).replace(/\\/g, '/')).filter(x => x.endsWith('.cjs') && !own.has(x)))
    fs.readFileSync(path.join(root, f), 'utf8').split('\n').forEach((l, i) => { for (const m of l.matchAll(/(.{0,60})\.read\('(?:Story Bible|Series Planning)\.md'\)/g)) if (!/known\(\w+$/.test(m[1])) bad.push(`${f}:${i + 1}`); });
  assert.deepEqual(bad, []);
});
