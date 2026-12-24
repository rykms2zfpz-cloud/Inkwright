// M5: brainstorm with ~8 cards (HANDOFF Part 2.2, 2.2c, Part 4 item 10; acceptance scenarios 9 and 19).
// Claude gives 4 cards (verbalized sampling), the local helper 4 (persona slots, temperature ladder); the author picks,
// Claude merges and keeps every proper noun; every decision is stored with all cards and the selection.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const bs = require('../electron/core/brainstorm.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const fresh = () => createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-bs-')));
const Q = { topic: 'magic', question: 'What does magic cost?', problem: 'The system needs a price.', premise: 'A lamplighter finds a drowned harbour.', decisions: ['Genre: progression fantasy', 'Rule: magic is rare'] };

// fakes that record every prompt
function fakes({ claudeFails = false, localFails = false, names = true } = {}) {
  const calls = { claude: [], local: [] };
  let n = 0;
  // three words unique to each card, so the cards are not near-duplicates of each other
  const card = (src, i) => { const k = n++; return { title: `${src} idea ${i}`, pitch: names ? `Wren trades w${k}a w${k}b w${k}c to the Tidewarden of Saltmere.` : `Plain w${k}a w${k}b w${k}c.`, implications: 'Costs pile up.', risks: 'Could feel grim.' }; };
  return {
    calls,
    deps: {
      claude: claudeFails ? async () => { throw new Error('usage limit'); } : async o => {
        calls.claude.push(o);
        if (o.purpose === 'brainstorm.cards') {
          const k = o.count;
          return { candidates: Array.from({ length: k + 1 }, (_, i) => ({ ...card('C', i + 1), probability: 0.05 + i * 0.01 })) };
        }
        return o.reply;
      },
      local: localFails ? async () => { throw new Error('Ollama is not running'); } : async o => { calls.local.push(o); return card('L', calls.local.length); },
      localModel: 'nemo:12b',
    },
  };
}

// ---------- generating cards ----------
test('a question gives 8 cards: 4 from Claude, 4 from the local helper, each with a source badge', async () => {
  const f = fakes();
  const r = await bs.generate(Q, f.deps);
  assert.equal(r.cards.length, 8);
  assert.equal(r.cards.filter(c => c.source === 'claude').length, 4);
  assert.equal(r.cards.filter(c => c.source === 'local').length, 4);
  assert.ok(r.cards.filter(c => c.source === 'local').every(c => c.model === 'nemo:12b'));
  assert.equal(new Set(r.cards.map(c => c.id)).size, 8);
  for (const c of r.cards) for (const k of ['title', 'pitch', 'implications', 'risks']) assert.equal(typeof c[k], 'string');
});

test('Claude uses verbalized sampling (candidates with probabilities from the tails); the helper uses 4 personas and a temperature ladder', async () => {
  const f = fakes();
  await bs.generate(Q, f.deps);
  const cl = f.calls.claude.find(c => c.purpose === 'brainstorm.cards');
  assert.match(cl.prompt, /probabilit/i);
  assert.match(cl.prompt, /0\.10/);
  assert.deepEqual(f.calls.local.map(c => c.temperature), [0.8, 1.0, 1.15, 1.3]);       // Bold = default
  assert.equal(new Set(f.calls.local.map(c => c.persona)).size, 4);
  assert.ok(f.calls.local.every(c => c.minP === 0.08));
});

test('wildness shifts the temperature ladder', async () => {
  const g = fakes(); await bs.generate({ ...Q, wildness: 'grounded' }, g.deps);
  const w = fakes(); await bs.generate({ ...Q, wildness: 'wild' }, w.deps);
  const max = calls => Math.max(...calls.map(c => c.temperature));
  assert.ok(max(g.calls.local) < 1.3 && max(w.calls.local) > 1.3);
});

test('creativity first (scenario 19): card prompts carry no rule list and no "must fit" wording, only inspiration', async () => {
  const f = fakes();
  await bs.generate({ ...Q, rules: 'RULE-TEXT-SHOULD-NOT-APPEAR' }, f.deps);
  for (const c of [...f.calls.claude.filter(x => x.purpose === 'brainstorm.cards'), ...f.calls.local]) {
    const text = `${c.system}\n${c.prompt}`;
    assert.doesNotMatch(text, /RULE-TEXT-SHOULD-NOT-APPEAR/);
    assert.doesNotMatch(text, /must (fit|follow|obey|respect)|consistent with|do not break|stay within/i);
    assert.match(text, /may break or twist/i);
  }
});

test('"8 more" tells both models which premises were rejected', async () => {
  const f = fakes();
  await bs.generate({ ...Q, rejected: ['Blood price — magic costs blood'] }, f.deps);
  for (const c of [...f.calls.claude.filter(x => x.purpose === 'brainstorm.cards'), ...f.calls.local]) assert.match(c.prompt, /do not repeat these premises[\s\S]*Blood price/i);
});

test('fallbacks: without Claude the helper makes all 8; without the helper Claude makes all 8; each with a warning', async () => {
  const a = fakes({ claudeFails: true });
  const ra = await bs.generate(Q, a.deps);
  assert.equal(ra.cards.length, 8); assert.ok(ra.cards.every(c => c.source === 'local'));
  assert.match(ra.warnings.join(' '), /Claude/);
  const b = fakes({ localFails: true });
  const rb = await bs.generate(Q, b.deps);
  assert.equal(rb.cards.length, 8); assert.ok(rb.cards.every(c => c.source === 'claude'));
  assert.match(rb.warnings.join(' '), /local/i);
  const c = fakes(); const rc = await bs.generate(Q, { ...c.deps, claude: null });   // the author chose Ollama only
  assert.equal(rc.cards.length, 8); assert.equal(rc.warnings.length, 0);
});

test('near-duplicate cards are dropped before they are shown', () => {
  const cards = [
    { id: 'a', title: 'The tide takes a memory', pitch: 'Every spell costs the caster one memory, taken by the tide.' },
    { id: 'b', title: 'Tide takes memories', pitch: 'Every spell costs the caster one memory taken by the tide.' },
    { id: 'c', title: 'Debt to the drowned', pitch: 'Magic is borrowed from the drowned dead, who collect.' },
  ];
  assert.deepEqual(bs.dedupe(cards).map(c => c.id), ['a', 'c']);
});

test('a card that breaks canon is shown with a "breaks" badge, never filtered', async () => {
  const cards = [{ id: 'a', title: 'Free magic', pitch: 'Anyone can cast.' }, { id: 'b', title: 'Rare gift', pitch: 'Only one in a thousand.' }];
  const labelled = await bs.label(cards, 'Rule: magic is rare', async o => { assert.match(o.prompt, /magic is rare/); return { labels: [{ id: 'a', breaks: ['magic is rare'] }] }; });
  assert.equal(labelled.length, 2);
  assert.deepEqual(labelled[0].breaks, ['magic is rare']);
  assert.deepEqual(labelled[1].breaks, []);
  const failed = await bs.label(cards, 'x', async () => { throw new Error('down'); });
  assert.equal(failed.length, 2);   // no badges, but nothing hidden
});

// ---------- merging ----------
const picked = [
  { id: 'c1', source: 'claude', title: 'The Tidewarden’s ledger', pitch: 'Every spell is written in the Tidewarden’s ledger at Saltmere; at forty entries the sea takes you.', implications: '', risks: '' },
  { id: 'l2', source: 'local', title: 'Memory for light', pitch: 'Wren pays for each lamp with one memory of Tamsin.', implications: '', risks: '' },
];

test('merge keeps every proper noun of the picked cards and lists dropped details (scenario 9)', async () => {
  const reply = { field: 'magicCost', value: 'Every spell is written in the Tidewarden’s ledger at Saltmere and paid with one memory; at forty entries the sea takes the caster.', rationale: 'Combines both.', keptFrom: { 1: ['c1', 'l2'] }, droppedDetails: ['Wren pays with memories of Tamsin specifically'], contradictions: [] };
  const m = await bs.merge({ question: Q.question, fields: [{ key: 'magicCost', label: 'Cost of magic' }], cards: picked, comment: 'combine, darker' }, async o => { assert.match(o.prompt, /combine, darker/); return reply; });
  assert.equal(m.field, 'magicCost');
  const all = m.value + ' ' + m.droppedDetails.join(' ');
  for (const noun of ['Tidewarden', 'Saltmere', 'Wren', 'Tamsin']) assert.ok(all.includes(noun), noun);
  assert.deepEqual(m.keptFrom, { 1: ['c1', 'l2'] });
});

test('merge asks again once when a proper noun went missing, then lists it as dropped rather than lose it', async () => {
  let calls = 0;
  const m = await bs.merge({ question: Q.question, fields: [], cards: picked, comment: '' }, async o => {
    calls++;
    if (calls === 2) assert.match(o.prompt, /Tamsin/);
    return { field: '', value: 'Spells are written in the Tidewarden’s ledger at Saltmere; Wren pays in memories.', rationale: '', keptFrom: { 1: ['c1', 'zz'] }, droppedDetails: [], contradictions: [] };
  });
  assert.equal(calls, 2);
  assert.ok(m.droppedDetails.some(d => d.includes('Tamsin')));
  assert.deepEqual(m.keptFrom, { 1: ['c1'] });                 // unknown card ids are removed
  assert.equal(m.field, '');                                   // a field that is not offered is not used
});

test('merge prompt: keep the edge, list contradictions, do not resolve them', async () => {
  await bs.merge({ question: Q.question, fields: [], cards: picked, comment: '' }, async o => {
    assert.match(o.system, /do not soften/i);
    assert.match(o.system, /list(?:s)? contradictions/i);
    return { field: '', value: 'Tidewarden Saltmere Wren Tamsin', rationale: '', keptFrom: {}, droppedDetails: [], contradictions: [] };
  });
});

test('proper nouns: names in the middle of sentences, not ordinary sentence starts', () => {
  assert.deepEqual(bs.properNouns('The sea rises. Wren meets Tamsin at Saltmere harbour. Every lamp burns.').sort(), ['Saltmere', 'Tamsin', 'Wren']);
});

// ---------- decision history ----------
test('the decision file keeps all 8 cards, the selection, the comment and the merge; "8 more" remembers the rejected ones', async () => {
  const novel = fresh();
  const f = fakes();
  const r = await bs.generate(Q, f.deps);
  let d = bs.start(novel, { ...Q, cards: r.cards });
  d = bs.update(novel, Q.topic, d.id, { picked: [r.cards[0].id, r.cards[5].id], comment: 'darker' });
  const more = bs.rejectedMemory(d);
  assert.equal(more.length, 6);
  const file = JSON.parse(fs.readFileSync(path.join(novel.dir, 'inkwright', 'brainstorm', 'magic.json'), 'utf8'));
  const saved = file.decisions.find(x => x.id === d.id);
  assert.equal(saved.cards.length, 8);
  assert.deepEqual(saved.picked, [r.cards[0].id, r.cards[5].id]);
  assert.equal(saved.comment, 'darker');
  d = bs.addRound(novel, Q.topic, d.id, r.cards.map(c => ({ ...c, id: c.id + 'x' })));
  assert.equal(d.cards.length, 16);
  assert.equal(d.round, 2);
  assert.deepEqual(d.rejectedMemory.length, 6);
  d = bs.update(novel, Q.topic, d.id, { merged: { field: 'magicCost', value: 'v', keptFrom: {}, droppedDetails: [], contradictions: [] } });
  assert.equal(bs.list(novel, 'magic')[0].merged.value, 'v');
});

test('blind mode stats: which source the author actually picks', () => {
  const novel = fresh();
  const cards = [{ id: 'a', source: 'claude' }, { id: 'b', source: 'local' }, { id: 'c', source: 'local' }];
  const d = bs.start(novel, { ...Q, cards, blind: true });
  bs.update(novel, Q.topic, d.id, { picked: ['b', 'c'] });
  const d2 = bs.start(novel, { ...Q, topic: 'world', cards });
  bs.update(novel, 'world', d2.id, { picked: ['a'] });
  assert.deepEqual(bs.stats(novel), { claude: { shown: 2, picked: 1 }, local: { shown: 4, picked: 2 }, blind: { claude: 0, local: 2 } });
});

test('topic names become safe file names', () => {
  const novel = fresh();
  bs.start(novel, { ...Q, topic: '../Evil Topic!', cards: [] });
  assert.ok(fs.existsSync(path.join(novel.dir, 'inkwright', 'brainstorm', 'evil-topic.json')));
});

// ---------- "You decide" ----------
test('"You decide": Claude picks cards by id with a reason; unknown ids are dropped', async () => {
  const cards = [{ id: 'a', title: 'A', pitch: 'a' }, { id: 'b', title: 'B', pitch: 'b' }];
  const r = await bs.decide({ question: 'q', cards }, async () => ({ picked: ['b', 'nope'], reason: 'B is bolder.' }));
  assert.deepEqual(r, { picked: ['b'], reason: 'B is bolder.' });
});

// ---------- the real deps (which models get asked) ----------
const settings = require('../electron/core/settings.cjs');
const replay = require('../electron/ai/providers/replay.cjs');
const { deps } = require('../electron/ai/brainstormDeps.cjs');

test('deps: Claude + the helper model by default; Ollama-only means no Claude; the tour never calls a local model', async () => {
  settings.init(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-bsd-')));
  settings.set({ backend: 'claude', ollamaModel: 'nemo:12b', helperModel: 'qwen3:8b' });
  const seen = [];
  const chat = async (host, o) => { seen.push(o); return '{"title":"t","pitch":"p","implications":"i","risks":"r"}'; };
  const ensure = async () => {};
  const d = deps({ chat, ensure, complete: async () => ({ value: { ok: 1 } }) });
  assert.ok(d.claude && d.local);
  assert.equal(d.localModel, 'qwen3:8b');
  await d.local({ purpose: 'brainstorm.card', system: 's', prompt: 'p', schema: {}, temperature: 1.15, minP: 0.08 });
  assert.equal(seen[0].model, 'qwen3:8b');
  assert.equal(seen[0].options.temperature, 1.15);
  assert.equal(seen[0].options.min_p, 0.08);
  assert.equal(d.merger, d.claude);

  settings.set({ backend: 'ollama' });
  const o = deps({ chat, ensure });
  assert.equal(o.claude, null); assert.ok(o.local); assert.equal(o.merger, o.local);

  replay.use(path.resolve('resources/sample-novel/recorded.json'));
  try { assert.equal(deps({ chat, ensure }).local, null); } finally { replay.use(null); }
});

test('"You decide" also accepts card numbers as shown', async () => {
  const cards = [{ id: 'a', title: 'A', pitch: 'a' }, { id: 'b', title: 'B', pitch: 'b' }];
  const r = await bs.decide({ question: 'q', cards }, async o => { assert.match(o.prompt, /^2\. \[b\]/m); return { picked: ['2', 'b', '9'], reason: 'r' }; });
  assert.deepEqual(r.picked, ['b']);
});

test('names are taken from the pitches, not from Title Case titles; plural sentence starts are ordinary words', () => {
  assert.deepEqual(bs.properNouns('Memories fade. The lighter loses memory after memory.'), []);
  const nouns = [];
  return bs.merge({ question: 'q', fields: [], cards: [{ id: 'a', title: 'The Ledger Of Forty Lines', pitch: 'The Tidewarden keeps a ledger.' }] }, async o => {
    nouns.push(o.prompt);
    return { field: '', value: 'The Tidewarden keeps a ledger.', rationale: '', keptFrom: {}, droppedDetails: [], contradictions: [] };
  }).then(m => { assert.deepEqual(m.droppedDetails, []); assert.equal(nouns.length, 1); });
});

test('"8 more in this direction": both models get the author\'s direction, and the round remembers it', async () => {
  const f = fakes();
  await bs.generate({ ...Q, direction: 'more political, court intrigue, less magic' }, f.deps);
  for (const c of [...f.calls.claude.filter(x => x.purpose === 'brainstorm.cards'), ...f.calls.local]) assert.match(c.prompt, /DIRECTION[\s\S]*court intrigue/);
  const novel = fresh();
  const r = await bs.generate(Q, f.deps);
  let d = bs.start(novel, { ...Q, cards: r.cards });
  d = bs.addRound(novel, Q.topic, d.id, r.cards.map(c => ({ ...c, id: c.id + 'y' })), 'darker, more political');
  assert.equal(d.round, 2);
  assert.equal(d.directions['2'], 'darker, more political');
  assert.ok(d.cards.filter(c => c.round === 2).every(c => c.direction === 'darker, more political'));
});

test('the merge may not add facts: it is asked again, and what is still not in the cards is shown (ADR 128)', async () => {
  const cards = [{ id: 'a', title: 'A debt to the Tidewarden', pitch: 'Every lighting adds a line to the Tidewarden’s ledger under the sea.' }];
  const invented = 'He murdered her mother.';
  const asked = [];
  const r = await bs.merge({ question: 'What does the lamp cost?', fields: [], cards, comment: '', bible: 'Wren lights the lamps.' }, async o => { asked.push(o.prompt); return { field: '', value: `Every lighting of the lamp adds a line to the Tidewarden’s ledger under the sea. ${invented}`, rationale: '', keptFrom: {}, droppedDetails: [], contradictions: [] }; });
  assert.equal(asked.length, 2);
  assert.ok(asked[1].includes(invented) && asked[1].includes('leave them out'));
  assert.deepEqual(r.added, [invented]);
});
