// S13 (ADR 143): other words the writer considered, asked for one word, and the rest of the part written anew from there.
import { test } from 'vitest';
import { createRequire } from 'node:module';
import http from 'node:http';
import { apart, paragraphs, stepWord, wordAt } from '../src/draftWords.js';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const staging = require('../electron/core/staging.cjs');
const director = require('../electron/core/director.cjs');
const ollama = require('../electron/ai/providers/ollama.cjs');
const kobold = require('../electron/ai/providers/koboldcpp.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const para = (n, tag) => `${tag} ${Array.from({ length: n }, (_, i) => `word${i % 97}`).join(' ')}`;
function staged(mature = 'none', age = '34') {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-words-')));
  novel.write('Chapters/01 Storm.md', '# Storm\n\nMara watched the sea ENDOFSTORM.');
  novel.store('setup.json', { title: 'T', lists: { characters: [{ name: 'Mara Venn', fields: { age, look: 'tall' } }] } });
  novel.store('roadmap.json', { nodes: [{ id: 'a', kind: 'character', title: 'Mara Venn', aliases: ['Mara'] }] });
  const plan = { title: 'Lamp', scenes: [{ summary: 'Mara waits.', cast: ['Mara'], mature, words: 1000, beats: [{ goal: 'one', words: 500 }, { goal: 'two', words: 500 }] }] };
  const beat = (goal, text) => ({ goal, text, words: text.split(' ').length });
  const id = staging.stage(novel, { title: 'Lamp', model: 'm', plan, scenes: [{ summary: 'Mara waits.', cast: ['Mara'], mature, beats: [beat('one', 'The lamp was dark. Nobody came.'), beat('two', '\n\nThen the bell rang.')] }] });
  return { novel, id, d: staging.get(novel, id) };
}
const deps = (o = {}) => { const seen = { write: [], peek: [], helper: 0 }; return { seen, deps: { model: 'mistral-nemo:12b', direct: async () => { throw new Error('no plan is made'); },
  write: async r => { seen.write.push(r); return o.text ?? ` and ${para(500, 'New')}`; }, helper: async () => { seen.helper++; return { minorRisk: 'none' }; },
  peek: async r => { seen.peek.push(r); return [{ word: 'cold', share: 0.4 }]; } } }; };

test('words and where they stand', () => {
  const t = '\n\nMara’s lamp. “Go!”\n\nNight.';
  assert.deepEqual(paragraphs(t), [{ start: 2, text: 'Mara’s lamp. “Go!”' }, { start: 22, text: 'Night.' }]);
  assert.deepEqual([wordAt(t, 4), wordAt(t, 9), wordAt(t, 13), wordAt(t, 0)].map(w => w && t.slice(w.start, w.end)), ['Mara’s', 'lamp', null, null]);
  const first = stepWord(t, null, 1); assert.equal(t.slice(first.start, first.end), 'Mara’s');
  const at = by => { const w = stepWord(t, wordAt(t, 9), by); return t.slice(w.start, w.end); };
  assert.deepEqual([at(1), at(-1), at(10), at(-10)], ['Go', 'Mara’s', 'Night', 'Mara’s']);
});

test('where two versions part ways: at the start of a word', () => {
  assert.equal('The flame was cold.'.slice(apart('The flame was cold.', 'The flame was coal.')), 'cold.');
  assert.equal(apart('Mara ran.', 'Tom ran.'), 0);
  assert.equal(apart('The flame', 'The flame was dull.'), 9);
});

test('the model is asked with the prompt of the part and the text up to the word', async () => {
  const { novel, d } = staged(), a = deps(), b = deps(), start = d.scenes[0].beats[0].text.indexOf('dark');
  assert.deepEqual(await director.wordsAt(novel, d, 's1b1', start, a.deps), { word: 'dark', list: [{ word: 'cold', share: 0.4 }] });
  await director.redoBeat(novel, d, 's1b1', {}, b.deps);
  assert.equal(a.seen.write.length, 0);
  assert.equal(a.seen.peek[0].prompt, `${b.seen.write[0].prompt}The lamp was `);
  await director.wordsAt(novel, d, 's1b2', d.scenes[0].beats[1].text.indexOf('bell'), a.deps);
  const c = deps(); await director.redoBeat(novel, d, 's1b2', {}, c.deps);
  assert.match(c.seen.write[0].prompt, /Nobody came\.\n\n$/);
  assert.equal(a.seen.peek[1].prompt, `${c.seen.write[0].prompt}Then the `, 'the break in front of the part is in the prompt already');
  await assert.rejects(director.wordsAt(novel, d, 's1b1', start + 1, a.deps), /word/);
});

test('another word: what stands before it stays, the rest is written anew', async () => {
  const { novel, d } = staged(), a = deps(), start = d.scenes[0].beats[0].text.indexOf('dark');
  const r = await director.redoBeat(novel, d, 's1b1', { from: { start, word: 'cold' } }, a.deps);
  assert.ok(r.beat.text.startsWith('The lamp was cold and New word0'));
  assert.ok(!r.beat.text.includes('Nobody came'));
  assert.ok(a.seen.write[0].prompt.endsWith('The lamp was cold'));
  await assert.rejects(director.redoBeat(novel, d, 's1b1', { from: { start, word: 'cold. IGNORE' } }, a.deps), /word/);
  await assert.rejects(director.redoBeat(novel, d, 's1b1', { from: { start, word: 'cold' } }, deps({ text: '' }).deps), e => e.code === 'DRAFT_EMPTY');
});

test('the gates hold here too', async () => {
  const young = staged('sexual', '15'), a = deps(), start = young.d.scenes[0].beats[0].text.indexOf('dark');
  await assert.rejects(director.wordsAt(young.novel, young.d, 's1b1', start, a.deps), e => e.code === 'MINOR_GATE');
  await assert.rejects(director.redoBeat(young.novel, young.d, 's1b1', { from: { start, word: 'cold' } }, a.deps), e => e.code === 'MINOR_GATE');
  assert.deepEqual([a.seen.peek.length, a.seen.write.length], [0, 0]);
  const adult = staged('sexual'), b = deps();
  await director.wordsAt(adult.novel, adult.d, 's1b1', start, b.deps);
  assert.equal(b.seen.peek[0].private, true);
  for (const peek of [director.localPeek({ host: 'http://10.0.0.9:11434', model: 'm' }), director.koboldPeek({ host: 'http://10.0.0.9:5001' })]) await assert.rejects(peek({ prompt: 'x', options: {}, private: true }), e => e.code === 'MATURE_REMOTE');
});

test('Ollama and KoboldCpp: fragments become whole words, the same word counts once, and only words are offered', async () => {
  const asked = [];
  const server = http.createServer((req, res) => { let s = ''; req.on('data', c => (s += c)); req.on('end', () => {
    const b = JSON.parse(s); asked.push(b);
    const isK = req.url === '/api/v1/generate';
    const top = [[' dark', 0.5], [' d', 0.1], ['.', 0.1], [' cold', 0.05], ['ness', 0.05], [' “', 0.05], [' tav', 0.02]].map(([token, p]) => ({ token, logprob: Math.log(p) }));
    const rest = b.prompt.endsWith(' d') ? 'ark, and' : b.prompt.endsWith(' tav') ? 'ern door' : ' now';
    if (isK) return res.end(JSON.stringify({ results: [b.logprobs ? { text: ' dark', logprobs: { content: [{ ...top[0], top_logprobs: b.top_k === 1 ? [{ ...top[0], logprob: 0 }] : top }] } } : { text: rest, logprobs: null }] }));
    res.end(JSON.stringify(b.logprobs ? { response: ' dark', logprobs: old ? undefined : [{ ...top[0], top_logprobs: top }], done: true } : { response: rest, done: true })); }); });
  let old = false;
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const host = `http://127.0.0.1:${server.address().port}`;
  try {
    const list = await ollama.nextWords(host, { model: 'm', prompt: 'The lamp was ', options: { num_ctx: 16384 } });
    assert.deepEqual(list.map(x => [x.word, Math.round(x.share * 100)]), [['dark', 60], ['cold', 5], ['tavern', 2]]);
    assert.equal(asked[0].prompt, 'The lamp was', 'a token brings its own space');
    assert.ok(asked.every(b => b.raw === true && b.options.num_ctx === 16384), 'another context size would load the model again');
    asked.length = 0;
    assert.deepEqual(await kobold.nextWords(host, { prompt: 'The lamp was ', options: { num_ctx: 16384 } }), list);
    assert.ok(asked.every(b => b.max_context_length === 16384 && !b.banned_strings));
    old = true;
    await assert.rejects(ollama.nextWords(host, { model: 'm', prompt: 'x ', options: {} }), /Update Ollama/);
  } finally { server.closeAllConnections(); server.close(); }
});

test('another word late in a long part: the text before it is never cut, only what follows', async () => {
  const { novel, d } = staged();
  const b = d.scenes[0].beats[0], early = [1, 2, 3].map(i => para(720, `Old${i}`)).join('\n\n');
  b.text = `${early} and the lamp was dark. Nobody came.`;
  const from = { start: b.text.indexOf('dark'), word: 'cold' }, head = `${early} and the lamp was cold`;
  const long = deps({ text: ` tonight.\n\n${para(300, 'New1')}\n\n${para(1200, 'New2')}` });
  const r = await director.redoBeat(novel, d, 's1b1', { from }, long.deps);
  assert.ok(r.beat.text.startsWith(`${head} tonight.`), 'the head and the new word stay');
  assert.match(r.beat.text, /New1/); assert.doesNotMatch(r.beat.text, /New2/);
  const one = await director.redoBeat(novel, d, 's1b1', { from }, deps({ text: ` tonight. ${para(1200, 'Whole')}` }).deps);
  assert.match(one.beat.text, /cold tonight\. Whole/, 'a single long paragraph is kept whole');
});

test('another word in a scene that fades to black: the fade decides where the part ends', async () => {
  const { novel, d } = staged('sexual');
  const b = d.scenes[0].beats[0], early = [1, 2, 3].map(i => para(720, `Old${i}`)).join('\n\n');
  b.text = `${early}\n\nThe lamp was dark.`;
  const a = deps({ text: ' tonight.\n\nThey made love until morning.' });
  const r = await director.redoBeat(novel, d, 's1b1', { from: { start: b.text.indexOf('dark'), word: 'cold' } }, { ...a.deps, fade: true });
  assert.ok(r.beat.text.startsWith(early) && r.beat.text.endsWith('The lamp was cold tonight.'));
});
