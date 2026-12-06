// M7: codex with aliases, activation, priority, token budget and progressions (HANDOFF Part 4 P2 #10).
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');

const cx = require('../electron/core/codex.cjs');

const entries = [
  { id: 'marrow', name: 'Marrow', kind: 'character', aliases: ['the keeper', 'Uncle M'], activation: 'mention', priority: 5, tokenBudget: 200, text: 'Lamp-keeper, fifties, stubborn.', progressions: [{ fromChapter: 6, text: 'His right hand is burned and bandaged.' }, { fromChapter: 9, text: 'He has lost the hand.' }] },
  { id: 'world', name: 'The Drowned City', kind: 'lore', aliases: [], activation: 'always', priority: 9, tokenBudget: 300, text: 'A city sinking a hand-span each year.' },
  { id: 'ilse', name: 'Ilse', kind: 'character', aliases: [], activation: 'mention', priority: 3, tokenBudget: 150, text: 'Marrow\'s niece, courier.' },
  { id: 'secret', name: 'The Ledger Secret', kind: 'lore', aliases: ['ledger'], activation: 'manual', priority: 8, tokenBudget: 200, text: 'The ledger writes itself.' },
  { id: 'lamp', name: 'Green Lamp', kind: 'item', aliases: ['lamp'], activation: 'mention', priority: 1, tokenBudget: 100, text: 'Burns memories as fuel.' },
];

test('Aho–Corasick scan: whole words only, case-insensitive, every alias counted, overlapping names found', () => {
  const ac = cx.automaton([['Marrow', 'marrow'], ['the keeper', 'marrow'], ['Ilse', 'ilse'], ['lamp', 'lamp'], ['Green Lamp', 'lamp']]);
  const hits = cx.scan(ac, 'The keeper lit the Green Lamp. Marrowbone soup for Ilse; Marrow ate none. LAMP!');
  assert.equal(hits.get('marrow').count, 2);                                   // "The keeper" + "Marrow", not "Marrowbone"
  assert.deepEqual([...hits.get('marrow').terms].sort(), ['Marrow', 'the keeper']);
  assert.equal(hits.get('ilse').count, 1);
  assert.equal(hits.get('lamp').count, 3);                                     // "Green Lamp", the "Lamp" inside it, and "LAMP"
});

test('selection: always-on first, then mentioned by priority, manual only when picked; each with its reason and tokens', () => {
  const r = cx.select(entries, { text: 'The keeper climbs. Ilse waits by the lamp. The ledger is open.', chapter: 3, budget: 1500 });
  const inc = r.filter(x => x.included);
  assert.deepEqual(inc.map(x => x.id), ['world', 'marrow', 'ilse', 'lamp']);
  assert.match(inc[0].reason, /always/i);
  assert.match(inc[1].reason, /mentioned.*the keeper/i);
  assert.ok(inc.every(x => x.tokens > 0));
  const secret = r.find(x => x.id === 'secret');
  assert.equal(secret.included, false);
  assert.match(secret.reason, /manual/i);
  const picked = cx.select(entries, { text: '', chapter: 3, budget: 1500, manual: ['secret'] });
  assert.match(picked.find(x => x.id === 'secret').reason, /picked by you/i);
  assert.equal(picked.find(x => x.id === 'secret').included, true);
});

test('progressions: the entry text changes from the chapter they start at', () => {
  assert.doesNotMatch(cx.textFor(entries[0], 5), /burned/);
  assert.match(cx.textFor(entries[0], 6), /burned/);
  assert.match(cx.textFor(entries[0], 12), /lost the hand/);
  assert.doesNotMatch(cx.textFor(entries[0], 12), /burned/);
});

test('budgets: each entry is cut to its own token budget; entries past the total budget are left out with the reason', () => {
  const long = [{ ...entries[1], text: 'word '.repeat(2000), tokenBudget: 100 }, { ...entries[2], text: 'word '.repeat(200), tokenBudget: 150 }];
  const r = cx.select(long, { text: 'Ilse', chapter: 1, budget: 120 });
  assert.ok(r[0].tokens <= 100);
  assert.equal(r[0].included, true);
  assert.equal(r[1].included, false);
  assert.match(r[1].reason, /budget/i);
});

test('the codex store: seeded from the roadmap and the plan, then edited by the author; validation', () => {
  const seeded = cx.seed([{ name: 'Marrow', aliases: ['the keeper'], text: 'Keeper.' }, { name: 'Ilse', aliases: [], text: 'Niece.' }]);
  assert.equal(seeded.length, 2);
  assert.equal(seeded[0].activation, 'mention');
  const merged = cx.merge([{ ...seeded[0], text: 'Edited by the author.', activation: 'always' }], seeded);
  assert.equal(merged.find(e => e.name === 'Marrow').text, 'Edited by the author.');   // the author's edit wins
  assert.ok(merged.some(e => e.name === 'Ilse'));                                         // new names still come in
  assert.throws(() => cx.validate({ ...seeded[0], activation: 'sometimes' }), /activation/);
  assert.throws(() => cx.validate({ ...seeded[0], progressions: [{ fromChapter: 'x', text: 'y' }] }), /chapter/);
});
