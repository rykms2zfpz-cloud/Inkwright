// Local prose-quality harness (HANDOFF Part 4 P2 #11, ADR 012). Pure text metrics, no model and no telemetry:
// - slop score: 60% slop words, 25% "not X but Y" patterns, 15% slop phrases, per 1,000 words (EQ-Bench-style
//   weighting; the lists are Inkwright's own);
// - repeated-4-gram ratio (flagged above 0.08), length ratio against the target, codex violations (a known wrong
//   spelling of a name) and the author's banned phrases.
// Used by tools/prose-eval (the CI gate on prompt-template changes), the bake-off and the chapter "Prose check".
const slop = require('../ai/slop.cjs');

const WEIGHTS = Object.freeze({ words: 0.6, notXbutY: 0.25, phrases: 0.15 });
const REP4_LIMIT = 0.08;
const NUM_CTX = 16384;
const GATE = { slopScore: 8, rep4: REP4_LIMIT };

const SLOP_WORDS = ['tapestry', 'testament', 'delve', 'delved', 'palpable', 'unwavering', 'orbs', 'ministrations', 'glint',
  'smirk', 'smirked', 'shiver', 'shivers', 'symphony', 'kaleidoscope', 'intricate', 'intertwined',
  'newfound', 'ethereal', 'enigmatic', 'beacon', 'labyrinth', 'visceral', 'indomitable', 'cacophony', 'juxtaposition'];
const WORD_RX = SLOP_WORDS.map(w => ({ word: w, rx: new RegExp(`\\b${w}\\b`, 'gi') }));
// "It was not fear, but …", "not just X, but Y", "It wasn't X. It was Y."
const NOT_BUT = [/\bnot (?:just |only |merely |simply )?[^.,;!?]{1,40}, but\b/gi, /\b(?:it|this|that) (?:wasn['’]t|isn['’]t) [^.!?]{1,40}[.!?] (?:it|this|that) (?:was|is)\b/gi];

const wordsOf = (/** @type {string} */ t) => String(t).toLowerCase().match(/[\p{L}\p{N}'’]+/gu) || [];
const esc = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * @param {string} text
 * @param {{ targetWords?: number, codex?: { name: string, wrong?: string[] }[], banned?: string[] }} [o]
 */
function metrics(text, { targetWords, codex = [], banned = [] } = {}) {
  const t = String(text || '');
  const ws = wordsOf(t);
  const words = ws.length;
  const slopWords = WORD_RX.map(({ word, rx }) => ({ word, count: (t.match(rx) || []).length })).filter(x => x.count);
  const notXbutY = NOT_BUT.reduce((n, rx) => n + (t.match(rx) || []).length, 0);
  const slopPhrases = slop.find(t);
  const per1k = words ? 1000 / words : 0;
  const count = (/** @type {{ count: number }[]} */ a) => a.reduce((n, x) => n + x.count, 0);
  const slopScore = Math.round((WEIGHTS.words * count(slopWords) + WEIGHTS.notXbutY * notXbutY + WEIGHTS.phrases * count(slopPhrases)) * per1k * 10) / 10;
  const grams = new Map();
  for (let i = 0; i + 4 <= ws.length; i++) { const g = ws.slice(i, i + 4).join(' '); grams.set(g, (grams.get(g) || 0) + 1); }
  const total = Math.max(0, ws.length - 3);
  let repeated = 0;
  for (const n of grams.values()) if (n > 1) repeated += n - 1;
  const rep4 = total ? Math.round((repeated / total) * 1000) / 1000 : 0;
  const lengthRatio = targetWords ? words / targetWords : null;
  const codexViolations = [];
  for (const c of codex) for (const w of c.wrong || []) if (new RegExp(`\\b${esc(w)}\\b`, 'i').test(t)) codexViolations.push({ name: c.name, found: w });
  const bannedHits = banned.filter(b => b && new RegExp(`\\b${esc(b)}\\b`, 'i').test(t));
  const flags = [];
  if (slopScore > GATE.slopScore) flags.push('slop');
  if (rep4 > REP4_LIMIT) flags.push('repetition');
  if (lengthRatio != null && lengthRatio < 0.6) flags.push('too short');
  if (lengthRatio != null && lengthRatio > 1.6) flags.push('too long');
  if (codexViolations.length) flags.push('codex');
  if (bannedHits.length) flags.push('banned');
  return { words, slopScore, slopWords, notXbutY, slopPhrases, rep4, lengthRatio, codexViolations, bannedHits, flags };
}

/** Averages over samples (for a model in the bake-off, or the golden set in CI). @param {ReturnType<typeof metrics>[]} ms */
function summarize(ms) {
  const avg = (/** @type {(m: any) => number} */ f) => ms.length ? Math.round((ms.reduce((n, m) => n + (f(m) || 0), 0) / ms.length) * 1000) / 1000 : 0;
  return { samples: ms.length, slopScore: avg(m => m.slopScore), rep4: avg(m => m.rep4), lengthRatio: avg(m => m.lengthRatio ?? 1),
    codexViolations: ms.reduce((n, m) => n + m.codexViolations.length, 0), bannedHits: ms.reduce((n, m) => n + m.bannedHits.length, 0), words: avg(m => m.words) };
}

/** The CI gate. @param {ReturnType<typeof summarize>} s @param {Partial<typeof GATE>} [limits] */
function gate(s, limits = {}) {
  const L = { ...GATE, ...limits };
  const reasons = [];
  if (s.slopScore > L.slopScore) reasons.push(`slop score ${s.slopScore} is over ${L.slopScore}`);
  if (s.rep4 > L.rep4) reasons.push(`repeated 4-grams ${s.rep4} are over ${L.rep4}`);
  if (s.codexViolations) reasons.push(`${s.codexViolations} codex violation(s)`);
  if (s.bannedHits) reasons.push(`${s.bannedHits} banned phrase(s)`);
  return { ok: reasons.length === 0, reasons };
}

/**
 * The beat prompt for a golden (or custom) scene card: the same builder and budget the director uses.
 * @param {{ rules: string, codex: { name: string, text: string }[] }} g @param {{ card: string, words: number, next?: string, recent?: string }} c @param {string} template
 */
function promptFor(g, c, template, build = require('../ai/promptBuilder.cjs').build) {
  const generate = Math.max(1500, Math.min(2500, Math.ceil(c.words * 2.5)));
  return { generate, ...build({ rules: g.rules, card: `${c.card} About ${c.words} words.`, nextBeat: c.next, codex: g.codex.map(x => ({ name: x.name, text: x.text })), recent: c.recent, template, numCtx: NUM_CTX, generate }) };
}

/** Sampler options for a golden-card sample: fixed seed, the default prose preset. @param {number} generate @param {number} seed */
function optionsFor(generate, seed) {
  return { num_ctx: NUM_CTX, num_predict: generate, seed, temperature: 0.9, min_p: 0.05, top_p: 1, top_k: 0, repeat_penalty: 1.03, stop: ['[INST]', '</s>', '<|im_end|>', '<|im_start|>'] };
}

module.exports = { promptFor, optionsFor, NUM_CTX, metrics, summarize, gate, WEIGHTS, GATE, SLOP_WORDS, REP4_LIMIT };
