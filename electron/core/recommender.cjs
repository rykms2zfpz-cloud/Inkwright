// "Recommend models for my PC" (HANDOFF 2.2b, Part 4 P2 #13; ADR 011). Reads the hardware from hardware.cjs and the
// model catalog (resources/models.json, or a newer validated copy fetched from the GitHub repo), and picks a writer
// and a helper that fit on the graphics card with room for the context: weights + KV cache + 0.8 GB ≤ free VRAM.
// Bigger models are offered as "offload to RAM (slow)" when there is enough system RAM. Non-commercial models are
// hidden when the author earns money with the book (Part 14 answer: monetization yes); gated ones are links only.
const fs = require('fs');
const path = require('path');

const CACHE = 'models-catalog.json';
const REMOTE = 'https://raw.githubusercontent.com/rykms2zfpz-cloud/Inkwright/main/resources/models.json';
const HEADROOM_GB = 0.8;
const KV = { f16: 1, q8_0: 0.5, q4_0: 0.25 };
const ROLES = new Set(['writer', 'helper']);

/** @param {any} c */
function validate(c) {
  if (!c || c.version !== 1 || !Array.isArray(c.models)) throw new Error('Unknown catalog version.');
  for (const m of c.models) {
    const where = `catalog entry “${m?.id || '?'}”`;
    for (const k of ['id', 'name', 'role', 'quant', 'pullRef', 'repo', 'license', 'licenseUrl', 'template']) if (typeof m?.[k] !== 'string' || !m[k]) throw new Error(`${where}: ${k} is missing.`);
    if (!ROLES.has(m.role)) throw new Error(`${where}: unknown role.`);
    if (!/^[A-Za-z0-9._:/-]+$/.test(m.pullRef) || m.pullRef.includes('..')) throw new Error(`${where}: the pull reference is not safe.`);
    for (const k of ['repo', 'licenseUrl']) if (!/^https:\/\/[^\s]+$/.test(m[k])) throw new Error(`${where}: ${k} must be an https link.`);
    for (const k of ['sizeGB', 'params', 'ctx', 'kvMBPerToken']) if (!(typeof m[k] === 'number' && m[k] > 0 && m[k] < 1e6)) throw new Error(`${where}: ${k} must be a positive number.`);
    for (const k of ['gated', 'nonCommercial', 'matureCapable']) if (typeof m[k] !== 'boolean') throw new Error(`${where}: ${k} must be true or false.`);
  }
  return c;
}

/** The bundled catalog, or the cached one from the repo when it is newer and valid. @param {string} resources @param {string} userData */
function load(resources, userData) {
  const bundled = validate(JSON.parse(fs.readFileSync(path.join(resources, 'models.json'), 'utf8')));
  try {
    const cached = validate(JSON.parse(fs.readFileSync(path.join(userData, CACHE), 'utf8')));
    if (String(cached.updated || '') > String(bundled.updated || '')) return cached;
  } catch { /* no cached catalog, or a broken one: the bundled catalog it is */ }
  return bundled;
}

/**
 * Fetches the catalog from the repo; keeps it only when it is valid and newer than the bundled one. Throws on an
 * invalid catalog (nothing is changed). @param {string} userData @param {(url: string) => Promise<any>} get @param {string} resources
 */
async function update(userData, get, resources) {
  const c = validate(await get(REMOTE));
  const bundled = JSON.parse(fs.readFileSync(path.join(resources, 'models.json'), 'utf8'));
  if (String(c.updated || '') > String(bundled.updated || '')) {
    const tmp = path.join(userData, `${CACHE}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(c, null, 2));
    fs.renameSync(tmp, path.join(userData, CACHE));
  }
  return load(resources, userData);
}

/** GB (decimal, like the download sizes) a model needs on the card. @param {any} m @param {{ kv?: string, ctx?: number }} [o] */
function needGB(m, { kv = 'q8_0', ctx } = {}) {
  const f = KV[/** @type {keyof typeof KV} */ (kv)] ?? 1;
  return m.sizeGB + (m.kvMBPerToken * (ctx || m.ctx) * f) / 1000 + HEADROOM_GB;
}

/**
 * @param {{ gpus: { name: string, vramMB: number, usedMB: number }[], ramGB: number }} hw
 * @param {{ models: any[] }} catalog
 * @param {{ monetize?: boolean, kv?: string }} [o]
 */
function recommend(hw, catalog, { monetize = true, kv = 'q8_0' } = {}) {
  const gpu = [...(hw.gpus || [])].sort((a, b) => b.vramMB - a.vramMB)[0];
  const MiB = 1.048576 / 1000;   // nvidia-smi reports MiB; download sizes are decimal GB
  const totalGB = gpu ? gpu.vramMB * MiB : 0;
  const freeGB = gpu ? Math.max(0, gpu.vramMB - gpu.usedMB) * MiB : 0;
  const ramGB = hw.ramGB || 0;
  let hiddenNonCommercial = 0;
  const notes = [];
  const rate = (/** @type {any} */ m) => {
    const need = needGB(m, { kv });
    const ramFree = Math.max(0, ramGB - 8);   // Windows and the app keep about 8 GB
    const fit = gpu && need <= freeGB ? 'gpu' : gpu && ramGB >= (m.minRamGB || 16) && need <= freeGB + ramFree ? 'offload' : 'no';
    const tags = [];
    if (m.nonCommercial) tags.push('non-commercial');
    if (m.gated) tags.push('gated');
    if (m.licenseUnclear) tags.push('license not stated');
    if (m.role === 'writer' && !m.matureCapable) tags.push('may tone down adult scenes');
    const label = fit === 'gpu' ? `Fits on your card (needs ${need.toFixed(1)} of ${freeGB.toFixed(1)} GB free)`
      : fit === 'offload' ? `Too big for the card: offload to RAM (slow, about 3–10× slower)`
        : `Does not fit on this PC (needs ${need.toFixed(1)} GB)`;
    return { ...m, needGB: Math.round(need * 100) / 100, fit, tags, label, oneClick: !m.gated };
  };
  const pool = catalog.models.filter(m => { if (monetize && m.nonCommercial) { hiddenNonCommercial++; return false; } return true; }).map(rate);
  const order = { gpu: 0, offload: 1, no: 2 };
  const sorted = (/** @type {string} */ role) => pool.filter(m => m.role === role).sort((a, b) => order[/** @type {keyof typeof order} */ (a.fit)] - order[/** @type {keyof typeof order} */ (b.fit)]);
  const writers = sorted('writer');
  const writer = writers.find(m => m.fit === 'gpu' && m.matureCapable) || writers.find(m => m.fit === 'gpu') || null;
  const helpers = sorted('helper');
  const helper = helpers.find(m => m.fit === 'gpu' && (!writer || m.family !== writer.family)) || helpers.find(m => m.fit === 'gpu') || null;
  if (!gpu) notes.push('No NVIDIA graphics card found. Local models would run on the processor and be very slow; Claude alone is the easier choice.');
  else if (!writer) notes.push('No writer model fits fully on this card. Claude alone is the easier choice, or try an offload model overnight.');
  if (kv === 'q8_0' && gpu) notes.push('These sizes assume Ollama keeps its context memory at 8-bit. “Start Ollama” in Inkwright does that; if you start Ollama yourself, set OLLAMA_FLASH_ATTENTION=1 and OLLAMA_KV_CACHE_TYPE=q8_0 first.');
  if (hiddenNonCommercial) notes.push(`${hiddenNonCommercial} model(s) with a non-commercial license are hidden, because you earn money with the book.`);
  return { gpu: gpu ? { name: gpu.name, totalGB: Math.round(totalGB * 10) / 10, freeGB: Math.round(freeGB * 10) / 10 } : null, ramGB,
    writer: { pick: writer, options: writers }, helper: { pick: helper, options: helpers }, hiddenNonCommercial, notes };
}

/** Settings for using a model as the writer (with its sampler preset) or the helper. @param {any} m @param {'writer'|'helper'} role */
function patchFor(m, role) {
  if (role === 'helper') return { helperModel: m.pullRef };
  const p = m.samplerPreset || {};
  return { ollamaModel: m.pullRef, ...(p.temperature != null ? { temperature: p.temperature } : {}), ...(p.min_p != null ? { minP: p.min_p } : {}), ...(p.repeat_penalty != null ? { repeatPenalty: p.repeat_penalty } : {}) };
}

module.exports = { recommend, needGB, validate, load, update, patchFor, REMOTE, CACHE };
