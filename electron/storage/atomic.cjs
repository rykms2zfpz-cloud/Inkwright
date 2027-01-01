// Crash-safe writing and careful reading (HANDOFF Part 3 item 1, Part 9.1).
// - atomicWrite: temp file in the same folder -> fsync -> rename over the target, retried while Windows (Defender,
//   the search indexer, OneDrive) holds the file. The original is never truncated in place: after a crash the file
//   is the old version or the new one, never a mix.
// - storeJSON keeps the last 5 good versions of a .margin JSON file; readJSON falls back to them when a file is
//   damaged, after moving the damaged file aside (it is never silently reset).
// - readText tells "file doesn't exist" apart from "file can't be read right now" (OneDrive offline, locked), so a
//   chapter that can't be read never shows up as an empty one that the next save would overwrite.
const path = require('path');
const crypto = require('crypto');
const { io } = require('./io.cjs');

/** @param {string | Buffer} s */
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

/** Local time stamp used in file names: 20261205-201647-102. */
function stamp(d = new Date()) {
  /** @param {number} n */
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${p(d.getMilliseconds(), 3)}`;
}

/** @param {unknown} e */
const codeOf = e => (e && typeof e === 'object' && 'code' in e ? String(e.code) : '');
/** @param {unknown} e */
const messageOf = e => (e instanceof Error ? e.message : String(e));

/**
 * An error with a code the UI can act on (HANDOFF Part 10.2) and a message the author can read.
 * @param {string} code
 * @param {string} message
 * @param {{ cause?: unknown, recovered?: string }} [extra]
 */
function appError(code, message, extra = {}) {
  const err = /** @type {Error & { code: string, recovered?: string }} */ (new Error(message, { cause: extra.cause }));
  err.code = code;
  if (extra.recovered !== undefined) err.recovered = extra.recovered;
  return err;
}

const RETRY_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
/** @param {number} ms */
const sleepSync = ms => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };

/** Rename that waits out short Windows locks (10 tries, backoff from 20 ms, about 2 s in total). */
function renameWithRetry(/** @type {string} */ from, /** @type {string} */ to, tries = 10) {
  let wait = 20;
  for (let i = 0; ; i++) {
    try { io.renameSync(from, to); return; }
    catch (e) {
      if (!RETRY_CODES.has(codeOf(e)) || i >= tries - 1) throw e;
      sleepSync(wait);
      wait = Math.min(wait * 1.6, 400);
    }
  }
}

/**
 * @param {string} p
 * @param {string | Buffer} data
 */
function atomicWrite(p, data) {
  io.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.${crypto.randomBytes(4).toString('hex')}.inkwright-tmp`;
  const fd = io.openSync(tmp, 'w');
  try {
    try {
      if (typeof data === 'string') io.writeSync(fd, data, null, 'utf8'); else io.writeSync(fd, data);
      io.fsyncSync(fd);
    } finally { io.closeSync(fd); }
  } catch (e) {
    try { io.unlinkSync(tmp); } catch { /* already gone */ }
    throw e;
  }
  try { renameWithRetry(tmp, p); }
  catch (e) {
    const rescue = `${p}.recovered-${stamp()}`;
    try { io.writeFileSync(rescue, data); } catch { /* best effort: the error below still reports the problem */ }
    try { io.unlinkSync(tmp); } catch { /* already gone */ }
    throw appError('FS_LOCKED', `“${path.basename(p)}” is locked by another program (antivirus, OneDrive or another editor), so it was not changed. Your new text was saved next to it as “${path.basename(rescue)}”. (${codeOf(e) || messageOf(e)})`, { cause: e, recovered: rescue });
  }
}

/**
 * atomicWrite without stopping everything else: waiting until the disk says the file is safe can take 300 ms (ADR 175). `wanted` is
 * asked at the moment the file would take its place; "no" leaves everything as it was. No rescue copy: the caller still has the text.
 * @param {string} p @param {string} data @param {() => boolean} [wanted] @returns {Promise<boolean>} whether it was put in place
 */
async function atomicWriteLater(p, data, wanted = () => true) {
  io.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.${crypto.randomBytes(4).toString('hex')}.inkwright-tmp`;
  const fd = io.openSync(tmp, 'w');
  try {
    try {
      io.writeSync(fd, data, null, 'utf8');
      await new Promise((resolve, reject) => { io.fsync(fd, e => { if (e) reject(e); else resolve(undefined); }); });
    } finally { io.closeSync(fd); }
    for (let i = 0, wait = 20; ; i++, wait = Math.min(wait * 1.6, 400)) {
      if (!wanted()) { io.unlinkSync(tmp); return false; }
      try { io.renameSync(tmp, p); return true; }
      catch (e) { if (!RETRY_CODES.has(codeOf(e)) || i >= 9) throw e; }
      await new Promise(resolve => { setTimeout(resolve, wait); });
    }
  } catch (e) {
    try { io.unlinkSync(tmp); } catch { /* already gone */ }
    throw e;
  }
}

/**
 * Reads a text file. Missing -> null. Present but unreadable (cloud file not downloaded and offline, locked,
 * permissions) -> an FS_UNREADABLE error, never "" (an empty chapter would be overwritten by the next save).
 * @param {string} p
 * @returns {string | null}
 */
function readText(p) {
  try { return /** @type {string} */ (io.readFileSync(p, 'utf8')); }
  catch (e) {
    if (codeOf(e) === 'ENOENT' || codeOf(e) === 'ENOTDIR') return null;
    throw appError('FS_UNREADABLE', `Couldn't read “${path.basename(p)}” (${codeOf(e) || messageOf(e)}). If the novel is in OneDrive, Dropbox or iCloud, make sure the file is downloaded and you're online. Nothing was changed.`, { cause: e });
  }
}

const BACKUPS = 5;
/** @param {string} p @param {string} backupDir */
const backupPath = (p, backupDir, /** @type {number} */ n) => path.join(backupDir, `${path.basename(p)}.${n}`);

/**
 * Writes JSON atomically and keeps the previous good versions as <backupDir>/<name>.1 (newest) … .5.
 * @param {string} p
 * @param {unknown} value
 * @param {string} [backupDir]
 */
function storeJSON(p, value, backupDir) {
  if (backupDir) {
    const current = readText(p);
    if (current !== null && isJSON(current)) {
      io.mkdirSync(backupDir, { recursive: true });
      for (let n = BACKUPS - 1; n >= 1; n--) {
        const from = backupPath(p, backupDir, n);
        if (io.existsSync(from)) renameWithRetry(from, backupPath(p, backupDir, n + 1));
      }
      atomicWrite(backupPath(p, backupDir, 1), current);
    }
  }
  atomicWrite(p, JSON.stringify(value, null, 2));
}

/** @param {string} s */
function isJSON(s) { try { JSON.parse(s); return true; } catch { return false; } }

/**
 * Reads JSON. Missing -> fallback. Damaged -> moved aside as <file>.corrupt-<stamp>, then the newest good backup is
 * used (and put back in place), else `onCorrupt()` (to rebuild), else the fallback. Never silently empties a file.
 * @template T
 * @param {string} p
 * @param {T} fallback
 * @param {{ backupDir?: string, onCorrupt?: () => T, check?: (v: unknown) => boolean }} [opts]
 * @returns {T}
 */
function readJSON(p, fallback, opts = {}) {
  const raw = readText(p);
  if (raw === null) return fallback;
  /** @type {unknown} */
  let value;
  let ok = true;
  try { value = JSON.parse(raw); } catch { ok = false; }
  if (ok && opts.check && !opts.check(value)) ok = false;
  if (ok) return /** @type {T} */ (value);
  const bad = `${p}.corrupt-${stamp()}`;
  try { renameWithRetry(p, bad); } catch { try { io.copyFileSync(p, bad); } catch { /* nothing more we can do */ } }
  console.warn(`[inkwright] damaged JSON moved aside: ${path.basename(bad)}`);
  if (opts.backupDir) {
    for (let n = 1; n <= BACKUPS; n++) {
      const b = readText(backupPath(p, opts.backupDir, n));
      if (b === null) continue;
      try {
        const v = JSON.parse(b);
        if (opts.check && !opts.check(v)) continue;
        atomicWrite(p, b);
        console.warn(`[inkwright] restored ${path.basename(p)} from backup ${n}`);
        return v;
      } catch { /* try the next older backup */ }
    }
  }
  return opts.onCorrupt ? opts.onCorrupt() : fallback;
}

module.exports = { sha, stamp, appError, codeOf, renameWithRetry, atomicWrite, atomicWriteLater, readText, storeJSON, readJSON, BACKUPS };
