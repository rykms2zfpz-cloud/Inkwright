// Look-up memory (ADR 130): a long plan is not cut at the end; a prompt gets the notes its task needs and the names of all others.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const recall = require('../electron/core/recall.cjs');
const planner = require('../electron/core/planner.cjs');

const filler = 'a detail that matters to nobody in this scene at all, and a second one. ';
function plan() {
  const s = planner.fresh('Lamp', { spark: 'Lamps' });
  s.values = { 'core.premise': 'Wren lights the lamps of Saltmere.', 'core.ending': 'The sea keeps the last lamp.', 'world.power': 'Every lighting costs a memory.', 'style.humour': filler.repeat(4) };
  const many = (list, n, name, f) => { s.lists[list] = Array.from({ length: n }, (_, i) => ({ name: name(i), fields: f(i) })); };
  const N = i => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[i % 26] + 'orv' + 'aeiou'[i % 5] + 'n'.repeat(1 + Math.floor(i / 26));
  many('characters', 8, i => `${N(i)} Hale`, i => ({ role: 'someone', secrets: filler + `Secret ${i}.` }));
  many('places', 40, i => `Port ${N(i)}`, i => ({ look: filler + `Look ${i}.`, who: i === 30 ? 'The Salt Guild meets here.' : 'Sailors' }));
  many('factions', 10, i => (i === 9 ? 'Salt Guild' : `Order ${N(i)}`), i => ({ goal: filler + `Goal ${i}.` }));
  many('rules', 5, i => `Rule ${N(i)}`, i => ({ rule: `The flame never does thing ${i}.` }));
  return planner.digest(s);
}
const text = plan(), place = [...text.matchAll(/^places “(.+?)”/gm)][30][1];

test('a text that fits is not touched', () => assert.deepEqual(recall.fit('a: b', { room: 100 }), { text: 'a: b', left: [], short: [] }));

test('the end of a long plan is not lost: what the task names comes whole, with what that is linked to', () => {
  const r = recall.fit(text, { room: 3500, focus: `Wren sails to ${place} at night.` });
  assert.ok(r.text.length <= 3500, String(r.text.length));
  assert.ok(r.text.includes('Look 30.'), 'the named place, near the end of the plan');
  assert.ok(r.text.includes('Goal 9.'), 'the guild that meets there');
  for (const x of ['Wren lights the lamps', 'The sea keeps the last lamp', 'costs a memory', 'never does thing 4']) assert.ok(r.text.includes(x), x);
  assert.ok((r.text.match(/Look \d+\./g) || []).length < 20, 'not every port');
});

test('everything left out is still there by name', () => {
  const r = recall.fit(text, { room: 4500, focus: `Wren sails to ${place}.` });
  assert.ok(r.left.length > 10);
  assert.match(r.text, /NOT SHOWN HERE/);
  const seen = r.left.filter(n => n.kind !== 'decision' && r.text.includes(n.name)).length;
  assert.ok(seen / r.left.filter(n => n.kind !== 'decision').length > 0.9, `${seen} of ${r.left.length}`);
});

test('the AI looks up notes by name; a failed look-up changes nothing', async () => {
  const r = recall.fit(text, { room: 3500, focus: 'A quiet evening.' });
  const other = r.left.find(n => n.kind === 'places');
  let seen;
  const must = await recall.lookUp(async o => { seen = o; return { lookup: [other.name, 'Nobody'] }; }, r.left, 'Outline chapters 1 to 3', { purpose: 'outline' });
  assert.deepEqual(must, [other.name]);
  assert.ok(seen.prompt.includes('Outline chapters 1 to 3') && seen.prompt.includes(other.name));
  assert.ok(recall.fit(text, { room: 3500, focus: 'A quiet evening.', must }).text.includes(other.text.trim().slice(0, 150)));
  assert.deepEqual(await recall.lookUp(async () => { throw new Error('no'); }, r.left, 't', { purpose: 'outline' }), []);
});

test('a document with headings: one note per person, lines keep their heading, nothing disappears', () => {
  const doc = `# Bible\n\n## Core\n- Premise: Lamps cost memories.\n\n## Characters\n### Mara Venn\n- Age: 31\n- Fear: ${filler.repeat(3)}\n\n### Old Marrow\nKept the light. ${filler.repeat(3)}\n\n## Places\n- **Drowned Harbour** — ${filler.repeat(3)}\n- **Lamp House**: ${filler.repeat(3)}\n`;
  const ns = recall.notes(doc);
  for (const n of ['Mara Venn', 'Old Marrow', 'Drowned Harbour', 'Lamp House', 'Premise']) assert.ok(ns.some(x => x.name === n), n);
  assert.equal(ns.map(n => n.text).join('').replace(/\s/g, '').length, doc.split('\n').filter(l => !/^##? /.test(l)).join('').replace(/\s/g, '').length);
  const r = recall.fit(doc, { room: 900, focus: 'Mara goes home' });
  assert.ok(r.text.includes('Age: 31') && r.text.includes('Lamps cost memories'));
});

test('a long log keeps the last chapters and the old ones that name who is in the scene', () => {
  const log = Array.from({ length: 200 }, (_, i) => `- Ch ${i + 1} – Title ${i + 1}: ${i === 20 ? 'Wren hides the brass key under the pier.' : `${filler}Event ${i + 1}.`}`).join('\n');
  const r = recall.fit(log, { room: 3000, focus: 'Wren needs the brass key from the pier.', recent: 5 });
  for (const x of ['Event 200.', 'Event 196.', 'under the pier']) assert.ok(r.text.includes(x), x);
});

test('what the Story Bible says is not sent a second time from the plan', () => {
  const left = recall.without('core.premise: Lamps cost memories.\nplaces “Pier”: look=Old and wet; who=Sailors', '## Core\nLamps cost memories.\n## Places\n### Pier\n- Look: Old and wet');
  assert.ok(!left.includes('Lamps cost')); assert.ok(left.includes('who=Sailors'));
});

test('the room is used: when little is left out, notes are not shortened for nothing', () => {
  const r = recall.fit(text, { room: Math.floor(text.length * 0.9), focus: 'Wren' });
  assert.ok(r.text.length > text.length * 0.75, `${r.text.length} of ${text.length}`);
});

test('the story keeps its beginning, its end and the place the chapters are at', () => {
  const story = Array.from({ length: 200 }, (_, i) => `Event number ${i + 1} happens to Wren.`).join(' ');
  const x = recall.excerpt(story, 1500, 0.5);
  assert.ok(x.length <= 1500);
  for (const n of [1, 200, 100, 103]) assert.ok(x.includes(`number ${n} `), String(n));
});

test('Windows line endings: headings are found and marked gaps never count as facts', () => {
  const canon = require('../electron/core/canon.cjs');
  assert.deepEqual(canon.facts('# A\r\n\r\n## People\r\n### Mara\r\n- Age: 31\r\n').map(f => `${f.where}|${f.line}`), ['People › Mara|Age: 31']);
  assert.ok(!canon.known('- **To fill:** Want\r\n- Age: 3\r\n').includes('To fill'));
  assert.equal(recall.notes('## Places\r\n### Pier\r\nOld.\r\n')[0].name, 'Pier');
});
