// A stand-in for tools/voice-train/train.py with the same arguments and JSON-line events (Voice Lab C5 tests).
// FAKE_TRAIN: done | pause | oom | crash | slow
const fs = require('fs');
const path = require('path');
const arg = (/** @type {string} */ k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; };
const out = arg('--out');
const seq = Number(arg('--seq-len'));
const resume = process.argv.includes('--resume');
const mode = process.env.FAKE_TRAIN || 'done';
const emit = (/** @type {any} */ o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const sleep = (/** @type {number} */ ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  process.stdout.write('Unsloth: some banner text\n');
  process.stderr.write('a warning on stderr\n');
  const total = 6;
  let step = resume ? Number(fs.readFileSync(path.join(out, 'checkpoints', 'last'), 'utf8')) : 0;
  emit({ event: 'start', total, resumed: resume });
  if (mode === 'crash') process.exit(3);
  if (mode === 'oom' && seq >= 4096) { emit({ event: 'error', code: 'OOM', message: 'CUDA out of memory' }); process.exit(2); }
  while (step < total) {
    step++;
    emit({ event: 'progress', step, total, epoch: step / 3, loss: 2 - step / 10 });
    fs.mkdirSync(path.join(out, 'checkpoints'), { recursive: true });
    fs.writeFileSync(path.join(out, 'checkpoints', 'last'), String(step));
    if (step % 2 === 0) emit({ event: 'checkpoint', step });
    if (step === 3) emit({ event: 'eval', step, loss: 1.9 });
    if (mode === 'pause' || mode === 'slow') await sleep(150);
    if (fs.existsSync(path.join(out, 'PAUSE'))) { emit({ event: 'paused', step }); return; }
  }
  fs.mkdirSync(path.join(out, 'adapter'), { recursive: true });
  emit({ event: 'done', adapter: path.join(out, 'adapter'), step, seq });
})();
