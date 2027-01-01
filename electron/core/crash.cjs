// Crash reports (M11, HANDOFF Part 4 item 21, ADR 025). Kept on this PC only, redacted before they are written:
// no paths, user names, keys, e-mail addresses or manuscript text. Nothing here sends anything; the author can look
// at a report exactly as it would be shared, copy it or delete it.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const KEEP = 20;
const MAX_MESSAGE = 500;
const MAX_LINE = 300;
const MAX_STACK_LINES = 25;
const SAME_CRASH_MS = 60_000;

const escape = (/** @type {any} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A path that matches with either slash and any case. */
const pathPattern = (/** @type {any} */ p) => new RegExp(String(p).split(/[\\/]+/).filter(Boolean).map(escape).join('[\\\\/]+')
  .replace(/^/, /^[\\/]/.test(p) ? '[\\\\/]' : ''), 'gi');

const KEYS = [
  /\bsk-ant-[\w-]{10,}/g, /\bsk-[\w-]{20,}/g, /\bhf_[A-Za-z0-9]{20,}/g, /\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{20,}/g,
  /\bgithub_pat_[\w]{20,}/g, /\bBearer\s+[\w.~+/=-]+/gi, /\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, /\b[A-Fa-f0-9]{40,}\b/g,
];

/**
 * Removes what could identify the author or their book from a line of error text.
 * @param {string} text
 * @param {{ home?: string, user?: string, novels?: string[] }} ctx
 */
function redact(text, ctx = {}) {
  let s = String(text ?? '');
  for (const re of KEYS) s = s.replace(re, '<key>');
  s = s.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '<e-mail>');
  // longest first, so a novel inside the home folder becomes <novel>, not <home>\…
  for (const n of [...(ctx.novels || [])].filter(Boolean).sort((a, b) => b.length - a.length)) s = s.replace(pathPattern(n), '<novel>');
  if (ctx.home) s = s.replace(pathPattern(ctx.home), '<home>');
  // file names inside a novel are chapter titles; Markdown files anywhere are chapters too
  s = s.replace(/(<novel>[\\/](?:[^\\/\r\n:]*[\\/])*)[^\\/\r\n]+?(\.[A-Za-z0-9]{1,5})(?=$|[\s)'",:;])/g, '$1<file>$2');
  s = s.replace(/([\\/])[^\\/\r\n<>]+?\.md(?=$|[\s)'",:;])/gi, '$1<file>.md');
  if (ctx.user && ctx.user.length >= 2) s = s.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(ctx.user)}(?![\\p{L}\\p{N}])`, 'giu'), '<user>');
  // manuscript text: quoted text of more than a few words, and long runs of plain words
  s = s.replace(/(["“„«])([^"”“«»\r\n]{20,})(["”“»])/g, '$1<text>$3');
  s = s.replace(/'([^'\r\n]*\s[^'\r\n]*\s[^'\r\n]*\s[^'\r\n]*)'/g, "'<text>'");
  s = s.replace(/(?:[\p{L}'’]+[,.;:!?]?\s+){9,}[\p{L}'’]+[,.;:!?]?/gu, '<text>');
  return s;
}

const cut = (/** @type {any} */ s, /** @type {any} */ n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * A report with only what is needed to find the bug.
 * @param {{ kind: string, error: any, version: string, electron?: string, platform?: string, osRelease?: string,
 *   ctx?: object, now?: Date }} o
 */
function build({ kind, error, version, electron = process.versions.electron || '', platform = process.platform, osRelease = '', ctx = {}, now = new Date() }) {
  const type = error?.name && error.name !== 'Error' ? `${error.name}: ` : '';
  const message = cut(redact(type + (error?.message ?? String(error ?? 'unknown error')), ctx), MAX_MESSAGE);
  const stack = String(error?.stack || '').split(/\r?\n/).slice(1, MAX_STACK_LINES + 1).map(l => cut(redact(l, ctx), MAX_LINE)).join('\n');
  const at = now.toISOString();
  const sig = crypto.createHash('sha256').update(`${kind}\n${message}`).digest('hex').slice(0, 8);
  return { id: `${at.replace(/[:.]/g, '-')}-${sig}`, kind: String(kind), at, version: String(version), electron: String(electron), os: `${platform} ${osRelease}`.trim(), message, stack };
}

const sigOf = (/** @type {any} */ r) => r.id.slice(-8);

/** Reports saved in `dir`, newest first (broken files are skipped). */
function list(/** @type {string} */ dir) {
  let files;
  try { files = fs.readdirSync(dir).filter(f => f.endsWith('.json')); } catch { return []; }
  const out = [];
  for (const f of files) { try { const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); if (r && r.id && r.at) out.push(r); } catch { /* skip a broken file */ } }
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, KEEP);
}

/** Saves a report unless the same crash was saved in the last minute. Keeps the newest 20. Returns whether it saved. */
function save(/** @type {string} */ dir, /** @type {any} */ report) {
  const all = list(dir);
  const t = Date.parse(report.at);
  if (all.some(r => sigOf(r) === sigOf(report) && Math.abs(t - Date.parse(r.at)) < SAME_CRASH_MS)) return false;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${report.id}.json`), JSON.stringify(report, null, 2));
  const keep = new Set(list(dir).map(r => `${r.id}.json`));
  for (const f of fs.readdirSync(dir)) if (f.endsWith('.json') && !keep.has(f)) { try { fs.unlinkSync(path.join(dir, f)); } catch { /* ignore */ } }
  return true;
}

/** Deletes every saved report. */
function clear(/** @type {string} */ dir) {
  let files;
  try { files = fs.readdirSync(dir); } catch { return; }
  for (const f of files) if (f.endsWith('.json')) fs.unlinkSync(path.join(dir, f));
}

/** The text the author can copy into a GitHub issue or an e-mail. */
function shareText(/** @type {any} */ r) {
  return [`Inkwright ${r.version} crash report (${r.kind})`, `When: ${r.at}`, `Electron ${r.electron || '?'} on ${r.os || '?'}`, '', r.message, r.stack ? `\n${r.stack}` : ''].join('\n').trim();
}

module.exports = { redact, build, list, save, clear, shareText, KEEP };
