// Prose-eval harness (HANDOFF Part 4 P2 #11; ADR 012). Two modes:
// - gate (CI, no model): every golden card builds a prompt in both chat templates within the context budget, with
//   the scene card kept, and the fixed instruction text has no slop in it (so a prompt-template change can't teach
//   the model a cliché); the recorded samples in samples/ must pass the metric gate.
// - live (on the author's PC): each golden card is written by a local model with its fixed seed, scored, and saved
//   to results/ (git-ignored). Nothing leaves the PC.
const fs = require('fs');
const path = require('path');
const pe = require('../../electron/core/proseEval.cjs');

const DIR = __dirname;
const NUM_CTX = pe.NUM_CTX;

function golden() { return JSON.parse(fs.readFileSync(path.join(DIR, '..', '..', 'resources', 'golden-cards.json'), 'utf8')); }

const promptFor = pe.promptFor;

/** @param {{ build?: typeof import('../../electron/ai/promptBuilder.cjs').build, samplesDir?: string }} [o] */
function gate({ build = require('../../electron/ai/promptBuilder.cjs').build, samplesDir = path.join(DIR, 'samples') } = {}) {
  const g = golden();
  const problems = [];
  for (const c of g.cards) for (const t of ['mistral', 'chatml']) {
    const p = promptFor(g, c, t, build);
    if (p.tokens + p.generate > NUM_CTX) problems.push(`${c.id} (${t}): the prompt and the answer don't fit in ${NUM_CTX} tokens`);
    if (p.dropped.includes('card') || !p.prompt.includes(c.card)) problems.push(`${c.id} (${t}): the scene card was dropped`);
    // the fixed text = the prompt without the author's material
    let fixed = p.prompt;
    for (const s of [g.rules, c.card, c.next, c.recent, ...g.codex.map((/** @type {any} */ x) => x.text)]) fixed = fixed.split(s).join('');
    const m = pe.metrics(fixed);
    if (m.slopPhrases.length || m.slopWords.length || m.notXbutY) problems.push(`${c.id} (${t}): the prompt's own text has slop: ${[...m.slopPhrases.map(h => h.phrase), ...m.slopWords.map(w => w.word)].join(', ') || '"not X but Y"'}`);
  }
  const samples = fs.existsSync(samplesDir) ? fs.readdirSync(samplesDir).filter(f => f.endsWith('.txt')) : [];
  const scored = samples.map(f => {
    const c = g.cards.find((/** @type {any} */ x) => f.startsWith(`${x.id}.`));
    return { file: f, ...pe.metrics(fs.readFileSync(path.join(samplesDir, f), 'utf8'), { targetWords: c?.words, codex: g.codex }) };
  });
  const summary = pe.summarize(scored);
  const verdict = pe.gate(summary);
  return { ok: problems.length === 0 && verdict.ok, problems: [...problems, ...verdict.reasons], summary, scored, cards: g.cards.length };
}

/**
 * Writes every golden card with a local model and scores it.
 * @param {{ generate: (o: { prompt: string, options: any }) => Promise<string>, template: string, model: string, onCard?: (id: string) => void }} o
 */
async function live({ generate, template, model, onCard }) {
  const g = golden();
  const rows = [];
  for (const c of g.cards) {
    onCard?.(c.id);
    const p = promptFor(g, c, template);
    const text = p.prefill + await generate({ prompt: p.prompt, options: pe.optionsFor(p.generate, c.seed) });
    rows.push({ id: c.id, text, ...pe.metrics(text, { targetWords: c.words, codex: g.codex }) });
  }
  return { model, template, date: new Date().toISOString(), summary: pe.summarize(rows), rows };
}

module.exports = { golden, promptFor, gate, live, DIR };
