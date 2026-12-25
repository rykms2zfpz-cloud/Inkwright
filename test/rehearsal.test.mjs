// ADR 161: characters play a scene on this PC, each knowing only their own story; the outcome is beats, never prose.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const R = require('../electron/core/rehearsal.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
const sheets = require('../electron/builders/sheets.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();

function fixture() {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-rehearsal-')));
  const texts = ['Kael took the oath.', 'Mara hid the SECRETMAP alone.', 'Kael became KINGOFALL.'];
  texts.forEach((t, i) => n.write(`Chapters/0${i + 1} C${i + 1}.md`, `# C${i + 1}\n\n${t}`));
  n.store('chapter-log.json', texts.map((t, i) => ({ number: i + 1, title: `C${i + 1}`, path: `Chapters/0${i + 1} C${i + 1}.md`, summary: t })));
  for (const name of ['Kael', 'Mara', 'Teo', 'Una', 'Wren']) sheets.save(n, { schemaVersion: 1, id: name.toLowerCase(), name, aliases: [], sex: 'other', role: 'x', ancestry: [{ race: 'human', share: 1 }], look: {}, traits: [], handicaps: [], relations: [], notes: '' }, lib);
  n.store('inkwright/outline.json', { version: 2, total: 5, chapters: [{ number: 4, title: 'Gate', scenes: [{ title: 'First' }] }, { number: 5, title: 'Ford' }] });
  return n;
}
const deps = (...answers) => { const seen = []; return { seen, by: 'local:12b', lib, chat: async m => { seen.push(m); return answers.length > 1 ? answers.shift() : answers[0]; } }; };

test('they play in turn; each sees their own story, the room and the directions, not the others’ secrets', async () => {
  const n = fixture(), d = deps('Kael: I bar the gate.', 'I reach for the key.');
  R.start(n, { cast: ['kael', 'mara'], chapter: 2, place: 'The gate', about: 'Mara wants the key.' });
  await R.play(n, {}, d); R.direct(n, 'A bell rings.'); await R.play(n, {}, d); await R.play(n, { who: 'mara' }, d);
  assert.deepEqual(R.get(n).lines.map(l => [l.who, l.text]), [['kael', 'I bar the gate.'], ['author', 'A bell rings.'], ['mara', 'I reach for the key.'], ['mara', 'I reach for the key.']]);
  const [kael, mara] = d.seen;
  assert.ok(kael[0].content.includes('took the oath') && !/SECRETMAP|KINGOFALL/.test(kael[0].content));
  assert.ok(mara[0].content.includes('SECRETMAP') && mara[0].content.includes('The gate') && mara[0].content.includes('WITH YOU: Kael'));
  assert.deepEqual(mara.slice(1), [{ role: 'user', content: 'The scene begins.\n\nKael: I bar the gate.\n\n[The author directs: A bell rings.]\n\nIt is your turn, Mara.' }]);
  assert.equal(d.seen[2][2].role, 'assistant');
  assert.equal(R.turn(R.get(n)).id, 'kael');
  R.back(n, R.get(n).lines[1].id); assert.equal(R.get(n).lines.length, 1);
  R.clear(n); assert.equal(R.get(n), null);
});

test('two to four people with a sheet, and nothing explicit in either direction', async () => {
  const n = fixture();
  assert.throws(() => R.start(n, { cast: ['kael', 'kael', 'nobody'], chapter: 1 }), /two to four/);
  assert.throws(() => R.start(n, { cast: ['kael', 'mara', 'teo', 'una', 'wren'], chapter: 1 }), /two to four/);
  assert.throws(() => R.start(n, { cast: ['kael', 'mara'], chapter: 1, about: 'Then the orgasm.' }), /explicit/);
  await assert.rejects(R.play(n, {}, deps('x')), /who is in the scene/);
  R.start(n, { cast: ['kael', 'mara'], chapter: 99 }); assert.equal(R.get(n).chapter, 3);
  assert.throws(() => R.direct(n, 'Then the orgasm.'), /explicit/);
  await assert.rejects(R.play(n, {}, deps('My orgasm.')), /explicit/);
  assert.equal(R.get(n).lines.length, 0);
});

test('the outcome is a short list: speech, long lines and copied sentences are left out', async () => {
  const played = ['I bar the gate and I will not move for anyone tonight.'];
  assert.deepEqual(R.beatsOf(['Here are the beats:', '- Kael bars the gate.', '2. **Mara** asks for the key.', '- “No,” says Kael.', '- Kael will not move for anyone tonight, he says and I bar the gate and I will not move.', `- ${'long '.repeat(60)}`, 'A closing word.'].join('\n'), played), ['Kael bars the gate.', 'Mara asks for the key.']);
  const n = fixture(); R.start(n, { cast: ['kael', 'mara'], chapter: 2, place: 'The gate' });
  await assert.rejects(R.sum(n, deps('- x')), /Nothing has happened/);
  await R.play(n, {}, deps(played[0]));
  await assert.rejects(R.sum(n, deps('They argue about it for a while.')), /no usable beats/);
  assert.deepEqual((await R.sum(n, deps('- Kael bars the gate.\n- Mara leaves.'))).beats, ['Kael bars the gate.', 'Mara leaves.']);
});

test('the beats become one more scene of a planned chapter; the chapters of the book do not change', async () => {
  const n = fixture(), before = n.chapterPaths().map(p => n.read(p)); R.start(n, { cast: ['kael', 'mara'], chapter: 2, place: 'The gate' });
  assert.throws(() => R.toOutline(n, { number: 2, title: '', beats: ['x'] }), /still to be written/);
  assert.throws(() => R.toOutline(n, { number: 4, title: '', beats: [' '] }), /at least one/);
  R.toOutline(n, { number: 4, title: '', beats: ['Kael bars the gate.', '', 'Mara leaves.'] });
  const scenes = n.load('inkwright/outline.json', null).chapters[0].scenes;
  assert.deepEqual(scenes, [{ title: 'First' }, { title: 'Scene with Kael and Mara', place: 'The gate', cast: ['Kael', 'Mara'], steps: ['Kael bars the gate.', 'Mara leaves.'] }]);
  for (let i = 0; i < 6; i++) R.toOutline(n, { number: 4, title: `S${i}`, beats: ['x'] });
  assert.throws(() => R.toOutline(n, { number: 4, title: '', beats: ['x'] }), /already has 8/);
  assert.deepEqual(n.chapterPaths().map(p => n.read(p)), before);
});

test('a whisper reaches one of them, and is not forgotten when the scene gets long', async () => {
  const n = fixture(), d = deps('I wait.'); R.start(n, { cast: ['kael', 'mara', 'teo'], chapter: 2 });
  assert.throws(() => R.direct(n, 'x', 'una'), /not in the scene/);
  assert.throws(() => R.direct(n, 'Then the orgasm.', 'mara'), /explicit/);
  R.direct(n, 'You swallowed the RINGKEY.', 'mara'); R.direct(n, 'A bell rings.');
  assert.equal(R.turn(R.get(n)).id, 'kael', 'a whisper is nobody’s turn');
  for (const who of ['kael', 'mara', 'teo']) await R.play(n, { who }, d);
  const [kael, mara, teo] = d.seen.map(m => m.map(x => x.content).join('\n'));
  assert.ok(mara.includes('[The author tells only you: You swallowed the RINGKEY.]') && !/RINGKEY/.test(kael + teo));
  assert.ok([kael, mara, teo].every(m => m.includes('[The author directs: A bell rings.]')));
  for (let i = 0; i < 30; i++) await R.play(n, { who: i % 2 ? 'kael' : 'teo' }, d);
  d.seen.length = 0; for (const who of ['mara', 'kael']) await R.play(n, { who }, d);
  assert.ok(d.seen[0][0].content.includes('ONLY YOU KNOW:\n- You swallowed the RINGKEY.') && !JSON.stringify(d.seen[1]).includes('RINGKEY'));
  const s = deps('- Mara hides the key.'); await R.sum(n, s);
  assert.ok(s.seen[0][1].content.includes('[Only Mara knows: You swallowed the RINGKEY.]'));
});

test('beats: a second try when the model plays on, and beats in square brackets count (both seen with a real model)', async () => {
  const n = fixture(); R.start(n, { cast: ['kael', 'mara'], chapter: 2 }); await R.play(n, {}, deps('I bar the gate.'));
  const d = deps('Mara: I step closer.', '[- Kael bars the gate.]\n[- Mara steps closer.]');
  assert.deepEqual((await R.sum(n, d)).beats, ['Kael bars the gate.', 'Mara steps closer.']);
  assert.equal(d.seen.length, 2); assert.match(d.seen[0][1].content, /Write the beats now/);
});
