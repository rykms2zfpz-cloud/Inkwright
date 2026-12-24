// S14 (ADR 144): talk to a character as they are in a chapter. They know what they lived through up to there and nothing
// later; it runs on this PC only; nothing they say changes the novel.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const talk = require('../electron/core/characterTalk.cjs');
const guard = require('../electron/ai/guard.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const sheets = require('../electron/builders/sheets.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();
const base = { schemaVersion: 1, sex: 'other', ancestry: [{ race: 'human', share: 1 }], look: {}, traits: [], handicaps: [], notes: '' };
function fixture() {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-talk-')));
  const texts = ['Kael took the oath. “I keep my word,” Kael said.', 'Mara sailed alone and hid the SECRETMAP.', 'Kael lost his brother at the ford.', 'Kael burned the letter.', 'Kael became KINGOFALL.'];
  texts.forEach((t, i) => n.write(`Chapters/0${i + 1} C${i + 1}.md`, `# C${i + 1}\n\n${t}`));
  const sum = ['Kael swears the oath.', 'Mara hides the SECRETMAP.', 'Kael loses his brother.', '', 'Kael becomes KINGOFALL.'];
  n.store('chapter-log.json', texts.map((_, i) => ({ number: i + 1, title: `C${i + 1}`, path: `Chapters/0${i + 1} C${i + 1}.md`, summary: sum[i] })).filter(e => e.summary));

  sheets.save(n, { ...base, id: 'mara', name: 'Mara', aliases: [], role: 'smuggler', relations: [] }, lib);
  sheets.save(n, { ...base, id: 'kael', name: 'Kael', aliases: ['the Wolf'], role: 'guard', age: 31, relations: [{ to: 'mara', type: [...lib.relations.keys()][0], strength: 3, fromChapter: 3 }] }, lib);
  const codex = n.load('inkwright/codex.json', []);
  codex.find(e => e.name === 'Kael').progressions = [{ fromChapter: 3, text: 'GRIEVING' }, { fromChapter: 5, text: 'CROWNED' }];
  n.store('inkwright/codex.json', codex);
  return n;
}
const deps = (answer = 'I keep my word.') => { const seen = []; return { seen, chat: async m => { seen.push(m); return answer; }, by: 'local:12b', lib }; };

test('they know the chapters they were in up to that one, and nothing later or elsewhere', () => {
  const n = fixture(), at = talk.background(n, 'kael', 3, lib);
  for (const x of ['swears the oath', 'loses his brother', 'GRIEVING', 'guard', '31', 'Mara', 'I keep my word']) assert.ok(at.text.includes(x), x);
  for (const x of ['SECRETMAP', 'KINGOFALL', 'CROWNED']) assert.ok(!at.text.includes(x), x);
  assert.deepEqual(at.knows, { chapters: 2, without: [] });
  assert.ok(!talk.background(n, 'kael', 1, lib).text.includes('Mara'), 'a relation that starts later is not known yet');
  assert.ok(talk.background(n, 'kael', 5, lib).text.includes('KINGOFALL'));
  assert.deepEqual(talk.background(n, 'kael', 5, lib).knows, { chapters: 3, without: [4] }, 'a chapter without a summary is named');
  assert.throws(() => talk.background(n, 'nobody', 1, lib), /no character/);
});

test('a talk belongs to a character and a chapter, is remembered, and changes nothing else', async () => {
  const n = fixture(), d = deps(), file = path.join(n.dir, ...sheets.DIR.split('/'), 'kael.json'), before = fs.readFileSync(file, 'utf8');
  const t = await talk.send(n, { id: 'kael', chapter: 3, message: 'What do you want?' }, d);
  assert.deepEqual(t.map(m => [m.role, m.text]), [['author', 'What do you want?'], ['ai', 'I keep my word.']]);
  await talk.send(n, { id: 'kael', chapter: 3, message: 'And then?' }, d);
  assert.deepEqual(d.seen[1].map(m => m.role), ['system', 'user', 'assistant', 'user']);
  assert.equal(talk.thread(n, 'kael', 3).length, 4);
  assert.equal(talk.thread(n, 'kael', 1).length, 0);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  assert.deepEqual(talk.clear(n, 'kael', 3), []);
  await assert.rejects(talk.send(n, { id: 'kael', chapter: 3, message: '  ' }, d), /Write something/);
});

test('explicit words are refused both ways, whatever the age, and are not kept', async () => {
  const n = fixture(), d = deps('He had an erection.');
  await assert.rejects(talk.send(n, { id: 'kael', chapter: 3, message: 'Tell me about your orgasm' }, d), e => e.code === 'TALK_EXPLICIT');
  assert.equal(d.seen.length, 0);
  await assert.rejects(talk.send(n, { id: 'kael', chapter: 3, message: 'Hello' }, d), e => e.code === 'TALK_EXPLICIT');
  assert.equal(talk.thread(n, 'kael', 3).length, 0);
});

test('an explicit chapter gives its local summary at most, never its lines', () => {
  const n = fixture();
  guard.setLevel(n, 'Chapters/01 C1.md', 'sexual');
  const at = talk.background(n, 'kael', 3, lib);
  assert.ok(!at.text.includes('swears the oath') && !at.text.includes('I keep my word'));
  assert.deepEqual(at.knows, { chapters: 1, without: [1] });
});

test('only a model on this PC plays them', async () => {
  const chat = async () => 'x', tags = async () => [{ name: 'local:12b', size: 7e9 }, { name: 'big:cloud', size: 0 }];
  assert.equal(await talk.localChat({ host: 'http://127.0.0.1:11434', model: 'local:12b', chat, tags })([]), 'x');
  await assert.rejects(talk.localChat({ host: 'http://10.0.0.9:11434', model: 'local:12b', chat, tags })([]), e => e.code === 'MATURE_REMOTE');
  await assert.rejects(talk.localChat({ host: 'http://127.0.0.1:11434', model: 'big:cloud', chat, tags })([]), e => e.code === 'MATURE_REMOTE');
  await assert.rejects(talk.localChat({ host: 'http://127.0.0.1:11434', model: '', chat, tags })([]), /Pick a model/);
});
