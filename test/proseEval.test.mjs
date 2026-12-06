// M6: local prose-quality harness (HANDOFF Part 4 P2 #11).
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');

const pe = require('../electron/core/proseEval.cjs');

const clean = 'Marrow set the plate on the sill. Rain came in under the shutter and pooled around it, green where the lamp caught the water. He did not wipe it up. Down the hall the ledger clerk coughed twice and turned a page.';
const sloppy = 'Her voice was barely above a whisper, a testament to the tapestry of her grief. It was not fear, but something deeper. The air was thick with palpable tension. Her eyes, orbs of emerald, held a mischievous glint. It was not anger, but resolve.';

test('slop score: weighted 60% slop words, 25% "not X but Y", 15% slop phrases; clean prose scores near zero', () => {
  const a = pe.metrics(clean);
  const b = pe.metrics(sloppy);
  assert.equal(a.slopScore, 0);
  assert.ok(b.slopScore > 10);
  assert.ok(b.slopWords.length >= 3);
  assert.equal(b.notXbutY, 2);
  assert.ok(b.slopPhrases.some(h => h.phrase === 'barely above a whisper'));
  const w = pe.WEIGHTS;
  assert.equal(w.words + w.notXbutY + w.phrases, 1);
  assert.deepEqual([w.words, w.notXbutY, w.phrases], [0.6, 0.25, 0.15]);
});

test('repeated 4-grams: above 0.08 is flagged', () => {
  const loop = Array.from({ length: 12 }, () => 'he walked to the door and').join(' ');
  const m = pe.metrics(loop);
  assert.ok(m.rep4 > 0.08);
  assert.ok(m.flags.includes('repetition'));
  assert.ok(pe.metrics(clean).rep4 <= 0.08);
});

test('length ratio against the target, codex violations (a wrong spelling of a name) and banned phrases', () => {
  const m = pe.metrics(clean, { targetWords: 100, codex: [{ name: 'Marrow', wrong: ['Marow'] }], banned: ['ledger clerk'] });
  assert.ok(Math.abs(m.lengthRatio - m.words / 100) < 1e-9);
  assert.deepEqual(m.bannedHits, ['ledger clerk']);
  const v = pe.metrics('Marow looked up.', { codex: [{ name: 'Marrow', wrong: ['Marow'] }] });
  assert.deepEqual(v.codexViolations, [{ name: 'Marrow', found: 'Marow' }]);
  assert.ok(pe.metrics(clean, { targetWords: 1000 }).flags.includes('too short'));
});

test('summary over many samples, and the gate: fails when the average slop or repetition is over the limit', () => {
  const s = pe.summarize([pe.metrics(clean), pe.metrics(clean)]);
  assert.equal(s.samples, 2);
  assert.equal(pe.gate(s).ok, true);
  const bad = pe.summarize([pe.metrics(sloppy)]);
  const g = pe.gate(bad);
  assert.equal(g.ok, false);
  assert.match(g.reasons.join(' '), /slop/i);
});

test('the CI gate: the golden cards and recorded samples pass; a prompt template with slop in it fails', () => {
  const h = require('../tools/prose-eval/harness.cjs');
  const pb = require('../electron/ai/promptBuilder.cjs');
  const r = h.gate();
  assert.equal(r.ok, true, r.problems.join('; '));
  assert.ok(r.cards >= 10 && r.cards <= 15);
  const bad = h.gate({ build: o => { const p = pb.build(o); return { ...p, prompt: p.prompt.replace('Write only prose.', 'Write only prose, a testament to your craft.') }; } });
  assert.equal(bad.ok, false);
  assert.match(bad.problems.join(' '), /slop/);
  const seeds = h.golden().cards.map(c => c.seed);
  assert.equal(new Set(seeds).size, seeds.length);   // fixed, distinct seeds
});
