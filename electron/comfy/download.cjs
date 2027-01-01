// Model downloads into ComfyUI's models folder (HANDOFF Part 5.2; ADR 017): https from Hugging Face only, resume with
// a Range request, a free-disk check before starting, and a SHA-256 check before the file gets its real name. A file
// that fails the check is deleted. Gated models (a login and a license click on the site) are left to the author.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pipeline } = require('stream/promises');
const { Readable } = require('stream');
const { appError } = require('../storage/atomic.cjs');

const PART = '.inkwright-part';
const HOSTS = ['huggingface.co'];
const FOLDERS = new Set(['checkpoints', 'diffusion_models', 'unet', 'text_encoders', 'clip', 'vae', 'loras', 'upscale_models', 'controlnet', 'clip_vision', 'background_removal']);
const SPARE = 512 * 1024 * 1024;   // keep half a GB free besides the file

const size = (/** @type {string} */ p) => { try { return fs.statSync(p).size; } catch { return -1; } };
/** @param {string} dir */
function freeBytes(dir) {
  for (let d = dir; ; d = path.dirname(d)) {
    try { const s = fs.statfsSync(d); return s.bavail * s.bsize; } catch { if (path.dirname(d) === d) return Infinity; }   // not there yet: ask the parent
  }
}
/** @param {string} file */
async function sha256Of(file) {
  const h = crypto.createHash('sha256');
  await pipeline(fs.createReadStream(file), h);
  return h.digest('hex');
}

/**
 * @param {{ url: string, sha256: string, size: number, dest: string }} f
 * @param {{ allowHosts?: string[], onProgress?: ((done: number, total: number) => void) | undefined, signal?: AbortSignal | undefined, freeBytes?: (dir: string) => number }} [o]
 * @returns {Promise<'downloaded' | 'present'>}
 */
async function downloadFile({ url, sha256, size: total, dest }, { allowHosts = [], onProgress, signal, freeBytes: free = freeBytes } = {}) {
  let u;
  try { u = new URL(url); } catch { throw appError('DOWNLOAD_URL', 'The download address is not valid.'); }
  const allowed = allowHosts.includes(u.hostname) || (u.protocol === 'https:' && HOSTS.some(h => u.hostname === h || u.hostname.endsWith(`.${h}`)));
  if (!allowed) throw appError('DOWNLOAD_URL', 'Inkwright only downloads models over https from huggingface.co.');
  if (!/^[0-9a-f]{64}$/.test(String(sha256))) throw appError('DOWNLOAD_HASH', 'This catalog entry has no SHA-256, so it is not downloaded (the file could not be checked).');
  if (size(dest) === total) return 'present';
  const part = dest + PART;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  let from = Math.max(0, size(part));
  if (from > total) { fs.rmSync(part, { force: true }); from = 0; }
  if (free(path.dirname(dest)) < total - from + SPARE) {
    throw appError('DISK_FULL', `Not enough free disk space for this model: it needs ${((total - from + SPARE) / 1e9).toFixed(1)} GB on that drive. Free some space and try again.`);
  }
  const res = await fetch(url, { headers: /** @type {Record<string, string>} */ (from ? { range: `bytes=${from}-` } : {}), signal: signal ?? null, redirect: 'follow' });
  if (!res.ok || !res.body) throw appError('DOWNLOAD_HTTP', `The download failed (error ${res.status}). Try again later.`);
  if (from && res.status !== 206) from = 0;   // the server ignored the range: start over
  let done = from;
  const counter = new (require('stream').Transform)({ transform(chunk, _e, cb) { done += chunk.length; onProgress?.(done, total); cb(null, chunk); } });
  await pipeline(Readable.fromWeb(/** @type {any} */ (res.body)), counter, fs.createWriteStream(part, { flags: from ? 'a' : 'w' }));
  if (size(part) !== total || await sha256Of(part) !== sha256) {
    fs.rmSync(part, { force: true });
    throw appError('DOWNLOAD_HASH', 'The downloaded file failed its SHA-256 check (it is damaged or not the expected file) and was deleted. Try again.');
  }
  fs.renameSync(part, dest);
  onProgress?.(total, total);
  return 'downloaded';
}

/** Where a catalog file goes in a ComfyUI install. @param {{ root: string }} install @param {{ folder: string, filename: string }} f */
function targetFor(install, f) {
  if (!FOLDERS.has(f.folder) || /[\\/]/.test(f.filename) || f.filename.startsWith('.')) throw appError('DOWNLOAD_PATH', `Unknown model folder or file name: ${f.folder}/${f.filename}`);
  return path.join(install.root, 'models', f.folder, f.filename);
}

/**
 * Downloads every file of a catalog model, one after another.
 * @param {{ root: string }} install @param {{ id: string, gated?: boolean, url?: string, files?: { url: string, sha256: string, size: number, folder: string, filename: string }[] }} model
 * @param {{ allowHosts?: string[], onProgress?: (done: number, total: number, file: string) => void, signal?: AbortSignal | undefined, freeBytes?: (dir: string) => number }} [o]
 */
async function installModel(install, model, o = {}) {
  if (model.gated) throw appError('DOWNLOAD_GATED', `This model needs a login and a license click on its page, so it is downloaded by hand: ${model.url || 'see its model page'}. Put the files in ComfyUI's models folder.`);
  const out = [];
  for (const f of model.files || []) {
    const result = await downloadFile({ url: f.url, sha256: f.sha256, size: f.size, dest: targetFor(install, f) },
      { ...o, onProgress: (d, t) => o.onProgress?.(d, t, f.filename) });
    out.push({ filename: f.filename, folder: f.folder, result });
  }
  return out;
}

module.exports = { downloadFile, installModel, targetFor, sha256Of, PART };
