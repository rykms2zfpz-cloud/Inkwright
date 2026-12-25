// claudeGuard: the content firewall every Claude call passes (HANDOFF Part 4 P0 #1, ADR 004).
//
// The author marks files (chapters, notes) as containing explicit sexual content. Anthropic's Usage Policy forbids
// sexually explicit content with no fiction exception, and it is the author's own Claude subscription at risk, so
// text from those files never goes to Claude: not in a prompt, not in a session, not through Claude's file tools.
//
// How it decides: the text of every flagged file (now and in every History version) and every registered explicit
// output of the local writer is cut into overlapping 8-word fingerprints. A Claude payload that shares even one
// fingerprint, or names a flagged file as one of its scenes, is stopped before Claude starts. The guard fails
// closed: if it can't read the flags or a flagged file, the call is stopped too.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { appError } = require('../storage/atomic.cjs');
const { follow } = require('./markFollows.cjs');

const N = 8;
/** The purpose of every call that carries imported book text (Voice Lab): never allowed to reach Claude. */
const VOICE_LAB = 'voice-lab';
const STORE = 'inkwright/mature.json';
const LEVELS = ['none', 'violence', 'sexual'];

/** @typedef {{ version: 1, files: Record<string, 'none' | 'violence' | 'sexual'>, explicit: string[] }} MatureFile */

/** Words of a text, normalised so formatting, case and punctuation don't hide a match. @param {string} text */
function words(text) {
  return String(text || '').normalize('NFKC').toLowerCase().replace(/['’]/g, '').match(/[\p{L}\p{N}]+/gu) || [];
}

/** The 8-word fingerprints of a text (short hashes; the text itself is never stored). @param {string} text */
function fingerprints(text) {
  const w = words(text);
  /** @type {Set<string>} */
  const out = new Set();
  for (let i = 0; i + N <= w.length; i++) out.add(crypto.createHash('sha256').update(w.slice(i, i + N).join(' ')).digest('hex').slice(0, 20));
  return out;
}

/** The marks as they are written down. @param {any} novel @returns {MatureFile} */
function stored(novel) {
  const damaged = () => appError('CLAUDE_BLOCKED', 'The list of explicit chapters (.margin/inkwright/mature.json) is damaged and has no backup, so nothing is sent to Claude and explicit chapters are not exported. A copy was kept next to it as mature.json.corrupt-…: restore it, or delete that copy and mark your explicit chapters again.');
  const m = novel.load(STORE, null, () => { throw damaged(); });
  if (m == null) {
    // Missing list: fine for a new novel, but if a damaged copy sits next to it, the flags were lost (fail closed).
    /** @type {string[]} */
    let names = [];
    try { names = fs.readdirSync(path.join(novel.dir, path.dirname(STORE))); } catch { /* no folder yet: nothing was ever flagged */ }
    if (names.some(n => n.startsWith(`${path.basename(STORE)}.corrupt-`))) throw damaged();
    return { version: 1, files: {}, explicit: [] };
  }
  if (typeof m !== 'object' || typeof m.files !== 'object' || !Array.isArray(m.explicit ?? [])) {
    throw appError('CLAUDE_BLOCKED', 'The list of explicit chapters (.margin/inkwright/mature.json) is damaged, so nothing is sent to Claude until it is fixed.');
  }
  return { version: 1, files: { ...m.files }, explicit: [...(m.explicit || [])] };
}

/** The marks, with those of chapters that came back from "Deleted" or were renamed outside: these are written down when they are found (ADR 167). @param {any} novel @returns {MatureFile} */
function load(novel) {
  const m = stored(novel), found = /** @type {MatureFile['files']} */ (follow(novel, m.files, words));
  if (!Object.keys(found).length) return m;
  Object.assign(m.files, found);
  try { novel.store(STORE, m); } catch (e) { console.warn('[inkwright] the explicit marks were not saved:', e instanceof Error ? e.message : e); }   // they still count, and are found again next time
  return m;
}

/** @param {any} novel @param {string} rel @param {'none' | 'violence' | 'sexual'} level */
function setLevel(novel, rel, level) {
  if (!LEVELS.includes(level)) throw new Error(`Unknown content level: ${level}`);
  const m = load(novel);
  if (level === 'none') {
    delete m.files[rel];
    if (follow(novel, m.files, words)[rel]) m.files[rel] = 'none';   // the author's word: its marked twin must not bring the mark back
  } else {
    // One click marks one chapter: those that are already here without a mark stay as the author left them.
    m.files[rel] = level;
    for (const twin of Object.keys(follow(novel, m.files, words))) m.files[twin] = 'none';
  }
  novel.store(STORE, m);
  return load(novel).files;   // also makes sure that History has the text a mark belongs to
}

/** The files marked explicit, for prompts made of notes about chapters. A damaged list stops the call, as everywhere. @param {any} novel @returns {Set<string>} */
const explicitPaths = novel => new Set(Object.entries(load(novel).files).filter(([, v]) => v === 'sexual').map(([p]) => p));

/** Remembers text the local writer produced with the explicit template (fingerprints only). @param {any} novel @param {string} text */
function registerExplicit(novel, text) {
  const m = load(novel);
  const set = new Set(m.explicit);
  for (const f of fingerprints(text)) set.add(f);
  m.explicit = [...set];
  novel.store(STORE, m);
}

class Firewall {
  /** @param {{ flagged?: { path: string, texts: string[] }[], explicit?: string[] }} [o] */
  constructor({ flagged = [], explicit = [] } = {}) {
    /** @type {Map<string, string>} fingerprint -> where it came from */
    this.prints = new Map();
    this.paths = new Set(flagged.map(f => f.path));
    for (const f of flagged) for (const t of f.texts) for (const p of fingerprints(t)) this.prints.set(p, f.path);
    for (const p of explicit) if (!this.prints.has(p)) this.prints.set(p, '');
  }

  /** Builds the firewall for an open novel: every flagged file's current text and all its History versions. */
  static forNovel(/** @type {any} */ novel) {
    const m = load(novel);
    const flaggedPaths = Object.entries(m.files).filter(([, v]) => v === 'sexual').map(([p]) => p);
    const versions = flaggedPaths.length ? novel.versions() : [];
    const flagged = flaggedPaths.map(p => {
      /** @type {string[]} */
      const texts = [];
      if (novel.exists(p)) texts.push(novel.read(p));
      for (const v of versions) if (v.path === p) texts.push(...novel.history.textsEver(v.id));
      return { path: p, texts };
    });
    return new Firewall({ flagged, explicit: m.explicit });
  }

  get active() { return this.prints.size > 0 || this.paths.size > 0; }

  /** The flagged file a text overlaps with ('' for a registered explicit output), or null. @param {string} text */
  match(text) {
    for (const p of fingerprints(text)) if (this.prints.has(p)) return this.prints.get(p) ?? '';
    return null;
  }

  /**
   * Throws CLAUDE_BLOCKED if the payload may not go to Claude.
   * @param {{ purpose?: string, sceneIds?: string[], text: string }} payload
   */
  check({ purpose, sceneIds = [], text }) {
    if (!purpose) throw appError('CLAUDE_BLOCKED', 'Internal error: a Claude call without a declared purpose was stopped (claudeGuard).');
    // Voice Lab (ADR 060): imported books stay on this PC; only scores and the author's own text may go to Claude
    if (purpose === VOICE_LAB) throw appError('CLAUDE_BLOCKED', 'Stopped before anything was sent to Claude: text from books imported into the Voice Lab stays on this PC. The Voice Lab uses your local model for it.');
    const named = sceneIds.find(s => this.paths.has(s));
    const hit = named ?? this.match(text);
    if (hit == null) return;
    const what = hit ? `“${path.posix.basename(hit).replace(/\.md$/i, '')}”, which is marked as explicit` : 'explicit text written by the local model';
    throw appError('CLAUDE_BLOCKED', `Stopped before anything was sent to Claude: this step includes text from ${what}. Explicit chapters stay on this PC; use the local model for this step (Settings › AI), or unmark the chapter if it isn't explicit.`);
  }

  /**
   * Deny rules for Claude's file tools, relative to the novel folder (the run's working directory): the flagged
   * files, and every folder that keeps copies of chapter text. Read rules also block Edit and Write.
   */
  denyRules() {
    if (!this.active) return [];
    const esc = (/** @type {string} */ p) => p.replace(/[\\*?[\]!#]/g, c => `\\${c}`);
    return [...[...this.paths].map(p => `Read(./${esc(p)})`),
      'Read(./.margin/history/**)', 'Read(./.margin/drafts/**)', 'Read(./.margin/autosave/**)', 'Read(./.margin/conflicts/**)',
      'Read(./.margin/inkwright/**)'];
  }

  /** True if a file path used by a Claude tool is flagged (relative to the novel root, any slash style). @param {string} root @param {string} file */
  touches(root, file) {
    if (!file || !this.paths.size) return false;
    const rel = path.relative(root, path.resolve(root, file)).split(path.sep).join('/');
    return this.paths.has(rel) || [...this.paths].some(p => p.toLowerCase() === rel.toLowerCase());
  }
}

const EMPTY = new Firewall();

// The firewall for whatever novel is open. main.cjs sets this; if building it fails, every call is stopped.
/** @type {() => Firewall} */
let source = () => EMPTY;
/** @param {() => Firewall} fn */
function setSource(fn) { source = fn; }
function current() {
  try { return source(); } catch (e) {
    if (e && typeof e === 'object' && 'code' in e && e.code === 'CLAUDE_BLOCKED') throw e;
    throw appError('CLAUDE_BLOCKED', `Couldn't check this step for explicit chapters (${e instanceof Error ? e.message : String(e)}), so nothing was sent to Claude.`, { cause: e });
  }
}

module.exports = { VOICE_LAB, Firewall, fingerprints, words, load, setLevel, registerExplicit, explicitPaths, setSource, current, STORE, LEVELS };
