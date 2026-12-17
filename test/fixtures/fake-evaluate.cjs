// A stand-in for tools/voice-train/evaluate.py (Voice Lab C6 tests). With --adapter it "writes like the book"
// (it returns the book's sentence pattern); without, it writes in another style. FAKE_EVAL=fail makes it crash.
const fs = require('fs');
const path = require('path');
const arg = (/** @type {string} */ k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; };
const rows = fs.readFileSync(path.join(arg('--dataset'), 'eval.jsonl'), 'utf8').split('\n').filter(Boolean);
const voice = process.argv.includes('--adapter');
const emit = (/** @type {any} */ o) => process.stdout.write(`${JSON.stringify(o)}\n`);
process.stdout.write('loading the model…\n');
emit({ event: 'start', total: rows.length });
if (process.env.FAKE_EVAL === 'fail') { emit({ event: 'error', code: 'FAILED', message: 'no such file: adapter_config.json' }); process.exit(2); }
rows.forEach((_, i) => emit({ event: 'sample', index: i, ppl: voice ? 6.5 : 9.1, tokens: 100, text: voice
  ? Array.from({ length: 30 }, (_, k) => `The guard turned to the far wall ${k}. "Wait, ${k}," she said. It was late again.`).join(' ')
  : Array.from({ length: 12 }, () => 'I am slowly and endlessly wandering through the luminous corridors of my unbearably ancient and terribly beautiful memory, which is obviously why I keep returning.').join(' ') }));
emit({ event: 'done' });
