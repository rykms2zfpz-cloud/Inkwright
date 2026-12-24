// M4 step 2: "Claude directs, local writes" (HANDOFF Part 2.1, Part 4 P0 items 2, 3, 5; acceptance scenario 5).
// Claude writes scene cards once per chapter; the app builds each beat's prompt within the 16K budget; the local writer
// continues the prose in raw mode, 2–4 beats of 400–700 words per scene. Everything runs offline with stubs.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const pb = require('../electron/ai/promptBuilder.cjs');
const director = require('../electron/core/director.cjs');
const ollama = require('../electron/ai/providers/ollama.cjs');
const guard = require('../electron/ai/guard.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const words = n => Array.from({ length: n }, (_, i) => `word${i % 97}`).join(' ');
const para = (n, tag) => `${tag} ` + words(n);

// ---------- promptBuilder ----------
const BIG = {
  rules: words(3000), card: words(3000), nextBeat: 'They reach the tower.', codex: [{ name: 'Mara', text: words(3000) }, { name: 'Tower', text: words(3000) }],
  summary: words(3000), exemplars: [words(2000), words(2000), words(2000)], recent: Array.from({ length: 60 }, (_, i) => para(120, `P${i}`)).join('\n\n'),
};

test('the prompt fits 16K with the generation budget, and every part keeps its own limit', () => {
  const r = pb.build({ ...BIG, template: 'mistral', generate: 2048 });
  assert.ok(r.tokens + 2048 <= 16384, `${r.tokens}`);
  for (const [k, max] of Object.entries({ rules: 1000, card: 800, codex: 2200, summary: 700, exemplars: 1500, recent: 2500 })) {
    assert.ok(r.sections[k] <= max, `${k}: ${r.sections[k]} > ${max}`);
  }
  assert.ok(r.sections.recent >= 1400, 'recent prose gets its 1.5–2.5k share when there is room');
});

test('a small context drops parts in priority order: recent prose and exemplars shrink before the card or rules', () => {
  const r = pb.build({ ...BIG, template: 'mistral', numCtx: 4096, generate: 1500 });
  assert.ok(r.tokens + 1500 <= 4096, `${r.tokens}`);
  assert.ok(r.sections.rules > 0 && r.sections.card > 0);
  assert.ok((r.sections.exemplars || 0) === 0 || (r.sections.recent || 0) === 0 || r.sections.card === 800);
  assert.ok(r.dropped.includes('exemplars') || r.dropped.includes('recent'));
});

test('stable parts come first, volatile last; the last paragraph is pre-filled so the model continues it', () => {
  const recent = ['First old paragraph.', 'Middle paragraph here.', 'She opened the door and'].join('\n\n');
  const r = pb.build({ rules: 'RULES-X', exemplars: ['EXEMPLAR-X'], codex: [{ name: 'Mara', text: 'CODEX-X' }], summary: 'SUMMARY-X', card: 'CARD-X', nextBeat: 'NEXT-X', recent, template: 'mistral' });
  const at = s => r.prompt.indexOf(s);
  assert.ok(at('RULES-X') < at('EXEMPLAR-X') && at('EXEMPLAR-X') < at('CODEX-X') && at('CODEX-X') < at('SUMMARY-X') && at('SUMMARY-X') < at('CARD-X') && at('CARD-X') < at('Middle paragraph'), r.prompt);
  assert.ok(r.prompt.includes('NEXT-X'));
  assert.ok(r.prompt.endsWith('She opened the door and'), JSON.stringify(r.prompt.slice(-60)));
  assert.equal(r.prefill, 'She opened the door and');
  assert.ok(at('[/INST]') < at('She opened the door and'));
});

test('recent prose is cut from the front, never the end', () => {
  const r = pb.build({ rules: 'r', card: 'c', recent: Array.from({ length: 80 }, (_, i) => para(100, `P${i}`)).join('\n\n'), template: 'chatml' });
  assert.ok(r.prompt.includes('P79 ') && !r.prompt.includes('P0 '));
});

test('templates: Mistral/Nemo use [INST], others ChatML; a template per model wins', () => {
  assert.equal(pb.templateFor('mistral-nemo:12b-instruct-2407-q5_K_M'), 'mistral');
  assert.equal(pb.templateFor('qwen3:14b'), 'chatml');
  assert.equal(pb.templateFor('qwen3:14b', { 'qwen3:14b': 'mistral' }), 'mistral');
  const c = pb.build({ rules: 'r', card: 'c', recent: 'Hello there.', template: 'chatml' });
  assert.match(c.prompt, /^<\|im_start\|>system\n/);
  assert.ok(c.prompt.endsWith('<|im_start|>assistant\nHello there.\n\n'));   // a finished paragraph gets a break (live check 2026-12-14)
});

test('beats: 2–4 per scene, 400–700 words each, even when the card asks for something else', () => {
  assert.deepEqual(pb.beats({ words: 3000, beats: [] }).map(b => b.words), [700, 700, 700, 700]);
  assert.deepEqual(pb.beats({ words: 300, beats: [] }).map(b => b.words), [400, 400]);
  const b = pb.beats({ words: 1500, beats: [{ goal: 'a', words: 100 }, { goal: 'b', words: 2000 }, { goal: 'c', words: 500 }, { goal: 'd', words: 500 }, { goal: 'e', words: 500 }] });
  assert.equal(b.length, 4);
  assert.deepEqual(b.map(x => x.words), [400, 700, 500, 500]);
  assert.deepEqual(b.map(x => x.goal), ['a', 'b', 'c', 'd e']);
});

// ---------- a whole chapter offline ----------
function novelFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-dir-'));
  const novel = createNovel(dir);
  novel.store('setup.json', { title: 'The Keeper', lists: {
    characters: [{ name: 'Mara Venn', fields: { age: '29', look: 'tall, scarred hands', voice: 'dry' } }, { name: 'Teodor Hale', fields: { age: '34', look: 'broad, bearded' } }],
    banned: [{ name: 'tapestry of emotions', fields: {} }],
  } });
  novel.store('roadmap.json', { nodes: [{ id: 'ch-mara', kind: 'character', title: 'Mara Venn', aliases: ['Mara'], summary: 'Keeper of the light.' }, { id: 'ch-teo', kind: 'character', title: 'Teodor Hale', aliases: ['Teo'], summary: 'Smuggler.' }] });
  novel.writeData('brief.md', '# Brief\n\nPOV: Mara, close third, past tense. British spelling.');
  novel.store('chapter-log.json', [{ number: 1, title: 'Storm', summary: 'Teo washes ashore and Mara hides him.', words: 2000 }]);
  novel.write(`${novel.chapterFolder() === '.' ? '' : novel.chapterFolder() + '/'}01 Storm.md`.replace(/^\//, ''), '# Storm\n\n' + Array.from({ length: 10 }, (_, i) => para(150, `Old${i}`)).join('\n\n'));
  return novel;
}

const PLAN = {
  title: 'The Lamp Room',
  scenes: [
    { summary: 'Mara questions Teo in the lamp room.', cast: ['Mara', 'Teo'], mature: 'none', words: 1500, beats: [{ goal: 'Mara finds the wound', words: 500 }, { goal: 'Teo lies', words: 500 }, { goal: 'She sees through it', words: 500 }] },
    { summary: 'The revenue cutter arrives.', cast: ['Mara'], mature: 'violence', words: 1500, beats: [{ goal: 'Lights on the water', words: 500 }, { goal: 'Mara signals', words: 500 }, { goal: 'Shots', words: 500 }] },
    { summary: 'Aftermath; Mara decides to keep him.', cast: ['Mara', 'Teo'], mature: 'none', words: 1500, beats: [{ goal: 'Silence', words: 500 }, { goal: 'The choice', words: 500 }, { goal: 'The hook', words: 500 }] },
  ],
};

function stubs(o = {}) {
  const calls = { direct: [], write: [] };
  return {
    calls,
    deps: {
      direct: async input => { if (input.guard?.purpose === 'canon-check') { (calls.checks ||= []).push(input); return o.check ? o.check(input) : { conflicts: [] }; } calls.direct.push(input); return o.plan || PLAN; },
      write: async req => { calls.write.push(req); return o.write ? o.write(req, calls.write.length) : para(500, `Beat${calls.write.length}`); },
      helper: async () => ({ minorRisk: 'none' }),
      model: 'mistral-nemo:12b',
      ...o.deps,
    },
  };
}

test('a full chapter is drafted offline: one director call, 9 beat calls, about 4,500 words, nothing saved', async () => {
  const novel = novelFixture();
  const before = novel.allMarkdown().sort();
  const { calls, deps } = stubs();
  const r = await director.draftChapter(novel, { note: 'make it tense' }, deps);
  assert.equal(calls.direct.length, 1);
  assert.equal(calls.write.length, 9);
  assert.equal(r.title, 'The Lamp Room');
  assert.equal(r.scenes.length, 3);
  assert.ok(r.words >= 4400 && r.words <= 4600, String(r.words));
  assert.equal((r.text.match(/\* \* \*/g) || []).length, 2, 'scene breaks between scenes');
  assert.ok(r.scenes.every(s => s.beats.every(b => b.model === 'mistral-nemo:12b' && b.provenance === 'ai-generated')));
  assert.deepEqual(novel.allMarkdown().sort(), before, 'no chapter file was created or changed');
});

test('every beat prompt is raw, within 16K, has no ban list, and continues the text written so far', async () => {
  const novel = novelFixture();
  const { calls, deps } = stubs();
  await director.draftChapter(novel, {}, deps);
  for (const [i, w] of calls.write.entries()) {
    assert.equal(w.raw, true);
    assert.equal(w.options.num_ctx, 16384);
    assert.ok(w.tokens + w.options.num_predict <= 16384, `beat ${i}`);
    assert.ok(w.options.num_predict >= 1500 && w.options.num_predict <= 2500, String(w.options.num_predict));
    assert.ok(w.options.temperature >= 0.85 && w.options.temperature <= 1 && w.options.min_p === 0.05 && w.options.top_k === 0 && w.options.top_p === 1);
    assert.ok(!/tapestry of emotions/i.test(w.prompt), 'banned phrases are enforced elsewhere, never listed in the prompt');
    assert.ok(w.prompt.includes('Keeper of the light.'), 'codex entry matched by alias');
  }
  assert.ok(calls.write[1].prompt.includes('Beat1 '), 'beat 2 sees beat 1');
  assert.ok(calls.write[0].prompt.includes('Old9 '), 'the first beat sees the end of the previous chapter');
  assert.ok(calls.write[2].prompt.includes('Lights on the water'), "the last beat of a scene sees the next scene's first beat");
});

test('the director gets brief, log and cards to make, but never the local writer\'s prose', async () => {
  const novel = novelFixture();
  const { calls, deps } = stubs();
  await director.draftChapter(novel, { note: 'make it tense' }, deps);
  const d = calls.direct[0];
  assert.equal(d.guard.purpose, 'scene-cards');
  assert.ok(d.prompt.includes('make it tense') && d.prompt.includes('Teo washes ashore'));
  assert.ok(!/Beat\d/.test(JSON.stringify(d)));
});

// ---------- the minor gate around every beat ----------
const SEXUAL = { title: 'Night', scenes: [{ summary: 'Mara and Teo, finally.', cast: ['Mara', 'Teo'], mature: 'sexual', words: 1000, beats: [{ goal: 'a', words: 500 }, { goal: 'b', words: 500 }] }] };

test('sexual scene: the gate runs before and after each beat, explicit output is registered for claudeGuard', async () => {
  const novel = novelFixture();
  novel.saveSettings({ chapterMin: 1000, chapterMax: 1000 });   // the plan's length, so its beats are not scaled
  const asked = [];
  const { calls, deps } = stubs({ plan: SEXUAL, deps: { helper: async t => { asked.push(t); return { minorRisk: 'none' }; } } });
  const r = await director.draftChapter(novel, {}, deps);
  assert.equal(calls.write.length, 2);
  assert.ok(calls.write.every(w => w.private === true), 'the writer is told to stay on this PC');
  // M4 step 3 batches the helper (HANDOFF Part 4 P0 item 4): once before the scene and once after it on the whole
  // scene, so the models don't swap for every beat; the bible and word checks still run before and after each beat.
  assert.equal(asked.length, 2, 'helper before the scene + helper after the whole scene');
  for (const b of r.scenes[0].beats) assert.ok(asked[1].includes(b.text.trim().slice(0, 40)), 'the after check sees every beat');
  assert.ok(guard.Firewall.forNovel(novel).match(r.scenes[0].beats[0].text) != null, 'explicit output is fenced off from Claude');
});

test('sexual scene with a 17-year-old in the bible: blocked before any writing', async () => {
  const novel = novelFixture();
  const s = novel.load('setup.json');
  s.lists.characters[1].fields.age = '17';
  novel.store('setup.json', s);
  const { calls, deps } = stubs({ plan: SEXUAL });
  await assert.rejects(director.draftChapter(novel, {}, deps), e => e.code === 'MINOR_GATE' && /Teodor Hale/.test(e.message));
  assert.equal(calls.write.length, 0);
  assert.equal(novel.load('inkwright/minor-gate-log.json').events.at(-1).stage, 'before');
});

test('sexual scene whose output signals a minor: the beat is discarded unsaved and nothing is returned', async () => {
  const novel = novelFixture();
  const before = novel.allMarkdown().sort();
  const { deps } = stubs({ plan: SEXUAL, write: () => 'She remembered being a teenager. ' + words(400) });
  await assert.rejects(director.draftChapter(novel, {}, deps), e => e.code === 'MINOR_GATE');
  assert.deepEqual(novel.allMarkdown().sort(), before);
  const log = JSON.stringify(novel.load('inkwright/minor-gate-log.json'));
  assert.ok(log.includes('"after"') && !log.includes('teenager'));
});

test('an unknown content level from the director fails closed', async () => {
  const novel = novelFixture();
  const plan = { title: 'x', scenes: [{ ...SEXUAL.scenes[0], mature: 'spicy' }] };
  const { calls, deps } = stubs({ plan });
  await assert.rejects(director.draftChapter(novel, {}, deps), e => e.code === 'MINOR_GATE');
  assert.equal(calls.write.length, 0);
});

test('cancelling stops between beats', async () => {
  const novel = novelFixture();
  const ac = new AbortController();
  const { calls, deps } = stubs({ write: (_r, n) => { if (n === 2) ac.abort(); return para(500, 'x'); } });
  await assert.rejects(director.draftChapter(novel, {}, { ...deps, signal: ac.signal }), e => e.cancelled === true);
  assert.equal(calls.write.length, 2);
});

// ---------- the real local writer: Ollama /api/generate in raw mode ----------
function fakeOllama(handler) {
  return new Promise(resolve => {
    const seen = [];
    const srv = http.createServer((req, res) => {
      let body = '';
      req.on('data', d => (body += d));
      req.on('end', () => { const j = body ? JSON.parse(body) : null; seen.push({ url: req.url, body: j }); handler(req, res, j); });
    }).listen(0, '127.0.0.1', () => resolve({ host: `http://127.0.0.1:${srv.address().port}`, seen, close: () => srv.close() }));
  });
}

test('ollama.generate streams a raw completion and returns text and token counts', async () => {
  const f = await fakeOllama((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
    res.end(['{"response":" and the","done":false}', '{"response":" wind came in.","done":false}', '{"response":"","done":true,"done_reason":"stop","eval_count":7,"prompt_eval_count":120}'].join('\n') + '\n');
  });
  try {
    const got = [];
    const r = await ollama.generate(f.host, { model: 'nemo', prompt: 'P', options: { num_ctx: 16384 }, onToken: t => got.push(t) });
    assert.deepEqual(r, { text: ' and the wind came in.', evalCount: 7, promptEvalCount: 120, doneReason: 'stop' });
    assert.equal(got.join(''), ' and the wind came in.');
    const b = f.seen[0].body;
    assert.equal(f.seen[0].url, '/api/generate');
    assert.equal(b.raw, true);
    assert.equal(b.think, false);
    assert.equal(b.stream, true);
    assert.equal(b.options.num_ctx, 16384);
  } finally { f.close(); }
});

test('localWriter refuses a remote host or a cloud model for a private (sexual) beat', async () => {
  const w = director.localWriter({ host: 'http://192.168.0.9:11434', model: 'nemo', generate: async () => ({ text: 'x' }) });
  await assert.rejects(w({ prompt: 'p', options: {}, private: true }), e => e.code === 'MATURE_REMOTE');
  const c = director.localWriter({ host: 'http://127.0.0.1:11434', model: 'gpt-oss:120b-cloud', generate: async () => ({ text: 'x' }) });
  await assert.rejects(c({ prompt: 'p', options: {}, private: true }), e => e.code === 'MATURE_REMOTE');
  const ok = director.localWriter({ host: 'http://192.168.0.9:11434', model: 'nemo', generate: async () => ({ text: 'fine' }) });
  assert.equal(await ok({ prompt: 'p', options: {}, private: false }), 'fine');
});

test('Context Inspector: every beat call reports its blocks, tokens and why each codex entry is in or out', async () => {
  const novel = novelFixture();
  const { calls, deps } = stubs();
  const seen = [];
  await director.draftChapter(novel, {}, { ...deps, onContext: c => seen.push(c) });
  assert.equal(seen.length, calls.write.length);
  const c = seen[0];
  assert.match(c.call, /Scene 1, beat 1/);
  assert.ok(c.tokens > 0 && c.numCtx === 16384 && c.generate >= 1500);
  for (const k of ['rules', 'card', 'codex', 'summary', 'exemplars', 'recent']) assert.ok(k in c.sections, k);
  const keeper = c.codex.find(x => x.included);
  assert.ok(keeper && /mentioned/.test(keeper.reason), JSON.stringify(c.codex));
  assert.ok(c.codex.every(x => typeof x.reason === 'string' && typeof x.tokens === 'number'));
});

test('the author\'s codex edits are used: a manual entry stays out, an always-on entry is in every beat', async () => {
  const novel = novelFixture();
  const ctx = director.context(novel);
  const first = ctx.codex[0];
  novel.store('inkwright/codex.json', [{ ...first, activation: 'manual' }, { id: 'tide', name: 'Tide Law', kind: 'lore', aliases: [], activation: 'always', priority: 9, tokenBudget: 100, text: 'TIDE-LAW-TEXT', progressions: [] }]);
  const { calls, deps } = stubs();
  await director.draftChapter(novel, {}, deps);
  assert.ok(calls.write.every(w => w.prompt.includes('TIDE-LAW-TEXT')));
  assert.ok(calls.write.every(w => !w.prompt.includes(`### ${first.name}\n`)));
});

// ---------- M10: overnight runs survive a forced restart (HANDOFF Part 4 item 15, acceptance scenario 14) ----------
function memoryCheckpoint() {
  let saved = null;
  return { load: () => (saved ? structuredClone(saved) : null), save: s => { saved = structuredClone(s); }, get saved() { return saved; } };
}

test('a checkpoint is saved after every beat; after a crash the chapter resumes after the last finished beat, without a new plan', async () => {
  const novel = novelFixture();
  const cp = memoryCheckpoint();
  const first = stubs({ write: (_r, n) => { if (n === 5) throw new Error('the app was killed'); return para(500, `First${n}`); } });
  await assert.rejects(director.draftChapter(novel, {}, { ...first.deps, checkpoint: cp }), /killed/);
  assert.equal(cp.saved.scenes.length, 1);       // scene 1 finished (3 beats)
  assert.equal(cp.saved.beats.length, 1);        // scene 2: 1 beat finished
  const again = stubs({ write: (_r, n) => para(500, `Again${n}`) });
  const r = await director.draftChapter(novel, {}, { ...again.deps, checkpoint: cp });
  assert.equal(again.calls.direct.length, 0);    // the plan came from the checkpoint
  assert.equal(again.calls.write.length, 5);     // only the 5 missing beats
  assert.ok(again.calls.write[0].prompt.includes('First4 '), 'the first new beat continues from the last saved one');
  assert.equal(r.scenes.length, 3);
  assert.deepEqual(r.scenes.flatMap(s => s.beats).map(b => b.text.split(' ')[0]), ['First1', 'First2', 'First3', 'First4', 'Again1', 'Again2', 'Again3', 'Again4', 'Again5']);
  assert.ok(r.words >= 4400 && r.words <= 4600, String(r.words));
});

test('drafts made earlier the same night count as the chapters before this one', () => {
  const novel = novelFixture();
  const base = director.context(novel);
  const c = director.context(novel, [{ title: 'The Lamp Room', text: 'Mara lit the lamp. The end of the night draft.', scenes: [{ summary: 'Mara questions Teo.' }] }]);
  assert.equal(c.nextNumber, base.nextNumber + 1);
  assert.match(c.prevText, /The end of the night draft/);
  assert.match(c.logText, /The Lamp Room/);
  assert.match(c.logText, /Mara questions Teo/);
});

// ---------- author's list 2026-12-14: the local writer follows the chapter plan; who plans the scenes ----------
test('the director follows the next plan card, and a night\'s later chapters take the cards after it', async () => {
  const novel = novelFixture();
  novel.store('roadmap.json', { ...novel.load('roadmap.json'), cards: [
    { id: 'card-b', title: 'The Cutter', synopsis: 'The revenue cutter searches the cove.', order: 2 },
    { id: 'card-a', title: 'Lamp Room', synopsis: 'Mara finds the wound and keeps quiet.', order: 1 },
  ] });
  const { calls, deps } = stubs();
  const r = await director.draftChapter(novel, {}, deps);
  assert.match(calls.direct[0].prompt, /PLAN CARD[\s\S]*Lamp Room[\s\S]*finds the wound/);
  assert.equal(r.cardId, 'card-a');
  const s2 = stubs();
  const r2 = await director.draftChapter(novel, { pending: [{ title: 'x', text: 'y', scenes: [] }] }, s2.deps);
  assert.match(s2.calls.direct[0].prompt, /The Cutter/);
  assert.equal(r2.cardId, 'card-b');
});

test('who plans the scenes: Claude, the writer model, or another local model (swapped on the card)', async () => {
  const base = { ollamaHost: 'http://127.0.0.1:11434', ollamaModel: 'nemo:12b', helperModel: '' };
  const seen = [];
  const complete = async o => { seen.push([o.via, o.model]); return { value: PLAN }; };
  const ensured = [];
  const ensure = async (_h, m) => { ensured.push(m); return { unloaded: [], loadedMs: 1, gpu: 1 }; };
  // 'auto' follows the backend: Claude signed in → Claude
  await director.realDeps({ ...base, backend: 'claude' }, { complete, ensure }).direct({ guard: { purpose: 'scene-cards' } });
  // local, with its own model
  const d = director.realDeps({ ...base, backend: 'claude', director: 'local', directorModel: 'qwen3:14b' }, { complete, ensure });
  await d.phase('director'); await d.direct({ guard: { purpose: 'scene-cards' } }); await d.phase('writer');
  // Claude directs although the app is in local-only mode
  await director.realDeps({ ...base, backend: 'ollama', director: 'claude' }, { complete, ensure }).direct({ guard: { purpose: 'scene-cards' } });
  assert.deepEqual(seen, [['claude', undefined], ['local', 'qwen3:14b'], ['claude', undefined]]);
  assert.deepEqual(ensured, ['qwen3:14b', 'nemo:12b'], 'the director model is loaded for the plan, then swapped for the writer');
  assert.equal(director.directorOf({ ...base, backend: 'ollama' }).via, 'local');
  assert.equal(director.directorOf({ ...base, backend: 'ollama' }).model, 'nemo:12b');
});

test('KoboldCpp can also plan the scenes: no swap when it writes too', async () => {
  const calls = [];
  const kobold = { ensure: async () => { calls.push('kobold.start'); return { started: calls.length === 1, ms: 1 }; }, stop: async () => { calls.push('kobold.stop'); return true; } };
  const s = { ollamaHost: 'http://127.0.0.1:11434', ollamaModel: 'x', helperModel: '', writerBackend: 'koboldcpp', koboldHost: 'http://127.0.0.1:5001',
    koboldExe: 'k.exe', koboldModel: 'C:\\m\\rocinante.gguf', director: 'local', directorModel: 'koboldcpp' };
  const generate = async (_h, o) => { calls.push(o.prompt.includes('[INST]') ? 'kobold.direct' : 'kobold.write'); return { text: JSON.stringify(PLAN) }; };
  const d = director.realDeps(s, { kobold, generate, unloadAll: async () => [] });
  await d.phase('director');
  const plan = await d.direct({ guard: { purpose: 'scene-cards' }, system: 'S', prompt: 'P', schema: director.CARD_SCHEMA });
  assert.equal(plan.title, 'The Lamp Room');
  await d.phase('writer');
  assert.deepEqual(calls, ['kobold.start', 'kobold.direct', 'kobold.start']);
});

test('a beat that stops well short of its length is continued from where it stopped (at most twice), each part gated', async () => {
  const novel = novelFixture();
  // the first answer of every beat is 100 words (of 500 wanted); continuations are 250 words
  const { calls, deps } = stubs({ write: (req, n) => (calls.write.filter(w => w.beatGoal === req.beatGoal).length === 1 ? para(100, `Short${n}`) : para(250, `More${n}`)) });
  const origWrite = deps.write;
  deps.write = async req => { req.beatGoal = req.prompt.match(/This beat \(\d of \d\): ([^.]+)/)?.[1]; return origWrite(req); };
  const r = await director.draftChapter(novel, {}, deps);
  const beat = r.scenes[0].beats[0];
  assert.ok(beat.words >= 340 && beat.words <= 620, String(beat.words));
  assert.ok(calls.write[1].prompt.includes('Short1'), 'the continuation sees the short part');
  assert.ok(calls.write.length <= 27);
});

test('a finished last paragraph is pre-filled with a paragraph break, so the model writes on instead of ending its turn at once', async () => {
  // live check 2026-12-14: Nemo answered a finished pre-filled paragraph with an end token (1 token, empty beat),
  // and every later beat got the same prompt and came back empty too
  const done = pb.build({ rules: 'R', card: 'C', recent: 'Old.\n\nShe closed the ledger, her mind made up.', template: 'mistral' });
  assert.ok(done.prompt.endsWith('her mind made up.\n\n'), JSON.stringify(done.prompt.slice(-40)));
  assert.equal(done.lead, '\n\n');
  const open = pb.build({ rules: 'R', card: 'C', recent: 'Old.\n\nShe opened the door and', template: 'mistral' });
  assert.equal(open.lead, '');
  const quoted = pb.build({ rules: 'R', card: 'C', recent: 'Old.\n\n"They are looking for something specific."', template: 'chatml' });
  assert.equal(quoted.lead, '\n\n');
  // the beat's text then starts its own paragraph
  const novel = novelFixture();
  const { deps } = stubs({ write: (_req, n) => `${para(500, `New${n}`)}.` });
  const r = await director.draftChapter(novel, {}, deps);
  assert.ok(r.scenes[0].beats[1].text.startsWith('\n\n'), JSON.stringify(r.scenes[0].beats[1].text.slice(0, 20)));
});

test('the director is told the chapter length the author set, so the scene cards add up to it', async () => {
  const novel = novelFixture();
  novel.saveSettings({ chapterMin: 2500, chapterMax: 3500 });
  const { calls, deps } = stubs();
  await director.draftChapter(novel, {}, deps);
  assert.match(calls.direct[0].prompt, /about 3,000 words in total \(2,500–3,500\)/);
  assert.match(calls.direct[0].prompt, /2–3 scenes/);
});

test('a beat that runs far past its length is cut at a paragraph break, so the chapter keeps its length', async () => {
  const novel = novelFixture();
  const long = n => Array.from({ length: 8 }, (_, k) => `${para(200, `P${n}x${k}`)}.`).join('\n\n');   // 1,600 words in 8 paragraphs
  const { deps } = stubs({ write: (_req, n) => long(n) });
  const r = await director.draftChapter(novel, {}, deps);
  for (const s of r.scenes) for (const b of s.beats) {
    assert.ok(b.words <= 500 * 1.35 + 5, String(b.words));
    assert.ok(/\.$/.test(b.text.trim()), 'ends at the end of a paragraph');
  }
});

// Live check 2026-12-14 (KoboldCpp + Rocinante): the director asked for 8 beats of 600 words for a 3,000-word chapter
// and the chapter came out at 4,650 words. The beats are now scaled so they add up to the length the author set.
test('beats that add up to far more (or less) than the chapter length are scaled to it', async () => {
  const novel = novelFixture();
  novel.saveSettings({ chapterMin: 2500, chapterMax: 3500 });
  const { calls, deps } = stubs({ write: (req) => para(Number(/About (\d+) words/.exec(req.prompt)?.[1] || 500), 'B') });
  const r = await director.draftChapter(novel, {}, deps);   // PLAN: 9 beats of 500 = 4,500 words
  const asked = calls.write.map(c => Number(/About (\d+) words/.exec(c.prompt)?.[1]));
  assert.equal(asked.length, 9);
  assert.ok(asked.every(n => n >= 320 && n <= 350), asked.join(','));
  assert.ok(r.words >= 2800 && r.words <= 3200, String(r.words));
  const short = stubs({ plan: { title: 'Short', scenes: [{ summary: 's', cast: [], mature: 'none', words: 800, beats: [{ goal: 'a', words: 400 }, { goal: 'b', words: 400 }] }] } });
  await director.draftChapter(novelFixture(), {}, short.deps);
  assert.deepEqual(short.calls.write.filter(c => !/more words/.test(c.prompt)).map(c => /About (\d+) words/.exec(c.prompt)?.[1]), ['1500', '1500'], 'a short plan is stretched');
});

test('ADR 044: each draft is learned from; the next one sends the repeated phrase as a ban, and the novel’s names', async () => {
  const novel = novelFixture();
  const slopLine = 'A cold knot of worry settled. Later the cold knot of worry came back.';
  const first = stubs({ write: (_r, n) => `${slopLine} ${para(500, `B${n}`)}` });
  await director.draftChapter(novel, {}, first.deps);
  assert.deepEqual(first.calls.write[0].bans, [], 'nothing learned before the first draft');
  assert.ok(first.calls.write[0].names.includes('Mara Venn') && first.calls.write[0].names.includes('Teo'));
  const second = stubs({ write: (_r, n) => `${slopLine} ${para(500, `C${n}`)}` });
  await director.draftChapter(novel, {}, second.deps);   // one draft only: still not banned
  assert.ok(!second.calls.write[0].bans.includes('cold knot of worry'));
  const third = stubs();
  await director.draftChapter(novel, {}, third.deps);
  assert.ok(third.calls.write[0].bans.includes('cold knot of worry'), 'two drafts repeated it');
});

test('ADR 044: the KoboldCpp writer sends the bans, names and the author’s sampler choice', async () => {
  const seen = [];
  const w = director.koboldWriter({ host: 'http://127.0.0.1:5001', sampler: 'classic', generate: async (_h, o) => { seen.push(o.options); return { text: 'ok' }; } });
  await w({ prompt: 'p', options: { temperature: 0.9 }, bans: ['cold knot of worry'], names: ['Elara'] });
  assert.deepEqual(seen[0], { temperature: 0.9, extra_bans: ['cold knot of worry'], names: ['Elara'], sampler: 'classic' });
});

test('ADR 045: the director sees the author’s Story Bible edits, the later plan cards, and is told inventions are wanted', async () => {
  const novel = novelFixture();
  const bible = '# Story Bible\n\n## 3. Characters\n\n### Mara Venn\n- Age: 29\n';
  novel.writeData('planning-base/Story Bible.md', bible);
  novel.write('Story Bible.md', bible.replace('29', '31'));
  novel.store('roadmap.json', { ...novel.load('roadmap.json'), cards: [{ id: 'c1', order: 0, title: 'The Lamp Room', synopsis: 'Mara questions Teo.' }, { id: 'c2', order: 1, title: 'The Betrayal', synopsis: 'Teo sells the light to the cutter.' }] });
  const { calls, deps } = stubs();
  const r = await director.draftChapter(novel, {}, deps);
  const p = calls.direct[0];
  assert.match(p.prompt, /AUTHOR'S OWN CHANGES TO THE STORY BIBLE[\s\S]*Mara Venn: Age: 31/);
  assert.match(p.prompt, /PLANNED FOR LATER CHAPTERS[\s\S]*The Betrayal/);
  assert.match(p.system, /Never contradict it/);
  assert.match(p.system, /be bold: invent/);
  assert.match(calls.write[0].prompt, /Age: 31/, 'the writer gets the change too');
  assert.equal(calls.checks.length, 1, 'one canon check');
  assert.match(calls.checks[0].prompt, /THE SCENE CARDS TO CHECK[\s\S]*Mara questions Teo/);
  assert.deepEqual(r.canonFixed, []);
});

test('ADR 045: a contradiction found by the canon check is sent back once; the fixed plan is written', async () => {
  const novel = novelFixture();
  const fixedPlan = { ...PLAN, title: 'The Lamp Room (fixed)' };
  let n = 0;
  const { calls, deps } = stubs({ check: () => ({ conflicts: [{ scene: 2, problem: 'Mara shoots, but she has never held a gun.', fix: 'She signals instead.' }] }),
    deps: { direct: async input => { if (input.guard?.purpose === 'canon-check') return { conflicts: [{ scene: 2, problem: 'Mara shoots, but she has never held a gun.', fix: 'She signals instead.' }] }; calls.direct.push(input); n++; return n === 1 ? PLAN : fixedPlan; } } });
  const r = await director.draftChapter(novel, {}, deps);
  assert.equal(calls.direct.length, 2);
  assert.match(calls.direct[1].prompt, /CANON CHECK FOUND[\s\S]*never held a gun[\s\S]*She signals instead/);
  assert.match(calls.direct[1].prompt, /Keep everything else/);
  assert.equal(r.title, 'The Lamp Room (fixed)');
  assert.deepEqual(r.canonFixed, ['Mara shoots, but she has never held a gun.']);
});

test('ADR 045: a failed canon check never stops the chapter; inventions and new names are listed for review', async () => {
  const novel = novelFixture();
  const plan = { ...PLAN, inventions: ['The lamp has a hidden second lens'], scenes: PLAN.scenes.map((s, i) => i === 1 ? { ...s, cast: ['Mara', 'Captain Orrin'] } : s) };
  const { deps } = stubs({ plan, deps: {} });
  const base = deps.direct;
  deps.direct = async input => { if (input.guard?.purpose === 'canon-check') throw new Error('bad JSON'); return base(input); };
  const r = await director.draftChapter(novel, {}, deps);
  assert.deepEqual(r.canonRisks, ['The lamp has a hidden second lens', 'new character: Captain Orrin']);
  const id = require('../electron/core/staging.cjs').stage(novel, r);
  assert.deepEqual(require('../electron/core/staging.cjs').get(novel, id).canonRisks, r.canonRisks);
});

// ---------- "Why this example?" (ADR 063): each scene remembers which passages the writer really saw ----------
const example = (/** @type {number} */ id, n = 60) => ({ id, title: `Book ${id}`, author: 'A. Writer', text: `EXAMPLE-${id} ${words(n)}`, tokens: 100, why: 'lamp', at: 0, length: 10, mark: 'abc' });

test('a scene lists the passages that fitted into its prompt, without their text', async () => {
  let scene = 0;
  const { calls, deps } = stubs({ deps: { references: { forScene: () => (++scene === 1 ? [example(1), example(2, 6000)] : scene === 2 ? [example(3)] : []) } } });
  const r = await director.draftChapter(novelFixture(), {}, deps);
  assert.ok(calls.write[0].prompt.includes('EXAMPLE-1') && !calls.write[0].prompt.includes('EXAMPLE-2'), 'the second is too long to fit');
  assert.deepEqual(r.scenes.map(s => (s.references || []).map(x => x.id)), [[1], [3], []]);
  assert.ok(!JSON.stringify(r).includes('EXAMPLE-'), 'no book text in the draft');
});

test('after a restart, a scene still lists what its first beats were written with', async () => {
  const novel = novelFixture(), cp = memoryCheckpoint();
  const first = stubs({ write: (_r, n) => { if (n === 5) throw new Error('the app was killed'); return para(500, `First${n}`); }, deps: { references: { forScene: () => [example(1)] } } });
  await assert.rejects(director.draftChapter(novel, {}, { ...first.deps, checkpoint: cp }), /killed/);
  assert.ok(!JSON.stringify(cp.saved).includes('EXAMPLE-'));
  const again = stubs({ deps: { references: { forScene: () => [example(2)] } } });
  const r = await director.draftChapter(novel, {}, { ...again.deps, checkpoint: cp });
  assert.deepEqual(r.scenes.map(s => s.references.map(x => x.id)), [[1], [1, 2], [2]]);
});

test('the names of a scene\'s cast are not searched for in the reference books', async () => {
  const asked = [];
  const { deps } = stubs({ plan: { ...PLAN, scenes: [{ ...PLAN.scenes[0], cast: ['Mara', 'Wren'] }] }, deps: { references: { forScene: (/** @type {any} */ s) => { asked.push(s.names); return []; } } } });
  await director.draftChapter(novelFixture(), {}, deps);
  assert.ok(asked[0].includes('Wren'), 'also when the codex does not know the name');
});

// ---------- fade to black (step 3.3, ADR 069) ----------

test('explicit scenes are the default; only the setting "fade" turns fading on', () => {
  const { DEFAULTS } = require('../electron/core/settings.cjs');
  assert.equal(DEFAULTS.matureScenes, 'explicit');
  const fade = m => director.realDeps({ ...DEFAULTS, ollamaModel: 'w', ...(m === undefined ? {} : { matureScenes: m }) }).fade;
  assert.deepEqual([fade(undefined), fade('explicit'), fade('fade')], [false, false, true]);
  assert.equal(director.realDeps({ ...DEFAULTS, writerBackend: 'koboldcpp', matureScenes: 'fade' }).fade, true, 'with KoboldCpp too');
});

test('fade to black: the planner and the writer are told, and every gate stays as it is', async () => {
  const asked = [], refs = [];
  const run = async (/** @type {boolean} */ fade) => {
    const novel = novelFixture();
    novel.saveSettings({ chapterMin: 1000, chapterMax: 1000 });
    const { calls, deps } = stubs({ plan: SEXUAL, deps: { fade, helper: async t => { asked.push(t); return { minorRisk: 'none' }; }, references: { forScene: s => { refs.push(s.adult); return []; } } } });
    return { novel, calls, r: await director.draftChapter(novel, {}, deps) };
  };
  const on = await run(true);
  assert.match(on.calls.direct[0].prompt, /fade to black/i);
  assert.match(on.calls.direct[0].prompt, /still "sexual"/, 'the scene keeps its mark, so the gates still see it');
  assert.ok(on.calls.write.every(w => w.private === true && /FADE TO BLACK/.test(w.prompt)));
  assert.equal(asked.length, 2, 'the helper checks before and after the scene, as always');
  assert.ok(guard.Firewall.forNovel(on.novel).match(on.r.scenes[0].beats[0].text) != null, 'fenced off from Claude, as always');
  assert.equal(on.r.scenes[0].mature, 'sexual');
  assert.equal(on.r.scenes[0].fade, true);
  const off = await run(false);
  assert.ok(![...off.calls.direct, ...off.calls.write].some(c => /fade to black/i.test(c.prompt)));
  assert.equal(off.r.scenes[0].fade, undefined);
  assert.deepEqual(refs, [false, true], 'no explicit example passages when it fades');
});

test('fade to black: a writer that goes on anyway is cut at the paragraph where it becomes explicit, and is not asked to carry on', async () => {
  const novel = novelFixture();
  novel.saveSettings({ chapterMin: 1000, chapterMax: 1000 });
  const text = `She closed the door. ${words(60)}\n\nHe took her hand. ${words(60)}\n\nThey made love until dawn. ${words(300)}\n\nMorning came. ${words(30)}`;
  const said = [];
  const { calls, deps } = stubs({ plan: SEXUAL, write: () => text, deps: { fade: true, onStage: m => said.push(m) } });
  const r = await director.draftChapter(novel, {}, deps);
  assert.equal(calls.write.length, 2, 'one call for each beat');
  for (const b of r.scenes[0].beats) assert.ok(b.text.includes('He took her hand.') && !/made love|Morning came/.test(b.text));
  assert.ok(said.some(m => /faded to black/i.test(m)));
  const { deps: plain } = stubs({ plan: SEXUAL, write: () => text });
  assert.ok((await director.draftChapter(novelFixture(), {}, plain)).text.includes('They made love'), 'not cut by default');
});

test('fade to black: text that signals a minor still stops the draft, also in the part that would be cut', async () => {
  const novel = novelFixture();
  const { deps } = stubs({ plan: SEXUAL, write: () => `She closed the door. ${words(100)}\n\nThey made love. She remembered being a teenager. ${words(300)}`, deps: { fade: true } });
  await assert.rejects(director.draftChapter(novel, {}, deps), e => e.code === 'MINOR_GATE');
});
