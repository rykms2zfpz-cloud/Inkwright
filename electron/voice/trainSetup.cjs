// Voice Lab training setup check (ADR 060, PR C4). It only looks; it never installs or downloads anything (the author
// approves every install). The tools folder (Settings `voiceLabRoot`) holds:
//   venv/                 Python with PyTorch (CUDA) and Unsloth
//   llama.cpp/            for convert_lora_to_gguf.py (C7)
//   models/<name>/        the writer's original safetensors weights (config.json + shards)
// The base weights must be the same model the writer runs (a mismatched adapter is useless), so the check compares
// the folder's name with the writer's model name and refuses an unknown pair. Shards are checked for completeness by
// their own safetensors header (a shard still downloading is shorter than its header says).
const fs = require('fs');
const path = require('path');

/** The model's family name: "hf.co/bartowski/TheDrummer_Rocinante-X-12B-v1-GGUF:Q5_K_M" and
 * "E:\\m\\Rocinante-X-12B-v1-Q5_K_M.gguf" are both "rocinante-x-12b-v1". @param {string} s */
function modelKey(s) {
  let k = String(s || '').split(/[\\/]/).pop() ?? '';
  k = k.replace(/:[^:]*$/, '').replace(/\.(gguf|safetensors|bin)$/i, '').toLowerCase();
  k = k.replace(/-gguf$/, '').replace(/[-_.](i?q\d[\w]*|f16|bf16|f32|fp16|fp8|awq|gptq|exl2[\w.-]*)$/i, '');
  return k.replace(/^[^_]+_(?=.)/, '');
}

/** True when a safetensors file is as long as its header says. @param {string} f */
function shardComplete(f) {
  try {
    const fd = fs.openSync(f, 'r');
    try {
      const size = fs.fstatSync(fd).size;
      const lenBuf = Buffer.alloc(8);
      if (fs.readSync(fd, lenBuf, 0, 8, 0) < 8) return false;
      const n = Number(lenBuf.readBigUInt64LE());
      if (!n || n > 100 * 1024 * 1024 || 8 + n > size) return false;
      const head = Buffer.alloc(n);
      fs.readSync(fd, head, 0, n, 8);
      const h = JSON.parse(head.toString('utf8'));
      let end = 0;
      for (const [k, v] of Object.entries(h)) if (k !== '__metadata__') end = Math.max(end, Number(/** @type {any} */ (v).data_offsets?.[1] || 0));
      return size === 8 + n + end;
    } finally { fs.closeSync(fd); }
  } catch { return false; }
}

/** The base-weight folders under models/, with how complete each is. @param {string} root */
function bases(root) {
  const dir = path.join(root, 'models');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => {
    const at = path.join(dir, d.name);
    /** @type {string[]} */
    let shards;
    try { shards = [...new Set(Object.values(JSON.parse(fs.readFileSync(path.join(at, 'model.safetensors.index.json'), 'utf8')).weight_map || {}))]; } catch { shards = fs.readdirSync(at).filter(f => f.endsWith('.safetensors')); }
    const done = shards.filter(s => shardComplete(path.join(at, String(s))));
    return { name: d.name, dir: at, key: modelKey(d.name), config: fs.existsSync(path.join(at, 'config.json')), shards: shards.length, complete: done.length };
  });
}

const PROBE = 'import json,sys\nr={"python":sys.version.split()[0]}\ntry:\n import torch\n r["torch"]=torch.__version__;r["cuda"]=torch.cuda.is_available()\n if r["cuda"]:\n  p=torch.cuda.get_device_properties(0);r["gpu"]=p.name;r["vramGB"]=round(p.total_memory/2**30,1)\nexcept Exception as e: r["torchError"]=str(e)[:200]\ntry:\n import importlib.metadata as m;r["unsloth"]=m.version("unsloth")\nexcept Exception: pass\nprint("INKWRIGHT_PROBE"+json.dumps(r))';

/**
 * The check. `exec` runs a program and resolves {code, stdout} (injected; fake in tests).
 * @param {{ root: string, writerModel: string, exec: (cmd: string, args: string[]) => Promise<{ code: number, stdout: string }>, platform?: string }} o
 */
async function check(o) {
  /** @type {{ id: string, label: string, ok: boolean, detail: string, fix?: string }[]} */
  const steps = [];
  const add = (/** @type {string} */ id, /** @type {string} */ label, /** @type {boolean} */ ok, /** @type {string} */ detail, /** @type {string} */ fix = '') => steps.push({ id, label, ok, detail, ...(ok || !fix ? {} : { fix }) });
  const root = String(o.root || '');
  if (!root || !fs.existsSync(root)) {
    add('folder', 'Training tools folder', false, root ? `${root} does not exist.` : 'Not chosen yet.', 'Choose the folder that holds the training tools, or ask Claude to set them up (it asks you before installing anything).');
    return { ready: false, steps, base: null, gpu: null };
  }
  add('folder', 'Training tools folder', true, root);
  const py = path.join(root, 'venv', (o.platform ?? process.platform) === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  /** @type {any} */
  let probe = null;
  if (fs.existsSync(py)) {
    const r = await o.exec(py, ['-I', '-c', PROBE]).catch(e => ({ code: -1, stdout: String(e?.message || e) }));
    const line = r.stdout.split(/\r?\n/).find(l => l.startsWith('INKWRIGHT_PROBE'));
    try { probe = line ? JSON.parse(line.slice('INKWRIGHT_PROBE'.length)) : null; } catch { probe = null; }
  }
  add('python', 'Python', !!probe, probe ? `Python ${probe.python}` : fs.existsSync(py) ? 'Python is there but did not answer.' : 'No Python environment in venv/.', 'Create venv/ with Python 3.10–3.12.');
  add('torch', 'PyTorch with CUDA', !!probe?.cuda, probe?.torch ? `PyTorch ${probe.torch}${probe.cuda ? ` on ${probe.gpu} (${probe.vramGB} GB)` : ', but it cannot see an NVIDIA GPU'}` : probe?.torchError || 'Not installed.', 'Install PyTorch with CUDA into venv/.');
  add('unsloth', 'Unsloth (training)', !!probe?.unsloth, probe?.unsloth ? `Unsloth ${probe.unsloth}` : 'Not installed.', 'Install Unsloth into venv/.');
  const conv = fs.existsSync(path.join(root, 'llama.cpp', 'convert_lora_to_gguf.py'));
  add('llamacpp', 'llama.cpp converter', conv, conv ? 'convert_lora_to_gguf.py found' : 'Not found.', 'Clone llama.cpp into llama.cpp/ (needed later, to save the voice for Ollama and KoboldCpp).');
  const want = modelKey(o.writerModel);
  const all = bases(root);
  const base = all.find(b => b.key === want) ?? null;
  if (!o.writerModel) add('base', 'Base weights of your writer', false, 'No writer model is set.', 'Pick the writer model in Settings › AI first.');
  else if (!base) add('base', 'Base weights of your writer', false, `No weights for “${want}” in models/${all.length ? ` (found: ${all.map(b => b.name).join(', ')}; a voice must be trained on the exact model the writer runs)` : ''}.`, `Download the original safetensors of ${want} from Hugging Face into models/${want}/.`);
  else if (!base.config || !base.shards || base.complete < base.shards) add('base', 'Base weights of your writer', false, `${base.name}: ${base.complete} of ${base.shards || '?'} weight files complete${base.config ? '' : ', config.json missing'}.`, 'Wait for the download to finish, or download the missing files again.');
  else add('base', 'Base weights of your writer', true, `${base.name} (${base.shards} weight files) matches your writer`);
  const vram = Number(probe?.vramGB || 0);
  const notes = vram && vram < 16 ? [`Your GPU has ${vram} GB. A 12B model just fits for 4-bit training; Inkwright will use a shorter training length if it runs out of memory.`] : [];
  return { ready: steps.every(s => s.ok), steps, base, gpu: probe?.gpu ? { name: probe.gpu, vramGB: vram } : null, notes };
}

module.exports = { check, modelKey, shardComplete, bases, PROBE };
