// "Your PC" step of the first-run wizard (HANDOFF 16.1): read-only hardware check and simple model advice.
// The full recommender with the bake-off is M6 (Part 2.2b); this only picks a sensible first writer model.
const os = require('os');
const { execFile } = require('child_process');

/** @typedef {{ name: string, vramMB: number, usedMB: number }} Gpu */

/** @param {string} out `nvidia-smi --query-gpu=name,memory.total,memory.used --format=csv,noheader,nounits` @returns {Gpu[]} */
function parseNvidiaSmi(out) {
  const gpus = [];
  for (const line of String(out || '').split(/\r?\n/)) {
    const m = /^(.+?),\s*(\d+)\s*,\s*(\d+)\s*$/.exec(line.trim());
    if (m) gpus.push({ name: String(m[1]).trim(), vramMB: Number(m[2]), usedMB: Number(m[3]) });
  }
  return gpus;
}

/** No NVIDIA card (or no driver) is a normal answer, never an error. @returns {Promise<Gpu[]>} */
function nvidiaGpus() {
  return new Promise(resolve => {
    try {
      execFile('nvidia-smi', ['--query-gpu=name,memory.total,memory.used', '--format=csv,noheader,nounits'], { timeout: 5000, windowsHide: true },
        (err, stdout) => resolve(err ? [] : parseNvidiaSmi(stdout)));
    } catch { resolve([]); }   // nvidia-smi missing: no NVIDIA GPU to report
  });
}

async function detect() {
  return { gpus: await nvidiaGpus(), ramGB: Math.round(os.totalmem() / 2 ** 30), cpu: os.cpus()[0]?.model?.trim() || '', cores: os.cpus().length };
}

// Tags checked on ollama.com/library (December 2026).
const WRITER_Q5 = { model: 'mistral-nemo:12b-instruct-2407-q5_K_M', quant: 'Q5_K_M', size: '8.7 GB', label: 'Mistral Nemo 12B' };
const WRITER_Q4 = { model: 'mistral-nemo:12b-instruct-2407-q4_K_M', quant: 'Q4_K_M', size: '7.5 GB', label: 'Mistral Nemo 12B' };
const SMALL = { model: 'llama3.1:8b-instruct-q4_K_M', quant: 'Q4_K_M', size: '4.9 GB', label: 'Llama 3.1 8B' };

/** @param {{ gpus: Gpu[], ramGB: number }} hw */
function adviceFor(hw) {
  const vram = Math.max(0, ...(hw.gpus || []).map(g => g.vramMB));
  const gb = Math.round(vram / 1024);
  if (vram >= 11500) return { tier: '12gb', writer: WRITER_Q5, note: `Your ${gb} GB graphics card runs a 12B writer at good quality (Q5_K_M), fully on the card.` };
  if (vram >= 7800) return { tier: '8gb', writer: WRITER_Q4, note: `Your ${gb} GB graphics card runs a 12B writer at Q4_K_M (a bit smaller, nearly as good).` };
  if (vram > 0) return { tier: 'small', writer: SMALL, note: `Your ${gb} GB graphics card fits a small 8B model. Its prose is weaker; Claude alone is a good choice too.` };
  return { tier: 'none', writer: SMALL, note: 'No NVIDIA graphics card found. A small 8B model runs on the processor, but slowly; Claude alone is the easier choice.' };
}

/** The hottest NVIDIA card's temperature from `nvidia-smi --query-gpu=temperature.gpu`, or null. @param {string} out */
function parseTemperature(out) {
  const t = String(out || '').split(/\r?\n/).map(l => Number.parseFloat(l.trim())).filter(Number.isFinite);
  return t.length ? Math.max(...t) : null;
}

/** The GPU temperature now (°C), or null without an NVIDIA card. @returns {Promise<number | null>} */
function gpuTemperature() {
  return new Promise(resolve => {
    try {
      execFile('nvidia-smi', ['--query-gpu=temperature.gpu', '--format=csv,noheader,nounits'], { timeout: 5000, windowsHide: true },
        (err, stdout) => resolve(err ? null : parseTemperature(stdout)));
    } catch { resolve(null); }   // no nvidia-smi: no reading, the run goes on
  });
}

module.exports = { parseNvidiaSmi, detect, adviceFor, parseTemperature, gpuTemperature };
