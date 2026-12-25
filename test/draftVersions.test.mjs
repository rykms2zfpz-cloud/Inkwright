// S2 (ADR 132): another version of one part of a draft. It is written like the first one (same plan, same gates), no
// version is lost, and only the version the author picks can land.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const staging = require('../electron/core/staging.cjs');
const director = require('../electron/core/director.cjs');
const overnight = require('../electron/core/overnight.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const para = (n, tag) => `${tag} ${Array.from({ length: n }, (_, i) => `word${i % 97}`).join(' ')}`;
function fixture(age = '34') {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-versions-')));
  novel.write('Chapters/01 Storm.md', '# Storm\n\nMara watched the sea ENDOFSTORM.');
  novel.store('setup.json', { title: 'T', lists: { characters: [{ name: 'Mara Venn', fields: { age: '29', look: 'tall' } }, { name: 'Teodor Hale', fields: { age, look: 'broad' } }] } });
  novel.store('roadmap.json', { nodes: [{ id: 'a', kind: 'character', title: 'Mara Venn', aliases: ['Mara'] }, { id: 'b', kind: 'character', title: 'Teodor Hale', aliases: ['Teo'] }] });
  return novel;
}
const plan = (mature = 'none') => ({ title: 'Lamp Room', scenes: [
  { summary: 'Mara questions Teo.', cast: ['Mara', 'Teo'], mature: 'none', words: 1500, beats: ['wound', 'lies', 'sees'].map(goal => ({ goal, words: 500 })) },
  { summary: 'The cutter arrives.', cast: ['Mara', 'Teo'], mature, words: 1500, beats: ['lights', 'signal', 'shots'].map(goal => ({ goal, words: 500 })) }] });
function stubs(p, tag = 'First', o = {}) {
  const calls = { direct: 0, write: [], helper: [] };
  return { calls, deps: { model: 'mistral-nemo:12b', direct: async i => { if (i.guard?.purpose === 'canon-check') return { conflicts: [] }; calls.direct++; return p; },
    write: async r => { calls.write.push(r); return o.text || para(500, `${tag}${calls.write.length}`); }, helper: async t => { calls.helper.push(t); return { minorRisk: 'none' }; } } };
}
async function staged(novel, p = plan(), note = 'Keep it quiet.') {
  const id = staging.stage(novel, await director.draftChapter(novel, { note }, stubs(p).deps));
  return { id, d: staging.get(novel, id) };
}
const part = (d, id) => d.scenes.flatMap(s => s.beats).find(b => b.id === id);

test('one part is written again from the text before it, without a new plan and without the other parts', async () => {
  const novel = fixture(); const { d } = await staged(novel);
  const s = stubs(plan(), 'Again'), stages = [];
  const r = await director.redoBeat(novel, d, 's2b2', {}, { ...s.deps, onStage: m => stages.push(m) });
  assert.deepEqual(stages, ['Scene 2 of 2, beat 2 of 3'], 'no word about resuming');
  assert.equal(s.calls.direct, 0); assert.equal(s.calls.write.length, 1);
  const prompt = s.calls.write[0].prompt;
  assert.match(prompt, /signal/); assert.ok(prompt.includes('First4 '), 'the part before it'); assert.ok(!prompt.includes('First5 '), 'not its old text'); assert.ok(!prompt.includes('First6 '), 'not the part after it');
  assert.match(r.beat.text, /^Again1 /);
  assert.equal(novel.chapters().length, 1, 'nothing is saved in the book');
});

test('the first part follows the chapter before; rejected parts are not carried on from', async () => {
  const novel = fixture(); const { id } = await staged(novel);
  let s = stubs(plan(), 'Again');
  await director.redoBeat(novel, staging.get(novel, id), 's1b1', {}, s.deps);
  assert.ok(s.calls.write[0].prompt.includes('ENDOFSTORM'));
  s = stubs(plan(), 'Again');
  await director.redoBeat(novel, staging.decide(novel, id, 's1b2', 'rejected'), 's1b3', {}, s.deps);
  assert.ok(s.calls.write[0].prompt.includes('First1 ')); assert.ok(!s.calls.write[0].prompt.includes('First2 '));
});

test('an explicit part goes through every gate again, together with the parts after it', async () => {
  const novel = fixture(); const { d } = await staged(novel, plan('sexual'));
  const s = stubs(plan('sexual'), 'Again');
  await director.redoBeat(novel, d, 's2b1', {}, s.deps);
  assert.equal(s.calls.write[0].private, true);
  assert.ok(s.calls.helper.length >= 2, 'the full check before and after');
  assert.ok(s.calls.helper.at(-1).includes('Again1 ') && s.calls.helper.at(-1).includes('First5 '), 'the whole scene as it would land');
  await assert.rejects(director.redoBeat(novel, d, 's2b1', {}, stubs(plan('sexual'), '', { text: `${para(400, 'x')} He was sixteen years old.` }).deps), e => e.code === 'MINOR_GATE');
  novel.store('setup.json', { title: 'T', lists: { characters: [{ name: 'Mara Venn', fields: { age: '29', look: 'tall' } }, { name: 'Teodor Hale', fields: { age: '17', look: 'broad' } }] } });
  const young = stubs(plan('sexual'));
  await assert.rejects(director.redoBeat(novel, d, 's2b1', {}, young.deps), e => e.code === 'MINOR_GATE');
  assert.equal(young.calls.write.length, 0);
});

test('a draft from before this version says so, and an unknown part too', async () => {
  const novel = fixture(); const { d } = await staged(novel);
  await assert.rejects(director.redoBeat(novel, { ...d, plan: undefined }, 's1b1', {}, stubs(plan()).deps), /older version/);
  await assert.rejects(director.redoBeat(novel, d, 's9b9', {}, stubs(plan()).deps), /could not be found/);
});

test('versions: the first one is kept, the new one waits for a decision, and the picked one lands', async () => {
  const novel = fixture(); const { id, d } = await staged(novel);
  const first = part(d, 's1b1').text;
  staging.decideAll(novel, id, 'accepted');
  let b = part(staging.addVersion(novel, id, 's1b1', { text: 'Second try.', words: 2, model: 'other:7b' }), 's1b1');
  assert.deepEqual([b.text, b.words, b.model, b.decision, b.pick], ['Second try.', 2, 'other:7b', 'pending', 1]);
  assert.deepEqual(b.versions.map(v => v.text), [first, 'Second try.']);
  assert.throws(() => staging.land(novel, id), /every part/i);
  b = part(staging.pick(novel, id, 's1b1', 0), 's1b1');
  assert.deepEqual([b.text, b.model, b.decision, b.versions.length], [first, 'mistral-nemo:12b', 'pending', 2]);
  staging.pick(novel, id, 's1b1', 1); staging.decide(novel, id, 's1b1', 'accepted');
  const text = novel.read(staging.land(novel, id).file);
  assert.ok(text.includes('Second try.')); assert.ok(!text.includes('First1 '));
  assert.throws(() => staging.pick(novel, id, 's1b1', 0), /already/); assert.throws(() => staging.addVersion(novel, id, 's1b1', { text: 'x', words: 1 }), /already/);
});

test('versions: a wrong number changes nothing, empty text is refused, and there is an upper limit', async () => {
  const novel = fixture(); const { id } = await staged(novel);
  for (const i of [-1, 1, 0.5, 'x']) assert.throws(() => staging.pick(novel, id, 's1b1', i), /version/i);
  assert.throws(() => staging.addVersion(novel, id, 's1b1', { text: '  ', words: 0 }), /empty/i);
  for (let i = 1; i < staging.MAX_VERSIONS; i++) staging.addVersion(novel, id, 's1b1', { text: `v${i}`, words: 1 });
  assert.throws(() => staging.room(novel, id, 's1b1'), new RegExp(`${staging.MAX_VERSIONS} versions`));
  assert.throws(() => staging.addVersion(novel, id, 's1b1', { text: 'more', words: 1 }), /versions/);
});

test('a chapter of a night follows the open drafts before it, not the ones after it', async () => {
  const novel = fixture();
  const make = async (n, title) => { const dr = await director.draftChapter(novel, {}, stubs({ ...plan(), title }, title).deps); return staging.stage(novel, { ...dr, night: `run#${n}` }); };
  const one = await make(1, 'One'), two = await make(2, 'Two'); await make(3, 'Three'); await make(10, 'Ten');
  assert.deepEqual(overnight.earlier(novel, staging.get(novel, two)).map(p => p.title), ['One']);
  assert.deepEqual(overnight.earlier(novel, staging.get(novel, one)), []);
  const { d } = await staged(novel); assert.deepEqual(overnight.earlier(novel, d), []);
});

test('each version says what it was written from: sizes and reasons, never the text (ADR 154)', async () => {
  const novel = fixture(), { id, d } = await staged(novel), one = part(d, 's2b2');
  assert.ok(one.saw.tokens > 0 && one.saw.sections.card > 0 && one.saw.sections.recent > 0, JSON.stringify(one.saw));
  assert.ok(one.saw.codex.every(c => c.included && c.name && typeof c.tokens === 'number'));
  assert.doesNotMatch(JSON.stringify(d.scenes.flatMap(s => s.beats).map(b => b.saw)), /ENDOFSTORM|Keep it quiet|word12/);
  const first = JSON.stringify(one.saw);
  const again = staging.addVersion(novel, id, 's2b2', { text: 'New.', words: 1, model: 'm', saw: { ...one.saw, tokens: 77, text: 'secret prose' } });
  assert.equal(part(again, 's2b2').saw.tokens, 77);
  assert.doesNotMatch(JSON.stringify(again), /secret prose/);
  assert.equal(JSON.stringify(part(staging.pick(novel, id, 's2b2', 0), 's2b2').saw), first);
  const old = staging.stage(novel, { title: 'T', scenes: [{ beats: [{ text: 'Old.' }] }] });   // a draft of an older version has none
  assert.equal('saw' in staging.get(novel, old).scenes[0].beats[0], false);
  assert.equal(part(staging.addVersion(novel, old, 's1b1', { text: 'x', saw: one.saw }), 's1b1').saw.tokens, one.saw.tokens);
  assert.equal('saw' in part(staging.get(novel, (staging.pick(novel, old, 's1b1', 0), old)), 's1b1'), false);
});

test('tidy: only accepted parts lose their other versions, and "bring back" puts them where they stood', async () => {
  const novel = fixture(); const { id } = await staged(novel);
  for (const t of ['Two', 'Three']) { staging.addVersion(novel, id, 's1b1', { text: t, words: 1, model: 'm' }); staging.addVersion(novel, id, 's1b2', { text: t, words: 1, model: 'm' }); }
  staging.pick(novel, id, 's1b1', 1); staging.decide(novel, id, 's1b1', 'accepted');
  let d = staging.tidy(novel, id);
  assert.equal(part(d, 's1b1').versions, undefined); assert.equal(part(d, 's1b1').text, 'Two'); assert.equal(part(d, 's1b1').decision, 'accepted');
  assert.equal(part(d, 's1b2').versions.length, 3, 'not decided yet: every version stays');
  // written once more, tidied again, and everything comes back in the old order
  staging.addVersion(novel, id, 's1b1', { text: 'Four', words: 1, model: 'm' }); staging.decide(novel, id, 's1b1', 'accepted');
  d = staging.tidy(novel, id, { beat: 's1b1' });
  assert.equal(part(d, 's1b1').text, 'Four');
  staging.tidy(novel, id, { beat: 's1b1', back: true });
  const b = part(staging.get(novel, id), 's1b1');
  assert.deepEqual(b.versions.slice(1).map(v => v.text), ['Two', 'Four', 'Three']); assert.equal(b.versions[b.pick].text, 'Four'); assert.equal(b.decision, 'accepted'); assert.equal(b.aside, undefined);
  staging.discard(novel, id);
  assert.throws(() => staging.tidy(novel, id), /already discarded/);
});
