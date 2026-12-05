// One novel = one folder of Markdown files the author owns, plus a hidden `.margin` folder with Inkwright's data.
// The layout and file formats match Margin (the Mac app), so the same novel opens on both.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MD = /\.(md|markdown)$/i;
const SKIP_DIRS = new Set(['.margin', '.git', 'node_modules', '.obsidian', '.trash']);

const sha = s => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');
const words = s => (String(s).match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
const uuid = () => crypto.randomUUID().toUpperCase();

function stamp(d = new Date()) {
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${p(d.getMilliseconds(), 3)}`;
}

const RESERVED = /^(con|prn|aux|nul|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3])(\.|$)/i;

/** A file name that is valid on Windows and macOS: no forbidden or control characters, no trailing dots/spaces,
 *  no reserved device names (CON, NUL, COM1…), NFC-normalised so Mac and Windows agree, at most 90 characters. */
function safeName(s) {
  let n = String(s || '').normalize('NFC')
    // eslint-disable-next-line no-control-regex -- control characters are invalid in Windows file names
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90)
    .replace(/[. ]+$/, '');
  if (!n) return 'Untitled';
  if (RESERVED.test(n)) n = '_' + n;
  return n;
}

// ---------- crash-safe file writing ----------
// Windows Defender, the search indexer, OneDrive or another editor can hold a file for a moment, so a rename over it
// fails with EPERM/EBUSY/EACCES. We retry with backoff (about 2 s in total) instead of failing on the first try.
const RETRY_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const sleepSync = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function renameWithRetry(from, to, tries = 10) {
  let wait = 20;
  for (let i = 0; ; i++) {
    try { return fs.renameSync(from, to); }
    catch (e) {
      if (!RETRY_CODES.has(e.code) || i >= tries - 1) throw e;
      sleepSync(wait);
      wait = Math.min(wait * 1.6, 400);
    }
  }
}

/** Atomic write: temp file in the same folder → fsync → rename over the target (with retry).
 *  If the target stays locked, the original is left untouched, the new text is kept next to it as
 *  `<file>.recovered-<stamp>` and a clear error is thrown. Never truncates the original in place. */
function atomicWrite(p, text) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.${crypto.randomBytes(4).toString('hex')}.inkwright-tmp`;
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, text, null, 'utf8'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  try { renameWithRetry(tmp, p); }
  catch (e) {
    const rescue = `${p}.recovered-${stamp()}`;
    try { fs.writeFileSync(rescue, text, 'utf8'); } catch { /* best effort: the error below still reports the problem */ }
    try { fs.unlinkSync(tmp); } catch { /* already gone */ }
    const err = new Error(`“${path.basename(p)}” is locked by another program (antivirus, OneDrive or another editor), so it was not changed. Your new text was saved next to it as “${path.basename(rescue)}”. (${e.code || e.message})`);
    err.code = 'FS_LOCKED'; err.cause = e; err.recovered = rescue;
    throw err;
  }
}

/** Reads JSON. Missing file → fallback. Damaged file → moved aside as `<file>.corrupt-<stamp>` (kept for inspection) → fallback.
 *  The `onCorrupt` callback lets callers rebuild data instead of starting empty. */
function readJSON(p, fallback, onCorrupt) {
  let raw;
  try { raw = fs.readFileSync(p, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
  try { return JSON.parse(raw); }
  catch {
    const bad = `${p}.corrupt-${stamp()}`;
    try { renameWithRetry(p, bad); } catch { try { fs.copyFileSync(p, bad); } catch { /* nothing more we can do */ } }
    console.warn(`[inkwright] damaged JSON moved aside: ${bad}`);
    return onCorrupt ? onCorrupt() : fallback;
  }
}

/** Natural sort so "Chapter 10" comes after "Chapter 9". */
function natural(a, b) { return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }); }

class Novel {
  constructor(root) {
    this.root = path.resolve(root);
    this.dir = path.join(this.root, '.margin');
  }

  // ---------- paths & files ----------
  abs(rel) {
    const p = path.resolve(this.root, rel);
    if (p !== this.root && !p.startsWith(this.root + path.sep)) throw new Error('Path outside the novel folder: ' + rel);
    return p;
  }
  rel(abs) { return path.relative(this.root, abs).split(path.sep).join('/'); }
  exists(rel) { try { return fs.existsSync(this.abs(rel)); } catch { return false; } }
  read(rel) { try { return fs.readFileSync(this.abs(rel), 'utf8'); } catch { return ''; } }
  writeRaw(rel, text) { atomicWrite(this.abs(rel), text); }

  load(name, fallback, onCorrupt) { return readJSON(path.join(this.dir, name), fallback, onCorrupt); }
  store(name, value) { atomicWrite(path.join(this.dir, name), JSON.stringify(value, null, 2)); }
  readData(name) { try { return fs.readFileSync(path.join(this.dir, name), 'utf8'); } catch { return ''; } }
  writeData(name, text) { atomicWrite(path.join(this.dir, name), text); }

  ensure() {
    fs.mkdirSync(this.dir, { recursive: true });
    if (!fs.existsSync(path.join(this.dir, 'README.md'))) {
      this.writeData('README.md', '# .margin\n\nData for Inkwright (Windows) and Margin (Mac): planning session, roadmap, notes, history, voice profiles. Everything is plain JSON or Markdown. The chapters themselves stay ordinary Markdown files in the novel folder.\n');
    }
  }

  get settings() {
    return { chapterMin: 2500, chapterMax: 3500, sentenceMin: 10, sentenceMax: 16, oneLinerMin: 30, oneLinerMax: 45, ...this.load('settings.json', {}) };
  }
  saveSettings(patch) { this.store('settings.json', { ...this.load('settings.json', {}), ...patch }); }

  /** Every Markdown file, relative paths. */
  allMarkdown() {
    const out = [];
    const walk = d => {
      let entries;
      try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) walk(path.join(d, e.name)); }
        else if (MD.test(e.name)) out.push(this.rel(path.join(d, e.name)));
      }
    };
    walk(this.root);
    return out.sort(natural);
  }

  /** The chapter folder: from settings, else the folder with the most Markdown files, else "Chapters". */
  chapterFolder() {
    const s = this.load('settings.json', {});
    if (s.chapterFolder) return s.chapterFolder;
    const counts = {};
    for (const f of this.allMarkdown()) {
      const d = path.posix.dirname(f);
      if (d === '.' || /^(Reference Material|Proofreading|Upload|Wiki)/i.test(d)) continue;
      counts[d] = (counts[d] || 0) + 1;
    }
    const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    return best ? best[0] : 'Chapters';
  }

  chapters() {
    const folder = this.chapterFolder();
    return this.allMarkdown().filter(f => path.posix.dirname(f) === folder).map(p => ({ path: p, name: path.posix.basename(p).replace(MD, '') }));
  }
  chapterPaths() { return this.chapters().map(c => c.path); }

  references() {
    const folder = this.chapterFolder();
    return this.allMarkdown().filter(f => path.posix.dirname(f) !== folder).map(p => ({ path: p, name: path.posix.basename(p).replace(MD, '') }));
  }

  title() {
    const setup = this.load('setup.json', null);
    return setup?.title || path.basename(this.root);
  }

  // ---------- history ----------
  versions() { return this.load('history/index.json', null, () => this.rebuildHistoryIndex()) || this.rebuildHistoryIndex(); }

  /** Recreates history/index.json from the version files on disk (used when the index is missing or damaged). */
  rebuildHistoryIndex() {
    const root = path.join(this.dir, 'history');
    const out = [];
    let dirs;
    try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()); } catch { return []; }
    for (const d of dirs) {
      for (const f of fs.readdirSync(path.join(root, d.name)).sort()) {
        const m = f.match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(\d{3})-([a-z]+)\.md$/);
        if (!m) continue;
        const date = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], +m[7]);
        const text = fs.readFileSync(path.join(root, d.name, f), 'utf8');
        out.push({ id: uuid(), path: d.name.replace(/__/g, '/'), date: date.toISOString(), kind: m[8], summary: 'Recovered after a damaged history index',
          file: `${d.name}/${f}`, hash: sha(text), wordsAdded: 0, wordsRemoved: 0 });
      }
    }
    out.sort((a, b) => a.date.localeCompare(b.date));
    if (out.length) this.saveVersions(out);
    return out;
  }
  saveVersions(v) { this.store('history/index.json', v); }

  record(rel, text, kind, summary, delta, force = false) {
    const versions = this.versions();
    const [added, removed] = delta || [0, 0];
    const last = [...versions].reverse().find(v => v.path === rel);
    if (!force && last && last.hash === sha(text)) return;
    // Autosaves within ten minutes of the last autosave update that step instead of adding a new one.
    if (kind === 'edit' && last && last.kind === 'edit' && last.summary === 'Edited in Inkwright' && Date.now() - Date.parse(last.date) < 600000) {
      atomicWrite(path.join(this.dir, 'history', last.file), text);
      last.hash = sha(text); last.wordsAdded += added; last.wordsRemoved += removed;
      return this.saveVersions(versions);
    }
    const file = `${rel.replace(/\//g, '__')}/${stamp()}-${kind}.md`;
    const dest = path.join(this.dir, 'history', file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    atomicWrite(dest, text);
    versions.push({ id: uuid(), path: rel, date: new Date().toISOString(), kind, summary, file, hash: sha(text), wordsAdded: added, wordsRemoved: removed });
    this.saveVersions(versions);
  }

  versionText(v) { try { return fs.readFileSync(path.join(this.dir, 'history', v.file), 'utf8'); } catch { return null; } }

  /** Writes a manuscript file and records the change as a history step (the first version of a file is kept forever). */
  write(rel, text, kind = 'edit', summary = 'Edited in Inkwright') {
    this.ensure();
    const before = this.exists(rel) ? this.read(rel) : null;
    if (before === text) return false;
    if (before !== null && !this.versions().some(v => v.path === rel)) this.record(rel, before, 'baseline', 'First version Inkwright saw');
    this.writeRaw(rel, text);
    this.record(rel, text, kind, summary, wordDelta(before || '', text));
    return true;
  }

  /** Files changed outside Inkwright (by Claude, by hand, by sync) get a history step too. */
  adoptExternal(rel, summary = 'Changed outside Inkwright') {
    const text = this.read(rel);
    const last = [...this.versions()].reverse().find(v => v.path === rel);
    if (!last || last.hash !== sha(text)) {
      const prev = last ? this.versionText(last) || '' : '';
      this.record(rel, text, last ? 'external' : 'baseline', last ? summary : 'First version Inkwright saw', wordDelta(prev, text));
      return true;
    }
    return false;
  }

  // ---------- chapters ----------
  /** "Chapter 002 - Title.md", following the existing pattern. */
  nextChapterPath(title) {
    const ch = this.chapters();
    const folder = ch.length ? path.posix.dirname(ch[ch.length - 1].path) : this.chapterFolder();
    const last = ch.length ? path.posix.basename(ch[ch.length - 1].path) : 'Chapter 000 - .md';
    const m = last.match(/^(\D*)(\d+)/);
    const width = Math.max(3, m ? m[2].length : 3);
    const n = (m ? parseInt(m[2], 10) : ch.length) + 1;
    const prefix = m && m[1] ? m[1] : 'Chapter ';
    let p = `${folder}/${prefix}${String(n).padStart(width, '0')} - ${safeName(title || 'Untitled')}.md`;
    if (this.exists(p)) p = p.replace(/\.md$/, ` (${stamp()}).md`);
    return p;
  }

  renameChapter(rel, newTitle) {
    const dir = path.posix.dirname(rel);
    const base = path.posix.basename(rel).replace(MD, '');
    const m = base.match(/^(\D*\d+\s*-\s*)/);
    const next = `${dir}/${m ? m[1] : ''}${safeName(newTitle)}.md`;
    if (next === rel) return rel;
    if (this.exists(next)) throw new Error('A chapter with that name already exists.');
    let text = this.read(rel);
    text = /^#\s+/m.test(text.split('\n')[0] || '') ? text.replace(/^#\s+.*$/m, `# ${newTitle}`) : `# ${newTitle}\n\n${text}`;
    renameWithRetry(this.abs(rel), this.abs(next));
    this.write(next, text, 'rename', `Renamed from “${base}”`);
    this.movePathEverywhere(rel, next);
    return next;
  }

  /** Never deletes: moves the chapter into Reference Material/Deleted (a second copy with the same name gets a
   *  timestamp instead of overwriting the first). Its history and notes move with it and end in a "delete" step, so
   *  the deleted copy's History panel shows everything and a new chapter with the old name starts clean. The original
   *  is removed last: a crash in between leaves two copies, never none. */
  removeChapter(rel) {
    const base = path.posix.basename(rel).replace(MD, '');
    let dest = `Reference Material/Deleted/${base}.md`;
    if (this.exists(dest)) dest = `Reference Material/Deleted/${base} (deleted ${stamp()}).md`;
    const text = this.read(rel);
    this.writeRaw(dest, text);
    this.movePathEverywhere(rel, dest, { deleted: true });
    this.record(dest, text, 'delete', `Deleted from ${path.posix.dirname(rel)} (was “${base}”)`, [0, words(text)], true);
    fs.unlinkSync(this.abs(rel));
    return dest;
  }

  /** Every .margin store that is keyed by a chapter path follows a rename or delete. Add new path-keyed stores here. */
  movePathEverywhere(from, to, { deleted = false } = {}) {
    const edit = (name, fn) => { const v = this.load(name, null); if (v != null && fn(v) !== false) this.store(name, v); };
    edit('history/index.json', list => { for (const v of list) if (v.path === from) v.path = to; });
    edit('annotations.json', list => { for (const a of list) if (a.path === from) a.path = to; });
    edit('chapter-log.json', list => { for (const e of list) if (e.path === from) e.path = to; });
    edit('author-notes.json', n => { if (!n.chapters?.[from]) return false; n.chapters[to] = n.chapters[from]; delete n.chapters[from]; });
    edit('schedule.json', s => {
      if (!s.posted?.[from]) return false;
      if (!deleted) s.posted[to] = s.posted[from];
      delete s.posted[from];
    });
    edit('roadmap.json', map => {
      for (const n of map.nodes || []) if (n.chapter === from) n.chapter = deleted ? null : to;
      if (map.mapped?.[from]) { if (!deleted) map.mapped[to] = map.mapped[from]; delete map.mapped[from]; }
    });
  }

  // ---------- posting schedule & goals (same format as Margin) ----------
  schedule() { return { days: [2, 4, 6], perDay: 1, posted: {}, dailyGoal: 1500, ...this.load('schedule.json', {}) }; }
  saveSchedule(s) { this.store('schedule.json', s); }

  wordsToday() {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    let mine = 0, outside = 0;
    for (const v of this.versions()) {
      if (Date.parse(v.date) < start) continue;
      const net = (v.wordsAdded || 0) - (v.wordsRemoved || 0);
      if (v.kind === 'edit') mine += net; else if (v.kind === 'external' || v.kind === 'claude') outside += net;
    }
    return { mine, outside };
  }

  streak() {
    const day = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
    const days = new Set(this.versions().filter(v => ['edit', 'external', 'claude'].includes(v.kind) && v.wordsAdded > v.wordsRemoved).map(v => day(v.date)));
    let d = day(Date.now());
    if (!days.has(d)) d -= 86400000;
    let n = 0;
    while (days.has(d)) { n++; d -= 86400000; }
    return n;
  }
}

/** Words added / removed between two texts (multiset difference, cheap and good enough for goals). */
function wordDelta(a, b) {
  const count = s => { const m = new Map(); for (const w of String(s).toLowerCase().split(/\s+/).filter(Boolean)) m.set(w, (m.get(w) || 0) + 1); return m; };
  const A = count(a), B = count(b);
  let added = 0, removed = 0;
  for (const [w, n] of B) added += Math.max(0, n - (A.get(w) || 0));
  for (const [w, n] of A) removed += Math.max(0, n - (B.get(w) || 0));
  return [added, removed];
}

function createNovel(parent, title) {
  const root = path.join(parent, safeName(title));
  if (fs.existsSync(root) && fs.readdirSync(root).length) throw new Error('A folder with that name already exists and is not empty.');
  for (const d of ['Chapters', 'Reference Material', 'Proofreading', 'Upload']) fs.mkdirSync(path.join(root, d), { recursive: true });
  const n = new Novel(root);
  n.ensure();
  n.saveSettings({ chapterFolder: 'Chapters' });
  return n;
}

module.exports = { Novel, createNovel, sha, words, safeName, wordDelta, natural, uuid, atomicWrite, readJSON, renameWithRetry };
