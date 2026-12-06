#!/usr/bin/env node
// npm run prose-eval                         CI gate: prompts + recorded samples (no model needed)
// npm run prose-eval -- --ollama <model>     write the golden cards with a local Ollama model and score them
// npm run prose-eval -- --kobold [host]      the same with KoboldCpp (default http://127.0.0.1:5001)
// Options: --host <ollama host>, --template mistral|chatml, --save (also keep the texts in samples/).
const fs = require('fs');
const path = require('path');
const h = require('./harness.cjs');

const args = process.argv.slice(2);
const opt = (/** @type {string} */ k) => { const i = args.indexOf(k); return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true) : null; };
const pad = (/** @type {any} */ s, n = 16) => String(s).padEnd(n);

async function main() {
  const ollamaModel = opt('--ollama');
  const kobold = opt('--kobold');
  if (!ollamaModel && !kobold) {
    const r = h.gate();
    console.log(`prose-eval gate: ${r.cards} golden cards × 2 templates, ${r.scored.length} recorded sample(s)`);
    for (const s of r.scored) console.log(`  ${pad(s.file, 34)} slop ${pad(s.slopScore, 6)} rep4 ${pad(s.rep4, 6)} words ${s.words}${s.flags.length ? `  [${s.flags.join(', ')}]` : ''}`);
    if (!r.ok) { console.error(`FAILED:\n- ${r.problems.join('\n- ')}`); process.exit(1); }
    console.log('OK');
    return;
  }
  const pb = require('../../electron/ai/promptBuilder.cjs');
  let generate, model, template;
  if (ollamaModel) {
    const ollama = require('../../electron/ai/providers/ollama.cjs');
    const host = String(opt('--host') || 'http://127.0.0.1:11434');
    model = String(ollamaModel);
    template = String(opt('--template') || pb.templateFor(model));
    generate = async (/** @type {any} */ o) => (await ollama.generate(host, { model, prompt: o.prompt, options: o.options })).text;
  } else {
    const k = require('../../electron/ai/providers/koboldcpp.cjs');
    const host = kobold === true ? 'http://127.0.0.1:5001' : String(kobold);
    model = `KoboldCpp ${await k.model(host) || ''}`.trim();
    template = String(opt('--template') || 'mistral');
    generate = async (/** @type {any} */ o) => (await k.generate(host, { prompt: o.prompt, options: o.options })).text;
  }
  const r = await h.live({ generate, template, model, onCard: id => process.stdout.write(`writing ${id}…\n`) });
  for (const row of r.rows) console.log(`  ${pad(row.id)} slop ${pad(row.slopScore, 6)} rep4 ${pad(row.rep4, 6)} length ${pad((row.lengthRatio || 0).toFixed(2), 6)}${row.flags.length ? `[${row.flags.join(', ')}]` : ''}`);
  console.log(`average: slop ${r.summary.slopScore}, rep4 ${r.summary.rep4}, length ${r.summary.lengthRatio}`);
  const out = path.join(h.DIR, 'results');
  fs.mkdirSync(out, { recursive: true });
  const file = path.join(out, `${r.date.slice(0, 10)}-${model.replace(/[^\w.-]+/g, '_')}.json`);
  fs.writeFileSync(file, JSON.stringify(r, null, 2));
  if (opt('--save')) for (const row of r.rows) fs.writeFileSync(path.join(h.DIR, 'samples', `${row.id}.${model.replace(/[^\w.-]+/g, '_')}.txt`), row.text);
  console.log(`saved ${file}`);
}

main().catch(e => { console.error(e.message); process.exit(1); });
