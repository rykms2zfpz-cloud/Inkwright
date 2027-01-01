// History v2 (ADR 003). Shared with Margin (Mac); the format is described in .margin/history/v2/README.md.
//
//   .margin/history/v2/objects/ab/<sha256>.gz   one gzip file per distinct text (content-addressed, never changed)
//   .margin/history/v2/log/<device>.jsonl       one append-only log per app and computer
//
// Every app/computer appends only to its own log, so Inkwright and Margin (or the PC and the Mac through
// OneDrive/iCloud) never write the same file: no lost steps, no sync conflict copies. Readers merge all logs.
// A log line is an event: {"op":"version",…} adds or updates a step (same id = update, used for autosave
// coalescing); {"op":"move","from","to"} moves the steps of a renamed or deleted file. Events are applied in
// order of "at" (when they were written). Unknown ops and damaged lines are skipped, so a torn last line
// (crash mid-append) costs at most that one step, and a newer app version can add event types.
// Nothing is ever deleted or thinned out (the author's rule: never lose any writing).
const path = require('path');
const os = require('os');
const zlib = require('zlib');
const crypto = require('crypto');
const { z } = require('zod');
const { io } = require('./io.cjs');
const { sha, atomicWrite, appendSafe, readText, readJSON, codeOf } = require('./atomic.cjs');

const HASH = /^[0-9a-f]{64}$/;
const VersionEvent = z.looseObject({
  op: z.literal('version'), at: z.string(), id: z.string().min(1), path: z.string().min(1), date: z.string(),
  kind: z.string(), summary: z.string(), hash: z.string().regex(HASH), wordsAdded: z.number(), wordsRemoved: z.number(),
});
const MoveEvent = z.looseObject({ op: z.literal('move'), at: z.string(), from: z.string().min(1), to: z.string().min(1) });

/**
 * @typedef {{ id: string, path: string, date: string, kind: string, summary: string, hash: string,
 *   wordsAdded: number, wordsRemoved: number }} Version
 * @typedef {z.infer<typeof VersionEvent> | z.infer<typeof MoveEvent>} HistoryEvent
 */

/** A stable id for this app on this computer, e.g. "inkwright-3f2a9c01b7de". The host name is hashed. */
function deviceId(app = 'inkwright') { return `${app}-${sha(os.hostname()).slice(0, 12)}`; }

/** @param {Version} v @returns {Version} */
const copy = v => ({ id: v.id, path: v.path, date: v.date, kind: v.kind, summary: v.summary, hash: v.hash, wordsAdded: v.wordsAdded, wordsRemoved: v.wordsRemoved });

/**
 * Folds the events of all logs into the list of versions (oldest first). Pure, so it can be property-tested.
 * `allHashes`, if given, receives every text a step ever had (autosave coalescing replaces a step's text; the
 * content firewall still needs the earlier ones).
 * @param {{ log: string, events: HistoryEvent[] }[]} logs
 * @param {Map<string, Set<string>>} [allHashes]
 * @returns {Version[]}
 */
function fold(logs, allHashes) {
  /** @type {{ e: HistoryEvent, log: string, i: number }[]} */
  const all = [];
  for (const l of logs) l.events.forEach((e, i) => all.push({ e, log: l.log, i }));
  all.sort((a, b) => (a.e.at < b.e.at ? -1 : a.e.at > b.e.at ? 1 : a.log < b.log ? -1 : a.log > b.log ? 1 : a.i - b.i));
  /** @type {Map<string, Version>} */
  const byId = new Map();
  // The very same event again comes from a log that sync copied (or appended twice), so it counts once. Moves have no id:
  // applied a second time they could carry a step on to the next name.
  /** @type {Set<string>} */
  const seen = new Set();
  for (const { e } of all) {
    const same = JSON.stringify(e);
    if (seen.has(same)) continue;
    seen.add(same);
    if (e.op === 'version') {
      const prev = byId.get(e.id);
      // An update keeps the step's original date (autosave coalescing), everything else comes from the update.
      byId.set(e.id, copy({ ...e, date: prev ? prev.date : e.date }));
      if (allHashes) { const s = allHashes.get(e.id) || new Set(); s.add(e.hash); allHashes.set(e.id, s); }
    } else {
      for (const v of byId.values()) if (v.path === e.from) v.path = e.to;
    }
  }
  return [...byId.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** @param {string} line @returns {HistoryEvent | null} */
function parseLine(line) {
  if (!line.trim()) return null;
  /** @type {unknown} */
  let raw;
  try { raw = JSON.parse(line); } catch { return null; }
  const op = raw && typeof raw === 'object' && 'op' in raw ? raw.op : undefined;
  const r = op === 'version' ? VersionEvent.safeParse(raw) : op === 'move' ? MoveEvent.safeParse(raw) : null;
  return r && r.success ? r.data : null;
}

/**
 * Applies one event to a folded history in memory, when it is certain to come last; false (and nothing changed) otherwise. Gives what
 * `fold` over all events would give (property-tested, ADR 127).
 * @param {{ list: Version[], hashes: Map<string, Set<string>>, last: string }} c @param {HistoryEvent} e
 */
function foldLast(c, e) {
  if (!(e.at > c.last)) return false;   // another computer's clock is ahead, or an old step is imported: the order decides
  if (e.op === 'version') {
    const prev = c.list.find(v => v.id === e.id), newest = c.list.at(-1);
    if (prev) Object.assign(prev, copy({ ...e, date: prev.date }));
    else if (newest && e.date < newest.date) return false;
    else c.list.push(copy(e));
    const s = c.hashes.get(e.id) || new Set(); s.add(e.hash); c.hashes.set(e.id, s);
  } else {
    for (const v of c.list) if (v.path === e.from) v.path = e.to;
  }
  c.last = e.at;
  return true;
}

/** @param {Map<string, string>} a @param {Map<string, string>} b */
const sameState = (a, b) => a.size === b.size && [...a].every(([f, s]) => b.get(f) === s);

/** @param {string} text */
const packed = text => zlib.gzipSync(Buffer.from(text, 'utf8'));

class History {
  /** @param {string} marginDir the novel's .margin folder @param {string} [device] */
  constructor(marginDir, device = deviceId()) {
    this.marginDir = marginDir;
    this.device = device;
    this.root = path.join(marginDir, 'history', 'v2');
    /** @type {{ files: Map<string, string>, list: Version[], hashes: Map<string, Set<string>>, last: string } | null} */
    this.cache = null;
  }

  get logDir() { return path.join(this.root, 'log'); }
  get logPath() { return path.join(this.logDir, `${this.device}.jsonl`); }
  /** @param {string} hash */
  objectPath(hash) { return path.join(this.root, 'objects', hash.slice(0, 2), `${hash}.gz`); }

  /** @returns {string[]} */
  logFiles() {
    try { return /** @type {string[]} */ (io.readdirSync(this.logDir)).filter(f => f.endsWith('.jsonl')).sort(); }
    catch (e) { if (codeOf(e) === 'ENOENT') return []; throw e; }
  }

  /** Size and time of every log file. */
  logState() { return new Map(this.logFiles().map(f => { const s = io.statSync(path.join(this.logDir, f)); return [f, `${s.size}:${s.mtimeMs}`]; })); }

  /** All versions, oldest first. Cached until a log file changes (size or time). @returns {Version[]} */
  versions() {
    const files = this.logState();
    if (this.cache && sameState(this.cache.files, files)) return this.cache.list.map(copy);
    const logs = [...files.keys()].map(f => {
      const text = readText(path.join(this.logDir, f)) || '';
      /** @type {HistoryEvent[]} */
      const events = [];
      for (const line of text.split('\n')) { const e = parseLine(line); if (e) events.push(e); }
      return { log: f, events };
    });
    /** @type {Map<string, Set<string>>} */
    const hashes = new Map();
    const list = fold(logs, hashes);
    let last = '';
    for (const l of logs) for (const e of l.events) if (e.at > last) last = e.at;
    this.cache = { files, list, hashes, last };
    return list.map(copy);
  }

  /** Every text a step ever had, including ones replaced by autosave coalescing (newest last). @param {string} id */
  textsEver(id) {
    this.versions();
    const hashes = this.cache?.hashes.get(id) || new Set();
    return [...hashes].map(hash => this.text({ hash })).filter(t => t !== null);
  }

  /** The text of a version, or null if its object is missing or damaged (checked against the hash). @param {{ hash: string }} v */
  text(v) {
    /** @type {Buffer} */
    let gz;
    try { gz = /** @type {Buffer} */ (io.readFileSync(this.objectPath(v.hash))); }
    catch (e) { if (codeOf(e) === 'ENOENT') return null; throw e; }
    try {
      const text = zlib.gunzipSync(gz).toString('utf8');
      return sha(text) === v.hash ? text : null;
    } catch { return null; }
  }

  /** Stores a text (once per distinct content) and returns its hash. @param {string} text */
  putObject(text) {
    const hash = sha(text);
    const p = this.objectPath(hash);
    if (!io.existsSync(p) || this.text({ hash }) === null) atomicWrite(p, packed(text));
    return hash;
  }

  /** The file putObject would write for a text, or nothing when History has it. @param {string} text @returns {[string, Buffer][]} */
  objectFile(text) { const p = this.objectPath(sha(text)); return io.existsSync(p) ? [] : [[p, packed(text)]]; }

  /** Appends one event to this device's log; makes sure it starts on a fresh line. @param {HistoryEvent} event */
  append(event) {
    // Only a history that is still what the files say may be carried on; a failed write leaves none, so the files are read again.
    const known = this.cache && sameState(this.cache.files, this.logState()) ? this.cache : null;
    this.cache = null;
    io.mkdirSync(this.logDir, { recursive: true });
    const p = this.logPath;
    let prefix = '';
    let size = 0;
    try { size = io.statSync(p).size; } catch (e) { if (codeOf(e) !== 'ENOENT') throw e; }
    if (size > 0) {
      const fd = io.openSync(p, 'r');
      try { const b = Buffer.alloc(1); io.readSync(fd, b, 0, 1, size - 1); if (b[0] !== 0x0a) prefix = '\n'; } finally { io.closeSync(fd); }
    }
    const line = `${prefix}${JSON.stringify(event)}\n`;
    appendSafe(p, line);
    const read = known && parseLine(line), now = known && io.statSync(p);
    if (known && read && now?.size === size + Buffer.byteLength(line) && foldLast(known, read)) {
      known.files.set(path.basename(p), `${now.size}:${now.mtimeMs}`);
      this.cache = known;
    }
  }

  /**
   * Records a step. Pass an existing id to update that step (autosave coalescing).
   * @param {{ id?: string, path: string, text: string, kind: string, summary: string, wordsAdded?: number,
   *   wordsRemoved?: number, date?: string }} s
   * @returns {Version}
   */
  add(s) {
    const hash = this.putObject(s.text);
    const now = new Date().toISOString();
    /** @type {Version} */
    const v = { id: s.id || crypto.randomUUID().toUpperCase(), path: s.path, date: s.date || now, kind: s.kind, summary: s.summary,
      hash, wordsAdded: s.wordsAdded || 0, wordsRemoved: s.wordsRemoved || 0 };
    this.append({ op: 'version', at: now, ...v });
    return v;
  }

  /** Every step of `from` belongs to `to` from now on (rename, or delete = move into Reference Material/Deleted). */
  move(/** @type {string} */ from, /** @type {string} */ to) {
    if (from !== to) this.append({ op: 'move', at: new Date().toISOString(), from, to });
  }

  /**
   * Imports history v1 (.margin/history/index.json + one .md file per version), as written by Inkwright ≤ 0.2 and
   * Margin ≤ 0.7. Safe to run again: steps already imported (same id) are skipped, so edits an old app version
   * still records in v1 are picked up on the next open. The v1 files are never changed or deleted.
   * @returns {{ imported: number, missing: number }}
   */
  importLegacy() {
    const legacyDir = path.join(this.marginDir, 'history');
    const indexPath = path.join(legacyDir, 'index.json');
    if (!io.existsSync(indexPath)) return { imported: 0, missing: 0 };
    const backup = path.join(legacyDir, 'index.v1-backup.json');
    if (!io.existsSync(backup)) { try { io.copyFileSync(indexPath, backup); } catch { /* the import below still reads the original */ } }
    /** @type {unknown} */
    const list = readJSON(indexPath, /** @type {unknown} */ ([]), { check: Array.isArray, onCorrupt: () => rebuildLegacyIndex(legacyDir) });
    const have = new Set(this.versions().map(v => v.id));
    let imported = 0, missing = 0;
    for (const raw of Array.isArray(list) ? list : []) {
      const e = LegacyVersion.safeParse(raw);
      if (!e.success || have.has(e.data.id)) continue;
      const text = readText(path.join(legacyDir, e.data.file));
      if (text === null) { missing++; continue; }
      const hash = this.putObject(text);
      const date = new Date(e.data.date).toISOString();
      // "at" = the step's own time, so later renames (move events) apply to it in the right order.
      this.append({ op: 'version', at: date, id: e.data.id, path: e.data.path, date, kind: e.data.kind, summary: e.data.summary,
        hash, wordsAdded: e.data.wordsAdded ?? 0, wordsRemoved: e.data.wordsRemoved ?? 0 });
      have.add(e.data.id);
      imported++;
    }
    return { imported, missing };
  }
}

const LegacyVersion = z.looseObject({
  id: z.string().min(1), path: z.string().min(1), date: z.union([z.string(), z.number()]), kind: z.string(), summary: z.string(),
  file: z.string().min(1), wordsAdded: z.number().optional(), wordsRemoved: z.number().optional(),
});

/**
 * Rebuilds a v1 index from its version files when index.json is damaged (paths come from the folder names).
 * @param {string} legacyDir
 */
function rebuildLegacyIndex(legacyDir) {
  /** @type {{ id: string, path: string, date: string, kind: string, summary: string, file: string }[]} */
  const out = [];
  /** @type {import('fs').Dirent[]} */
  let dirs;
  try { dirs = /** @type {import('fs').Dirent[]} */ (io.readdirSync(legacyDir, { withFileTypes: true })).filter(d => d.isDirectory() && d.name !== 'v2'); }
  catch { return out; }
  for (const d of dirs) {
    for (const f of /** @type {string[]} */ (io.readdirSync(path.join(legacyDir, d.name))).sort()) {
      const m = f.match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(\d{3})-([a-z]+)\.md$/);
      if (!m) continue;
      const [y, mo, da, h, mi, s, ms] = m.slice(1, 8).map(Number);
      const date = new Date(y ?? 0, (mo ?? 1) - 1, da, h, mi, s, ms);
      out.push({ id: `v1-${d.name}/${f}`, path: d.name.replace(/__/g, '/'), date: date.toISOString(), kind: m[8] ?? 'edit',
        summary: 'Recovered after a damaged history index', file: `${d.name}/${f}` });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

const README = `# History (version 2)

Every saved version of every file in this novel, shared by Inkwright (Windows) and Margin (Mac).

- objects/ab/<sha256>.gz: one gzip file per distinct text; the name is the SHA-256 of the UTF-8 text.
- log/<app>-<computer>.jsonl: one append-only log per app and computer. Each line is one JSON event:
  {"op":"version","at","id","path","date","kind","summary","hash","wordsAdded","wordsRemoved"} adds a step
  (a second line with the same id updates it), {"op":"move","at","from","to"} moves the steps of a renamed or
  deleted file. Apply events in order of "at". Skip lines you can't read and ops you don't know.

Nothing here is ever deleted. The old format (../index.json and the folders next to it) is kept as it was.
`;

/** Writes the format description once, so a person (or another app) can read the history without Inkwright. */
function writeReadme(/** @type {string} */ marginDir) {
  const p = path.join(marginDir, 'history', 'v2', 'README.md');
  if (!io.existsSync(p)) atomicWrite(p, README);
}

module.exports = { History, fold, parseLine, deviceId, rebuildLegacyIndex, writeReadme };
