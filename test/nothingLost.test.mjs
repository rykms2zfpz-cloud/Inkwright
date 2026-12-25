// What the audit of 24 December found (docs/OVERNIGHT-PLAN.md, L1 to L8 and W10): ways the author's text could get lost.
import { test, afterEach } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createNovel, sha } = require('../electron/core/novel.cjs');
const pipeline = require('../electron/core/pipeline.cjs');
const planner = require('../electron/core/planner.cjs');
const llm = require('../electron/ai/llm.cjs');

const revision = require('../electron/core/chapterRevision.cjs');
const novel = () => createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-lost-')), 'L');
const outside = (n, rel, text) => fs.writeFileSync(n.abs(rel), text);
const steps = (n, rel) => n.versions().filter(v => v.path === rel).map(v => ({ kind: v.kind, text: n.versionText(v) }));
const words = (k, w = 'word') => Array.from({ length: k }, (_, i) => `${w}${i}`).join(' ');
const complete = llm.complete;
afterEach(() => { llm.complete = complete; });

test('L1: text written by another program while Inkwright was closed is in History before anything replaces it', () => {
  const n = novel(), rel = n.nextChapterPath('A');
  n.write(rel, '# A\n\nOne.\n');
  outside(n, rel, '# A\n\nWritten in Obsidian.\n');
  n.write(rel, '# A\n\nOne again.\n');
  assert.deepEqual(steps(n, rel).map(s => s.text), ['# A\n\nOne.\n', '# A\n\nWritten in Obsidian.\n', '# A\n\nOne again.\n']);
  assert.equal(steps(n, rel)[1].kind, 'external');
});

test('L1: a text that History already has is not written down twice, also after a conflict', () => {
  const n = novel(), rel = n.nextChapterPath('A'), base = '# A\n\nOne.\n';
  n.write(rel, base);
  outside(n, rel, '# A\n\nTheirs.\n');
  assert.throws(() => n.write(rel, '# A\n\nMine.\n', 'edit', undefined, { baseHash: sha(base) }), e => e.code === 'FS_CONFLICT');
  const before = steps(n, rel).length;
  n.write(rel, '# A\n\nTheirs, and more.\n');
  assert.equal(steps(n, rel).length, before + 1);
});

test('L7: what is typed on after a merge builds on the text that was sent, so both sides stay', () => {
  const n = novel(), rel = n.nextChapterPath('A'), base = 'One.\n\nTwo.\n', sent = 'One.\n\nTwo, mine.\n';
  n.write(rel, base); outside(n, rel, 'One, from the Mac.\n\nTwo.\n');
  assert.throws(() => n.write(rel, sent, 'edit', undefined, { baseHash: sha(base) }), e => e.code === 'FS_MERGED');
  assert.throws(() => n.write(rel, 'One.\n\nTwo, mine too.\n', 'edit', undefined, { baseHash: sha(sent) }), e => e.code === 'FS_MERGED');
  assert.equal(n.read(rel).trim(), 'One, from the Mac.\n\nTwo, mine too.');
});

test('L2: a big deletion within ten minutes starts a new step, small ones do not', () => {
  const n = novel(), rel = n.nextChapterPath('A'), long = `# A\n\n${words(500)}\n`;
  n.write(rel, '# A\n'); n.write(rel, `# A\n\n${words(400)}\n`); n.write(rel, long);
  assert.equal(steps(n, rel).length, 1);   // typing goes on in one step
  n.write(rel, 'x\n');
  assert.deepEqual(steps(n, rel).map(s => s.text), [long, 'x\n']);
  n.write(rel, 'x y\n');
  assert.equal(steps(n, rel).length, 2);
});

test('L2: many small deletions add up, and nothing is counted twice', () => {
  const n = novel(), rel = n.nextChapterPath('A');
  n.write(rel, `${words(400)}\n`);
  for (let k = 380; k >= 100; k -= 20) n.write(rel, `${words(k)}\n`);
  const s = steps(n, rel);
  assert.ok(s.length >= 2 && s.length <= 4, `${s.length} steps`);
  assert.equal(s[0].text.split(' ').length >= 240, true);
  assert.equal(n.wordsToday().mine, 100);
});

test('L2: a rewrite by the AI starts a new step, so the words before it stay', () => {
  const n = novel(), rel = n.nextChapterPath('A');
  n.write(rel, '# A\n\nMy own sentence.\n');
  n.newStep(rel);
  n.write(rel, '# A\n\nIts sentence.\n');
  n.write(rel, '# A\n\nIts sentence. And mine.\n');
  assert.deepEqual(steps(n, rel).map(s => s.text), ['# A\n\nMy own sentence.\n', '# A\n\nIts sentence. And mine.\n']);
});

const job = () => ({ signal: new AbortController().signal, said: [], say(m) { this.said.push(m); }, setStage() {}, token() {}, result: null });
/** The model gives every scene back with `change`; `during` runs while it "thinks". */
const model = (change, during = () => {}) => { llm.complete = async o => { during(); const p = /"""\n([\s\S]*?)\n"""\s*$/.exec(o.prompt)?.[1] ?? o.prompt; return { value: change(p), usage: null }; }; };

test('L3: what the author types while a chapter is revised stays, together with the revision', async () => {
  const n = novel(), rel = n.nextChapterPath('A');
  n.write(rel, '# A\n\nMara walked home in the rain.\n\n* * *\n\nShe slept.\n');
  let once = true;
  model(t => t.replace('walked', 'ran'), () => { if (once) { once = false; n.write(rel, '# A\n\nMara walked home in the rain.\n\n* * *\n\nShe slept.\n\nTyped meanwhile.\n'); } });
  await pipeline.reviseChapter(n, rel, job());
  assert.match(n.read(rel), /Mara walked home/);   // it waits for the author (ADR 168)
  const w = revision.state(n, rel);
  await revision.decide(n, rel, { id: w.id, take: true, base: w.base, text: w.after });
  assert.match(n.read(rel), /Mara ran home/); assert.match(n.read(rel), /Typed meanwhile\./);
});

test('L3: when both changed the same words, the author’s stay and only the other changes are offered', async () => {
  const n = novel(), rel = n.nextChapterPath('A'), mine = '# A\n\nMara crawled home in the rain.\n\nShe slept.\n';
  n.write(rel, '# A\n\nMara walked home in the rain.\n\nShe slept.\n');
  model(t => t.replace('walked', 'ran').replace('slept', 'dozed'), () => n.write(rel, mine));
  await pipeline.reviseChapter(n, rel, job());
  assert.equal(n.read(rel), mine);
  const w = revision.state(n, rel);
  assert.deepEqual([w.after, w.yours], [mine.replace('slept', 'dozed'), 1]);
});

test('L5: what the author changes in the plan while the AI thinks wins over its answer', async () => {
  const n = novel();
  n.store('setup.json', { started: true, title: 'L', spark: '', topic: 'spark', card: { topic: 'spark' }, history: [], flags: [{ id: 'f1', about: 'x', note: 'y' }], edited: [], values: { 'core.premise': 'Old.', 'core.genre': 'Cozy' }, lists: { characters: [{ name: 'Mara', fields: { role: 'hero' } }, { name: 'Tomas', fields: {} }] } });
  llm.complete = async () => {
    const s = n.load('setup.json', null);
    s.values['core.premise'] = 'Typed by hand.'; s.edited = ['core.premise']; s.flags = [];
    s.lists.characters = [{ name: 'Mara', fields: { role: 'keeper' } }, { name: 'Wren', fields: {} }];
    n.store('setup.json', s);
    return { value: { react: 'ok', set: [], add: [], flags: [], next: { topic: 'spark', question: 'Next?', options: [] } } };
  };
  await planner.turn(n, '[MORE]');
  const s = n.load('setup.json', null);
  assert.equal(s.values['core.premise'], 'Typed by hand.'); assert.equal(s.values['core.genre'], 'Cozy');
  assert.deepEqual(s.lists.characters.map(e => [e.name, e.fields.role]), [['Mara', 'keeper'], ['Wren', undefined]]);
  assert.deepEqual([s.flags, s.edited], [[], ['core.premise']]);
  assert.equal(s.card.question, 'Next?');
});

test('L6: renaming a chapter whose heading is empty keeps its first paragraph', () => {
  const n = novel(), rel = n.nextChapterPath('A');
  n.write(rel, '# \n\nMara woke before the bell.\n\nSecond.\n');
  assert.equal(n.facts(rel).title, '');
  assert.equal(n.read(n.renameChapter(rel, 'The Bell')), '# The Bell\n\nMara woke before the bell.\n\nSecond.\n');
});

test('W10: renaming keeps the number of a chapter, however the file is named', () => {
  const cases = { 'Chapter 1': 'Chapter 1 - New', 'Chapter 1 – Dawn': 'Chapter 1 – New', '1. Dawn': '1. New', '01 Dawn': '01 New', '01': '01 - New', 'Kapitel 3. x': 'Kapitel 3. New', 'Chapter 002 - Dawn': 'Chapter 002 - New', 'Chapter 4 Dawn': 'Chapter 4 New',
    '1984': 'New', 'The 7 Swords': 'New', 'Arrival 2': 'New', Dawn: 'New' };
  for (const [from, to] of Object.entries(cases)) {
    const n = novel(); outside(n, `Chapters/${from}.md`, '# Dawn\n\nText.\n');
    assert.equal(n.renameChapter(`Chapters/${from}.md`, 'New'), `Chapters/${to}.md`, from);
  }
});

test('W10: a change of capitals only is a change', () => {
  const n = novel(), rel = n.nextChapterPath('the door'); n.write(rel, '# the door\n\nText.\n');
  const next = n.renameChapter(rel, 'The Door');
  assert.match(next, /The Door\.md$/); assert.deepEqual(n.chapterPaths(), [next]); assert.equal(n.read(next), '# The Door\n\nText.\n');
});

test('L8: a stat block at the end or the start of a scene keeps its fences, a wrapped answer loses only the wrapper', () => {
  const stat = '```stat-status\nHP: 20\n```', c = pipeline.cleanScene;
  for (const t of [`She ran.\n\n${stat}`, `${stat}\n\nShe ran.`, `${stat}\n\nShe ran.\n\n${stat}`, `\`\`\`\nplain\n\`\`\`\n\nShe ran.\n\n\`\`\`\nplain\n\`\`\``]) assert.equal(c(t), t);
  assert.equal(c('```markdown\nShe ran.\n```'), 'She ran.');
  assert.equal(c('```\nShe ran.\n```'), 'She ran.');
  assert.equal(c(`\`\`\`markdown\nShe ran.\n\n${stat}\n\`\`\``), `She ran.\n\n${stat}`);
});

test('L8: stat blocks and heavy boxes are locked while a scene is rewritten', () => {
  const text = 'She ran.\n\n```stat-status\nGold: $&5\n```\n\n┏━━┓\n┃ a ┃\n┗━━┛\n\nEnd.', [t, boxes] = pipeline.protect(text);
  assert.doesNotMatch(t, /Gold|┃/); assert.equal(boxes.length, 2);
  assert.equal(pipeline.cleanScene(pipeline.restore(t, boxes)), text);
});
