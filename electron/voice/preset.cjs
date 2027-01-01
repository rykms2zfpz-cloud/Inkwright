// Voice Lab preset voices (ADR 060, PR C7). An accepted adapter becomes a preset voice the writer can load:
//   1. llama.cpp's convert_lora_to_gguf.py turns the adapter into `adapter.gguf` (f16) against the base weights;
//   2. Ollama: the adapter is uploaded as a blob and `inkwright-voice-<slug>` is created FROM the writer's own Ollama
//      model with that ADAPTER (Ollama supports adapters on Llama, Mistral and Gemma bases);
//   3. KoboldCpp: the same file is passed with `--lora` next to the writer's GGUF (C8 switches the writer to it).
// The preset is `<userData>/voice-lab/voices/<slug>.json` (HANDOFF C.2 step 10) with the adapter file beside it in
// `voices/<slug>/adapter.gguf`. Nothing here leaves the PC; Ollama is only ever addressed on a local host.
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { storeJSON, readJSON } = require('../storage/atomic.cjs');
const { modelKey } = require('./trainSetup.cjs');
const { lines } = require('./train.cjs');

/** "The Quiet Keeper — Rocinante-X-12B-v1" → "the-quiet-keeper-rocinante-x-12b-v1". @param {string} s */
const slugify = s => String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'voice';
const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;

/** @param {string} userData */
const voicesDir = userData => path.join(userData, 'voice-lab', 'voices');
/** @param {string} userData @param {string} slug */
function fileOf(userData, slug) {
  if (!SLUG.test(String(slug))) throw Object.assign(new Error('That is not a preset voice id.'), { code: 'VOICE_ID' });
  return path.join(voicesDir(userData), `${slug}.json`);
}

/** A free slug: the name's, or with -2, -3 … @param {string} userData @param {string} name */
function freeSlug(userData, name) {
  const base = slugify(name);
  let s = base, n = 1;
  while (fs.existsSync(fileOf(userData, s))) s = `${base.slice(0, 56)}-${++n}`;
  return s;
}

/** @param {string} file */
function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(file).on('data', d => h.update(d)).on('error', reject).on('end', () => resolve(h.digest('hex')));
  });
}

/**
 * Converts a PEFT adapter folder to GGUF. Not isolated (-I): the converter imports modules from its own folder.
 * @param {{ python: string, pythonArgs?: string[], llamaCpp: string, base: string, adapter: string, out: string, spawn: typeof import('child_process').spawn, logFile: string, signal?: AbortSignal }} o
 * @returns {Promise<{ file: string, sha256: string, bytes: number }>}
 */
function convert(o) {
  const script = path.join(o.llamaCpp, 'convert_lora_to_gguf.py');
  if (!fs.existsSync(script)) return Promise.reject(new Error('llama.cpp’s convert_lora_to_gguf.py was not found in the training tools folder.'));
  fs.mkdirSync(path.dirname(o.out), { recursive: true });
  const log = fs.createWriteStream(o.logFile, { flags: 'a' });
  log.write(`\n=== ${new Date().toISOString()} convert to GGUF\n`);
  return new Promise((resolve, reject) => {
    const child = o.spawn(o.python, [...(o.pythonArgs ?? ['-s']), script, '--base', o.base, '--outtype', 'f16', '--outfile', o.out, o.adapter], { cwd: path.dirname(o.out), windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8', HF_HUB_OFFLINE: '1' } });
    let tail = '';
    const keep = lines(l => { log.write(`${l}\n`); tail = `${tail}\n${l}`.slice(-600); });
    child.stdout?.on('data', keep.push);
    child.stderr?.on('data', keep.push);
    const kill = () => { try { child.kill(); } catch { /* gone */ } };
    o.signal?.addEventListener('abort', kill, { once: true });
    child.on('error', e => { log.end(() => reject(new Error(`The converter could not start: ${e.message}`))); });
    child.on('close', async code => {
      keep.end();
      await new Promise(r => log.end(r));   // the log is on disk before anyone reads it
      o.signal?.removeEventListener('abort', kill);
      if (o.signal?.aborted) return reject(Object.assign(new Error('Stopped.'), { code: 'ABORTED' }));
      if (code !== 0 || !fs.existsSync(o.out)) return reject(new Error(`Converting the voice to GGUF failed (exit code ${code}). ${tail.trim().split('\n').at(-1) || ''}`.trim()));
      resolve({ file: o.out, sha256: /** @type {string} */ (await sha256File(o.out)), bytes: fs.statSync(o.out).size });
    });
  });
}

/** True for an Ollama host on this PC. @param {string} host */
function isLocal(host) { try { return ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(new URL(host).hostname); } catch { return false; } }

/**
 * Uploads the adapter (if Ollama doesn't have it yet) and creates `name` FROM the writer's model with that ADAPTER.
 * @param {{ host: string, name: string, from: string, file: string, sha256: string, request: (host: string, p: string, body: any, o?: any) => Promise<any>, upload?: typeof uploadBlob, signal?: AbortSignal, onStage?: (m: string) => void }} o
 */
async function ollamaCreate(o) {
  if (!isLocal(o.host)) throw new Error('Preset voices are only saved to an Ollama on this PC (Settings › AI › Ollama address).');
  const digest = `sha256:${o.sha256}`;
  o.onStage?.('Handing the voice to Ollama…');
  await (o.upload || uploadBlob)(o.host, digest, o.file, o.signal);
  o.onStage?.(`Creating ${o.name} in Ollama…`);
  /** @type {any} */
  let fail = null;
  await o.request(o.host, '/api/create', { model: o.name, from: o.from, adapters: { 'adapter.gguf': digest }, stream: true }, {
    signal: o.signal, timeout: 1800000, onLine: (/** @type {any} */ l) => { if (l?.error) fail = l.error; else if (l?.status) o.onStage?.(`Ollama: ${l.status}`); },
  });
  if (fail && /lora adapters are no longer supported/i.test(String(fail))) throw Object.assign(new Error('This Ollama version no longer takes voice adapters. The voice works with KoboldCpp (Settings › AI › Writer: KoboldCpp).'), { code: 'OLLAMA_NO_LORA' });
  if (fail) throw new Error(`Ollama could not create the voice: ${fail}`);
  return o.name;
}

/** POST /api/blobs/<digest> with the file, unless Ollama already has it. @param {string} host @param {string} digest @param {string} file @param {AbortSignal} [signal] */
function uploadBlob(host, digest, file, signal) {
  const u = new URL(`/api/blobs/${digest}`, host);
  const ask = (/** @type {string} */ method) => new Promise((resolve, reject) => {
    const req = http.request(u, { method, ...(method === 'POST' ? { headers: { 'Content-Length': fs.statSync(file).size } } : {}), timeout: 1800000 }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', e => reject(new Error(`Can't reach Ollama at ${host} (${e.message}).`)));
    req.on('timeout', () => req.destroy(new Error('Ollama timed out.')));
    signal?.addEventListener('abort', () => req.destroy(Object.assign(new Error('Stopped.'), { code: 'ABORTED' })), { once: true });
    if (method === 'POST') fs.createReadStream(file).pipe(req); else req.end();
  });
  return ask('HEAD').then(code => code === 200 ? undefined : ask('POST').then(c => { if (Number(c) >= 300) throw new Error(`Ollama refused the voice file (HTTP ${c}).`); }));
}

/** Removes an Ollama model (DELETE /api/delete); a missing model is fine. @param {string} host @param {string} name */
function ollamaDelete(host, name) {
  // only ever a model Inkwright made, and only on this PC
  if (!isLocal(host) || !/^inkwright-voice-[a-z0-9-]+$/.test(String(name))) return Promise.resolve(false);
  return new Promise(resolve => {
    const body = Buffer.from(JSON.stringify({ model: name }));
    const req = http.request(new URL('/api/delete', host), { method: 'DELETE', headers: { 'Content-Type': 'application/json', 'Content-Length': body.length }, timeout: 30000 }, res => { res.resume(); res.on('end', () => resolve(res.statusCode === 200)); });
    req.on('error', () => resolve(false));
    req.on('timeout', () => req.destroy());
    req.end(body);
  });
}

/**
 * The writer's Ollama model that matches the adapter's base, or null (a voice for another model can't be loaded).
 * @param {string} baseName @param {string[]} installed Ollama model names @param {string} preferred the writer setting
 */
function ollamaBaseFor(baseName, installed, preferred) {
  const want = modelKey(baseName);
  if (preferred && modelKey(preferred) === want && installed.some(n => n === preferred || n === `${preferred}:latest`)) return preferred;
  return installed.find(n => modelKey(n) === want) ?? null;
}

/**
 * Writes the preset (HANDOFF C.2 step 10). @param {string} userData
 * @param {{ slug: string, name: string, books: { title: string, author: string, sha256: string }[], baseModel: string, adapter: { path: string, sha256: string, rank: number, epochs: number },
 *   ollamaModel: string | null, koboldModel: string | null, sceneTypes: string[], metrics: { baseline: any, final: any }, runId: string }} p
 */
function save(userData, p) {
  const v = { schemaVersion: 1, id: p.slug, name: p.name, books: p.books, baseModel: p.baseModel, adapter: p.adapter, ollamaModel: p.ollamaModel, koboldModel: p.koboldModel,
    sceneTypes: p.sceneTypes, metrics: p.metrics, runId: p.runId, createdAt: new Date().toISOString(), accepted: true };
  fs.mkdirSync(voicesDir(userData), { recursive: true });
  storeJSON(fileOf(userData, p.slug), v);
  return v;
}

/** Every preset; `ready` says whether its adapter file is still there, `matches` whether it fits the writer. @param {string} userData @param {string} [writerModel] */
function list(userData, writerModel = '') {
  const d = voicesDir(userData);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter(f => f.endsWith('.json') && SLUG.test(f.slice(0, -5))).map(f => readJSON(path.join(d, f), null)).filter(Boolean)
    .map((/** @type {any} */ v) => ({ ...v, ready: fs.existsSync(v.adapter?.path || ''), matches: !writerModel || modelKey(writerModel) === modelKey(v.baseModel) }))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

/** Changes fields of a saved preset (e.g. its Ollama model). @param {string} userData @param {string} slug @param {Record<string, any>} patch */
function update(userData, slug, patch) {
  /** @type {any} */
  const v = readJSON(fileOf(userData, slug), null);
  if (!v) throw Object.assign(new Error('That preset voice is not in the Voice Lab on this PC.'), { code: 'VOICE_ID' });
  const next = { ...v, ...patch, id: v.id };
  storeJSON(fileOf(userData, slug), next);
  return next;
}

/** Deletes a preset and its adapter file; the Ollama model is removed by the caller. @param {string} userData @param {string} slug @returns {any} */
function remove(userData, slug) {
  const v = readJSON(fileOf(userData, slug), null);
  fs.rmSync(fileOf(userData, slug), { force: true });
  fs.rmSync(path.join(voicesDir(userData), slug), { recursive: true, force: true });
  return v;
}

module.exports = { update, ollamaDelete, slugify, freeSlug, convert, ollamaCreate, uploadBlob, ollamaBaseFor, isLocal, save, list, remove, voicesDir, sha256File };
