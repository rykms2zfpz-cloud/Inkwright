// Reference library for the app (ADR 063): finding books in a folder, importing them in the background, and handing the
// local writer its passages for a scene.
const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');
const { open, fileOf } = require('./store.cjs');
const { pick, mark } = require('./pick.cjs');
const minorGate = require('../ai/minorGate.cjs');
const { overlap } = require('../voice/stylo.cjs');

const BATCH = 15;   // a new thread every few books gives their memory back
const TOKENS = Object.freeze({ min: 300, max: 2500, standard: 1500 });

/** Genre = the folder a book is in, lead = a "Male Lead" or "Female Lead" folder above it. @param {string} file @param {string} [root] */
function place(file, root) {
  const dir = path.dirname(file);
  const lead = dir.split(/[\\/]/).map(d => /^(female|male) lead$/i.exec(d.trim())?.[1]).find(Boolean) || '';
  const genre = root && path.resolve(dir) === path.resolve(root) ? '' : path.basename(dir);
  return { file, genre: /^(female|male) lead$/i.test(genre) ? '' : genre, lead: lead && lead.charAt(0).toUpperCase() + lead.slice(1).toLowerCase() };
}

/** Every EPUB under a folder. Folders starting with "_" or "." (originals, things to delete) are left out. @param {string} root */
function scan(root) {
  /** @type {ReturnType<typeof place>[]} */
  const out = [];
  const walk = (/** @type {string} */ dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (/^[_.]/.test(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p); else if (e.isFile() && /\.epub$/i.test(e.name)) out.push(place(p, root));
    }
  };
  walk(root);
  return out;
}

/**
 * @param {string} userData @param {ReturnType<typeof place>[]} files
 * @param {{ onProgress?: (done: number, total: number, name: string) => void, signal?: AbortSignal }} [o]
 */
async function importFiles(userData, files, o = {}) {
  const r = { added: 0, known: 0, passages: 0, failed: /** @type {{ name: string, error: string }[]} */ ([]) };
  let done = 0;
  for (let i = 0; i < files.length; i += BATCH) {
    if (o.signal?.aborted) throw Object.assign(new Error('Stopped.'), { cancelled: true });
    await new Promise((resolve, reject) => {
      const w = new Worker(path.join(__dirname, 'worker.cjs'), { workerData: { userData, files: files.slice(i, i + BATCH) } });
      const stop = () => { w.terminate(); };
      o.signal?.addEventListener('abort', stop, { once: true });
      w.on('message', m => {
        if (m.state === 'failed') r.failed.push({ name: m.name, error: m.error });
        else { r[/** @type {'added' | 'known'} */ (m.state)]++; r.passages += m.passages || 0; }
        o.onProgress?.(++done, files.length, m.name);
      });
      w.on('error', reject);
      w.on('exit', () => {
        o.signal?.removeEventListener('abort', stop);
        if (o.signal?.aborted) reject(Object.assign(new Error('Stopped.'), { cancelled: true })); else resolve(undefined);
      });
    });
  }
  return r;
}

/** Runs `fn` with the library open. @template T @param {string} userData @param {(s: ReturnType<typeof open>) => T} fn @returns {T} */
function using(userData, fn) { const s = open(userData); try { return fn(s); } finally { s.close(); } }

/** Book text stays on this PC: true only when the writer runs here. @param {any} s settings */
function writerIsLocal(s) {
  if (s.writerBackend === 'koboldcpp') return minorGate.isLocalHost(s.koboldHost || 'http://127.0.0.1:5001');
  return minorGate.isLocalHost(s.ollamaHost) && !/(^|[:-])cloud$/i.test(String(s.ollamaModel || ''));
}

/** @param {unknown} n */
const budget = n => Math.max(TOKENS.min, Math.min(TOKENS.max, Math.round(Number(n)) || TOKENS.standard));

/**
 * The passages for one drafting job, or null when the library is off, empty or the writer is not on this PC.
 * @param {string} userData @param {any} s settings
 */
function forDraft(userData, s) {
  if (s.references === false || !writerIsLocal(s) || !fs.existsSync(fileOf(userData))) return null;
  /** @type {number[]} */
  const used = [];
  /** Books this draft already learned from: others come first. @type {string[]} */
  const books = [];
  return {
    /** @param {{ text: string, names: string[], adult: boolean }} scene */
    forScene(scene) {
      const got = using(userData, st => pick(st, { ...scene, tokens: budget(s.referenceTokens), avoid: used, books, ...(scene.adult ? { allow: t => minorGate.scan(t).length === 0 } : {}) }));
      used.push(...got.map(g => g.id));
      books.push(...got.map(g => g.title));
      return got;
    },
    /** The copying check against every passage this job used, whole. @param {string} text */
    copied(text) {
      if (!used.length) return null;
      const o = overlap(text, using(userData, st => used.map(id => st.text(id))));
      return o.fail ? o : null;
    },
  };
}

/**
 * The excerpts a draft's writer saw, read from the library again: drafts only remember where they stand (ADR 063).
 * `text` is '' when the book was removed or read in again, so a number that now means another passage is never shown or hidden.
 * @param {string} userData @param {{ id: number, at: number, length: number, mark: string }[]} refs
 */
function seen(userData, refs) {
  const list = (Array.isArray(refs) ? refs : []).slice(0, 20);
  if (!list.length || !fs.existsSync(fileOf(userData))) return list.map(r => ({ id: Number(r.id), text: '', hidden: false }));
  return using(userData, st => list.map(r => {
    const text = st.text(Number(r.id)).slice(Number(r.at), Number(r.at) + Number(r.length));
    const same = !!text && mark(text) === r.mark;
    return { id: Number(r.id), text: same ? text : '', hidden: same && st.blocked(Number(r.id)) };
  }));
}

/**
 * Scene notes for the brainstorm or a chapter plan (never book text); '' when the library is off or has none that fit.
 * Notes only help, so a library that cannot be read is no reason to stop.
 * @param {string} userData @param {any} s settings @param {{ text: string, about?: string, names?: string[] }} o
 */
function craft(userData, s, o) {
  if (s.references === false || !fs.existsSync(fileOf(userData))) return '';
  try { return using(userData, st => require('./notes.cjs').forPrompt(st, o)); } catch { return ''; }
}

module.exports = { seen, craft, scan, place, importFiles, using, forDraft, writerIsLocal, budget, TOKENS };
