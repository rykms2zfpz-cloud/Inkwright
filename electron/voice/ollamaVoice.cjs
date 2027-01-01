// An Ollama version of a preset voice (ADR 060). Ollama 0.40 refuses LoRA adapters, so the voice is folded into the
// writer's weights and given to Ollama as a model of its own:
//   1. tools/voice-train/merge.py merges the adapter into the base safetensors, shard by shard;
//   2. llama.cpp's convert_hf_to_gguf.py turns that folder into one f16 GGUF;
//   3. llama-quantize compresses it (Q5_K_M by default, the size of the author's writer). Ollama ships this tool in
//      its own folder (lib/ollama), so nothing is installed; a copy in the training tools' llama.cpp folder is used first;
//   4. the GGUF is uploaded as a blob and `inkwright-voice-<slug>` is created from it, with the chat template and
//      parameters of the writer's own Ollama model;
//   5. the work folder (about twice the base model's size at its peak) is deleted, whatever happened.
// Checked 2026-12-17 on Ollama 0.40.22: `/api/create` with `quantize` refuses GGUF imports ("quantize GGUF models
// with llama.cpp tools before importing"), and for a safetensors import offers only its MLX engine's types, which
// don't run MistralForCausalLM. Everything runs on this PC; Ollama is only addressed on a local host.
const fs = require('fs');
const path = require('path');
const { lines } = require('./train.cjs');
const { isLocal, uploadBlob, sha256File } = require('./preset.cjs');

/**
 * Runs a Python tool, writes its output to the log, and passes JSON event lines to onEvent.
 * @param {{ python: string, args: string[], cwd: string, spawn: typeof import('child_process').spawn, logFile: string, signal?: AbortSignal | undefined, onEvent?: ((e: any) => void) | undefined, title: string }} o
 * @returns {Promise<{ code: number | null, events: any[], tail: string }>}
 */
function runTool(o) {
  fs.mkdirSync(o.cwd, { recursive: true });
  const log = fs.createWriteStream(o.logFile, { flags: 'a' });
  log.write(`\n=== ${new Date().toISOString()} ${o.title}\n`);
  return new Promise((resolve, reject) => {
    const child = o.spawn(o.python, o.args, { cwd: o.cwd, windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8', HF_HUB_OFFLINE: '1' } });
    /** @type {any[]} */
    const events = [];
    let tail = '';
    const keep = lines(l => {
      log.write(`${l}\n`);
      tail = `${tail}\n${l}`.slice(-600);
      if (l.startsWith('{')) { try { const e = JSON.parse(l); if (e && e.event) { events.push(e); o.onEvent?.(e); } } catch { /* log text */ } }
    });
    child.stdout?.on('data', keep.push);
    child.stderr?.on('data', keep.push);
    const kill = () => { try { child.kill(); } catch { /* gone */ } };
    o.signal?.addEventListener('abort', kill, { once: true });
    child.on('error', e => { log.end(() => reject(new Error(`${o.title}: could not start (${e.message}).`))); });
    child.on('close', async code => {
      keep.end();
      await new Promise(r => log.end(r));
      o.signal?.removeEventListener('abort', kill);
      if (o.signal?.aborted) return reject(Object.assign(new Error('Stopped.'), { code: 'ABORTED' }));
      resolve({ code, events, tail });
    });
  });
}

/** Ollama's `/api/show` parameters text ("stop \"[INST]\"\ntemperature 0.7") as the object /api/create takes. @param {string} text */
function parseParameters(text) {
  /** @type {Record<string, any>} */
  const out = {};
  for (const line of String(text || '').split('\n')) {
    const [, key, rest] = line.trim().match(/^(\S+)\s+(.+)$/) || [];
    if (!key || !rest) continue;
    let v = rest.trim();
    /** @type {any} */
    let val = v;
    if (/^".*"$/.test(v)) { try { val = JSON.parse(v); } catch { val = v.slice(1, -1); } }
    else if (/^-?\d+(\.\d+)?$/.test(v)) val = Number(v);
    else if (v === 'true' || v === 'false') val = v === 'true';
    if (key === 'stop') (out.stop ||= []).push(val);
    else out[key] = val;
  }
  return out;
}

/**
 * Where llama-quantize is: the training tools' llama.cpp folder, else the one Ollama ships. @param {{ voiceLabRoot?: string, ollamaDir?: string, exists?: (f: string) => boolean }} o
 */
function findQuantize(o) {
  const exe = process.platform === 'win32' ? 'llama-quantize.exe' : 'llama-quantize';
  const exists = o.exists || fs.existsSync;
  const dirs = [o.voiceLabRoot && path.join(o.voiceLabRoot, 'llama.cpp'), o.voiceLabRoot && path.join(o.voiceLabRoot, 'llama.cpp', 'build', 'bin'),
    o.ollamaDir && path.join(o.ollamaDir, 'lib', 'ollama'), o.ollamaDir].filter(Boolean);
  return dirs.map(d => path.join(/** @type {string} */ (d), exe)).find(f => exists(f)) ?? null;
}

/**
 * Makes the Ollama voice. `from` (the writer's Ollama model) gives the chat template and parameters; without it
 * Ollama reads the template from the GGUF.
 * @param {{ python: string, mergeScript: string, llamaCpp: string, quantizeExe: string | null, base: string, adapter: string, work: string, logFile: string,
 *   host: string, name: string, from?: string | null, quant?: string, request: (host: string, p: string, body: any, o?: any) => Promise<any>,
 *   spawn: typeof import('child_process').spawn, upload?: typeof uploadBlob, signal?: AbortSignal | undefined, onStage?: (m: string) => void, onProgress?: (p: number) => void,
 *   pythonArgs?: { merge?: string[], convert?: string[], quantize?: string[] } }} o
 * @returns {Promise<{ model: string, quant: string, bytes: number }>}
 */
async function make(o) {
  if (!isLocal(o.host)) throw new Error('Voices are only given to an Ollama on this PC (Settings › AI › Ollama address).');
  if (!/^inkwright-voice-[a-z0-9-]+$/.test(o.name)) throw new Error('Not an Inkwright voice name.');
  const convertScript = path.join(o.llamaCpp, 'convert_hf_to_gguf.py');
  if (!fs.existsSync(convertScript)) throw new Error('llama.cpp’s convert_hf_to_gguf.py was not found in the training tools folder.');
  if (!o.quantizeExe || !fs.existsSync(o.quantizeExe)) throw new Error('llama-quantize was not found (it comes with Ollama, in its lib\\ollama folder). Is Ollama installed on this PC?');
  const quant = o.quant || 'Q5_K_M';
  const merged = path.join(o.work, 'merged');
  const f16 = path.join(o.work, 'voice-f16.gguf');
  const small = path.join(o.work, `voice-${quant}.gguf`);
  const say = (/** @type {string} */ m) => o.onStage?.(m);
  const failed = (/** @type {string} */ what, /** @type {{ code: number | null, tail: string }} */ r) => new Error(`${what} failed (exit code ${r.code}). ${r.tail.trim().split('\n').at(-1) || ''}`.trim());
  try {
    // 1. merge (0–30 % of the job)
    say('Folding the voice into the writer model (step 1 of 4)…');
    const m = await runTool({ title: 'merge for Ollama', python: o.python, args: [...(o.pythonArgs?.merge ?? ['-I', '-u']), o.mergeScript, '--base', o.base, '--adapter', o.adapter, '--out', merged],
      cwd: o.work, spawn: o.spawn, logFile: o.logFile, signal: o.signal,
      onEvent: e => { if (e.event === 'progress') { o.onProgress?.(0.3 * e.shard / e.shards); say(`Folding the voice into the writer model (step 1 of 4): part ${e.shard} of ${e.shards}…`); } } });
    const err = m.events.find(e => e.event === 'error');
    if (err) throw Object.assign(new Error(err.code === 'SPACE' ? err.message : `Merging the voice failed: ${err.message}`), { code: `MERGE_${err.code}` });
    if (m.code !== 0 || !m.events.some(e => e.event === 'done')) throw failed('Merging the voice', m);

    // 2. one f16 GGUF (30–50 %)
    say('Turning it into one model file (step 2 of 4)…');
    const c = await runTool({ title: 'convert for Ollama', python: o.python, args: [...(o.pythonArgs?.convert ?? ['-s']), convertScript, merged, '--outtype', 'f16', '--outfile', f16],
      cwd: o.work, spawn: o.spawn, logFile: o.logFile, signal: o.signal });
    if (c.code !== 0 || !fs.existsSync(f16)) throw failed('Making the model file', c);
    fs.rmSync(merged, { recursive: true, force: true });   // space back before the next copy
    o.onProgress?.(0.5);

    // 3. compress (50–75 %)
    say(`Compressing it to ${quant} (step 3 of 4)…`);
    const q = await runTool({ title: `quantize ${quant}`, python: o.quantizeExe, args: [...(o.pythonArgs?.quantize ?? []), f16, small, quant], cwd: o.work, spawn: o.spawn, logFile: o.logFile, signal: o.signal });
    if (q.code !== 0 || !fs.existsSync(small)) throw failed('Compressing the model', q);
    fs.rmSync(f16, { force: true });
    o.onProgress?.(0.75);

    // 4. Ollama (75–100 %)
    say('Handing it to Ollama (step 4 of 4)…');
    const bytes = fs.statSync(small).size;
    const digest = `sha256:${await sha256File(small)}`;
    await (o.upload || uploadBlob)(o.host, digest, small, o.signal);
    o.onProgress?.(0.9);
    /** @type {Record<string, any>} */
    const extra = {};
    if (o.from) {
      try {
        const show = await o.request(o.host, '/api/show', { model: o.from }, { signal: o.signal });
        if (show?.template) extra.template = show.template;
        const p = parseParameters(show?.parameters);
        if (Object.keys(p).length) extra.parameters = p;
      } catch { /* Ollama reads the template from the GGUF */ }
    }
    /** @type {any} */
    let fail = null;
    await o.request(o.host, '/api/create', { model: o.name, files: { 'model.gguf': digest }, ...extra, stream: true }, {
      signal: o.signal, timeout: 3600000, onLine: (/** @type {any} */ l) => { if (l?.error) fail = l.error; else if (l?.status) say(`Ollama: ${l.status}`); },
    }).catch(e => { if (o.signal?.aborted) throw e; fail = String(e.message).replace(/^Ollama error \d+: /, ''); });
    if (fail) throw new Error(`Ollama could not create the voice: ${fail}`);
    o.onProgress?.(1);
    return { model: o.name, quant, bytes };
  } finally {
    fs.rmSync(o.work, { recursive: true, force: true });
  }
}

module.exports = { make, runTool, parseParameters, findQuantize };
