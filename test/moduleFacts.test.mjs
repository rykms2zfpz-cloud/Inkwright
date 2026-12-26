// What the writer gets from the sections for the genre (ADR 171, step 7): little, fitting the scene, as it stands, no secret.
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const bm = require('../electron/core/bibleModules.cjs');
const ms = require('../electron/core/moduleState.cjs');
const facts = require('../electron/core/moduleFacts.cjs');
const canon = require('../electron/core/canon.cjs');
const director = require('../electron/core/director.cjs');
const { estTokens } = require('../electron/ai/promptBuilder.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const dirs = [], FILE = 'Story Bible.md';
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const person = (name, role, i) => `### ${name}\n- **Role:** ${role}\n- **Secret:** Fate in the original: HIDDEN fate ${i}\n- **Secret:** Role in the original: HIDDEN role ${i}\n- **Bottleneck:** LINE${i} a wall of fear that ${name} has carried since the winter of the red lanterns\n`;
const bible = (people, long = 1) => `# Bible

## 2. World rules

### Breakthroughs and tribulations
- **How a breakthrough works:** ${'It takes seven days in a sealed room, and nobody may be near. '.repeat(long)}
- **When it fails:** The meridians burn.

### Pills, treasures and money
- **Money:** Spirit stones; a Foundation Pill costs thirty.

## 3. Characters

${Array.from({ length: people }, (_, i) => person(i ? `Person${i} Name${i}` : 'Wren', i ? 'cultivator' : 'protagonist', i)).join('\n')}
## 17. Genre and trope notes

### The original story
- **What it was:** An otome game called Seven Lanterns.
- **Secret:** What it is about: HIDDEN plot
- **How much the hero knows:** Wren read only the first volume.

### Death flags and bad ends
- **Secret:** Bad end: The ball: HIDDEN accusation
`;
function novel(text, { chapters = 4, planned = true, on = ['known-world', 'cultivation'] } = {}) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-facts-')); dirs.push(d);
  const n = createNovel(d, 'Lamps');
  for (let i = 1; i <= chapters; i++) n.write(`Chapters/${String(i).padStart(3, '0')} - C${i}.md`, `# C${i}\n\nText ${i}.`);
  if (planned) { n.writeData('brief.md', '# Brief\n\nPOV: Wren, close third.'); n.writeData(`planning-base/${FILE}`, '# Bible\n'); }
  n.write(FILE, text);
  for (const id of on) { bm.set(n, bm.shipped(), `bible.${id}`, { on: true }); bm.set(n, bm.shipped(), `bible.${id}`, { full: true }); }
  return n;
}
const pick = (n, text, chapter = 4) => facts.select(facts.entries(n, chapter), { text });
const textOf = r => r.codex.map(c => `${c.name}\n${c.text}`).join('\n');
const set = (n, label, to, chapter) => ms.setByHand(n, { key: ms.followed(n).find(f => f.label === label).key, to, chapter });

test('a scene gets what it is about: its people, the things it speaks of, and always the basics about the hero’s knowledge', () => {
  const n = novel(bible(4)), t = textOf(pick(n, 'Wren sells a pill to Person2 at the gate.'));
  assert.match(t, /Seven Lanterns|first volume/); assert.match(t, /Foundation Pill/); assert.match(t, /LINE2/); assert.match(t, /LINE0/);
  assert.ok(!/LINE1|LINE3|meridians|HIDDEN/.test(t), t);
  const why = Object.fromEntries(pick(n, 'Wren sells a pill to Person2 at the gate.').rows.map(r => [r.name, r.reason]));
  assert.equal(why['Pills, treasures and money: Money'], 'the scene speaks of “pill”');
  assert.equal(why['Person1 Name1: Bottleneck'], 'Person1 Name1 is not in this scene');
  assert.match(textOf(pick(n, 'Her breakthrough begins.')), /seven days/);
});

test('under the limit in a small, a middle and a huge novel; the basics are kept', () => {
  for (const [people, long] of [[2, 1], [12, 3], [150, 12]]) {
    const n = novel(bible(people, long)), all = Array.from({ length: people }, (_, i) => (i ? `Person${i}` : 'Wren')).join(', ');
    const r = pick(n, `${all} speak of the breakthrough, pills, money and tribulations.`), t = textOf(r);
    const real = r.codex.reduce((a, c) => a + estTokens(`### ${c.name}\n${c.text}\n`), 0);
    assert.ok(real <= facts.LIMIT + 5, `${people} people: ${real} tokens`);
    assert.ok(/first volume/.test(t), 'a basic line that is always given');
    assert.ok(!/HIDDEN/.test(t));
    if (people > 12) assert.ok(r.rows.some(x => /left out: over the budget/.test(x.reason)));
  }
});

test('the state is the one before the chapter, never a later one', () => {
  const n = novel(bible(3));
  set(n, 'Person1 Name1: Knows who the hero really is', 'suspects', 3); set(n, 'Person1 Name1: Knows who the hero really is', 'yes', 5);
  set(n, 'Person1 Name1: Bottleneck', 'gone since the storm', 4);
  const at = c => textOf(pick(n, 'Person1 opens the door.', c));
  assert.match(at(2), /really is: no/); assert.match(at(3), /really is: suspects/); assert.match(at(3), /LINE1/);
  assert.match(at(4), /gone since the storm/); assert.ok(!/LINE1/.test(at(4))); assert.match(at(5), /really is: yes/);
});

test('the director knows how a secret stands, the writer’s rules and a rewrite do not, and nothing is said twice', () => {
  const n = novel(bible(3));
  set(n, 'Bad end: The ball', 'put off', 2); set(n, 'Person1 Name1: Knows who the hero really is', 'suspects', 3);
  const c = director.context(n);
  assert.match(c.standing, /Bad end: The ball: put off \(since chapter 2\)/); assert.match(c.standing, /suspects/);
  assert.ok(!/HIDDEN|put off|LINE1|Foundation Pill/.test(c.rules), 'section lines come scene by scene, not in the rules');
  assert.ok(/HIDDEN/.test(c.changes), 'the director still reads the author’s secrets');
  const rewrite = director.factsFor(n, 'Person1 buys a pill.');
  assert.match(rewrite, /Foundation Pill/); assert.ok(!/HIDDEN|suspects|LINE1/.test(rewrite), 'a rewrite doesn’t know its chapter, so nothing that changes');
  assert.match(facts.changed(n, 4), /suspects/); assert.ok(!/ball/.test(facts.changed(n, 4)));
});

test('the prompts of a whole draft: no secret, the facts of the scene, and why they are there', async () => {
  const n = novel(bible(3)), prompts = [], calls = [];
  const scene = { title: 'The gate', goal: 'sell the pill', setting: 'the gate', characters: ['Wren', 'Person1'], beats: [{ goal: 'Wren sells a pill to Person1', words: 400 }], mature: 'none', ends: 'She walks away.' };
  await director.draftChapter(n, {}, { model: 'mistral-nemo:12b', helper: async () => ({ minorRisk: 'none' }), onContext: c => calls.push(c),
    direct: async () => ({ title: 'T', summary: 'S', scenes: [scene, { ...scene, title: 'After' }] }), write: async o => { prompts.push(o.prompt); return 'Wren sold the pill and walked away from the gate. '.repeat(30); } });
  assert.ok(prompts.length);
  for (const p of prompts) { assert.ok(!/HIDDEN/.test(p)); assert.match(p, /Foundation Pill/); assert.match(p, /LINE1/); assert.ok(!/LINE2/.test(p)); }
  assert.ok(calls[0].codex.some(r => r.kind === 'section' && r.included && /pill/.test(r.reason)));
  assert.ok(calls.every(c => c.sections.codex <= 2200));
});

test('a novel without sections gets the same prompt parts as before', () => {
  const n = novel(bible(3), { on: [] }), c = director.context(n);
  assert.deepEqual([c.sections, c.standing], [[], '']);
  assert.match(c.rules, /Foundation Pill/, 'what the author wrote reaches the writer the usual way');
  assert.deepEqual(facts.select([], { text: 'x' }), { rows: [], codex: [], tokens: 0 });
  assert.equal(canon.changes(n), canon.changes(n, { skip: facts.isOurs(n) }));
});
