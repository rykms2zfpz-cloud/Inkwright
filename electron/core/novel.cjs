// One novel = one folder of Markdown files the author owns, plus a hidden `.margin` folder with Inkwright's data.
// The layout and file formats match Margin (the Mac app), so the same novel opens on both.
const fs = require('fs');
const path = require('path');
const { fits, filled } = require('./shapes.cjs');
const crypto = require('crypto');
const { sha, stamp, appError, renameWithRetry, atomicWrite, writeAhead, readText, storeJSON, jsonFiles, readJSON } = require('../storage/atomic.cjs');
const { History, deviceId, writeReadme } = require('../storage/history.cjs');

const MD = /\.(md|markdown)$/i;
const SKIP_DIRS = new Set(['.margin', '.git', 'node_modules', '.obsidian', '.trash']);
// Notes Inkwright writes for Obsidian (ADR 031): visible to the author, never chapters or reference material.
const VAULT_DIR = 'Story Notes';

/** @param {unknown} s */
const words = s => (String(s).match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
const uuid = () => crypto.randomUUID().toUpperCase();

const RESERVED = /^(con|prn|aux|nul|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3])(\.|$)/i;
const ISO_FRACTION = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})\.\d+Z$/;
/** JSON.stringify replacer: ISO dates without fractional seconds (Dates arrive here already as strings). */
/** @param {string} _key @param {unknown} v */
const marginDates = (_key, v) => (typeof v === 'string' && ISO_FRACTION.test(v) ? v.replace(ISO_FRACTION, '$1Z') : v);

/** A file name that is valid on Windows and macOS: no forbidden or control characters, no trailing dots/spaces,
 *  no reserved device names (CON, NUL, COM1…), NFC-normalised so Mac and Windows agree, at most 90 characters. */
/** @param {unknown} s */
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

/** Natural sort so "Chapter 10" comes after "Chapter 9". */
/** @param {string} a @param {string} b */
function natural(a, b) { return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }); }

/** Text as the rest of Inkwright expects it: no Windows line endings, no byte order mark. A file from Notepad or Word has them, and
 *  patterns that look for an empty line would miss it. The file itself changes only when the page is saved. @param {string} t */
const unix = t => (t.charCodeAt(0) === 0xFEFF || t.includes('\r') ? t.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') : t);

class Novel {
  /** @param {string} root @param {{ device?: string }} [opts] */
  constructor(root, { device = Novel.device } = {}) {
    this.root = path.resolve(root);
    this.dir = path.join(this.root, '.margin');
    this.device = device;
    this.history = new History(this.dir, device);
    this.legacyChecked = false;
    /** What was worked out from each file, see `once`. @type {Map<string, { file: string, kinds: Map<string, { key: string, value: any }> }>} */
    this.worked = new Map();
  }

  /** Inkwright-only data (HANDOFF Part 0.3: .margin/inkwright/), here the rolling backups of .margin JSON files. */
  get backupDir() { return path.join(this.dir, 'inkwright', 'backup'); }

  // ---------- paths & files ----------
  /** @param {string} rel */
  abs(rel) {
    const p = path.resolve(this.root, rel);
    if (p !== this.root && !p.startsWith(this.root + path.sep)) throw new Error('Path outside the novel folder: ' + rel);
    return p;
  }
  /** @param {string} abs */
  rel(abs) { return path.relative(this.root, abs).split(path.sep).join('/'); }
  /** @param {string} rel */
  exists(rel) { try { return fs.existsSync(this.abs(rel)); } catch { return false; } }
  /** A missing file reads as ''. A file that exists but can't be read (cloud file offline, locked) throws
   *  FS_UNREADABLE instead: showing it as empty would let the next save overwrite the chapter. */
  /** @param {string} rel */
  read(rel) { return unix(readText(this.abs(rel)) ?? ''); }
  /** @param {string} rel @param {string} text */
  writeRaw(rel, text) { this.worked.delete(rel); atomicWrite(this.abs(rel), text); }

  /**
   * The title and length of a page, counted again only when its file changed (size or time; ADR 127). For showing, not for
   * decisions about the text: read the text for those. `words` leaves the first heading out, `allWords` counts everything.
   */
  /** @param {string} rel */
  facts(rel) { return this.once(rel, 'facts', '', text => {
    const md = require('./md.cjs'), seen = md.visible(text);   // comments for the author are no words of the book
    const facts = { title: md.titleOf(text, ''), words: words(seen.replace(/^#.*$/m, '')), allWords: words(seen) };
    return facts;
  }); }

  /**
   * Something worked out from a file's text, kept until the file changes (size or time): a long novel has hundreds of chapters, and
   * several pages need the same from all of them. `key`: what else it depends on, such as the names it looks for; only the newest is kept.
   * @template T @param {string} rel @param {string} what @param {string} key @param {(text: string) => T} make @returns {T}
   */
  once(rel, what, key, make) {
    let file = '';
    try { const s = fs.statSync(this.abs(rel)); file = `${s.size}:${s.mtimeMs}`; } catch { /* missing or not reachable: reading it says which */ }
    let mine = this.worked.get(rel);
    if (!mine || !file || mine.file !== file) this.worked.set(rel, mine = { file, kinds: new Map() });
    const have = mine.kinds.get(what);
    if (have?.key === key) return have.value;
    const value = make(this.read(rel));
    mine.kinds.set(what, { key, value });
    return value;
  }

  /** JSON from disk is untyped: callers check the shape they use.
   * @param {string} name @param {unknown} fallback @param {() => unknown} [onCorrupt] @returns {any} */
  load(name, fallback, onCorrupt) { return filled(name, readJSON(path.join(this.dir, name), fallback, { backupDir: this.backupDir, check: (/** @type {unknown} */ v) => fits(name, v), ...(onCorrupt ? { onCorrupt } : {}) })); }
  // Margin decodes .margin JSON with Swift's ISO-8601 strategy, which rejects fractional seconds: one
  // "2026-12-05T20:01:37.123Z" makes the whole file unreadable for Margin. Shared files get whole seconds.
  /** @param {string} name @param {unknown} value */
  store(name, value) { storeJSON(path.join(this.dir, name), JSON.parse(JSON.stringify(value, marginDates)), this.backupDir); }
  /** What `store` would write. @param {string} name @param {unknown} value */
  storedFiles(name, value) { return jsonFiles(path.join(this.dir, name), JSON.parse(JSON.stringify(value, marginDates)), this.backupDir); }
  /** @param {string} name */
  readData(name) { return unix(readText(path.join(this.dir, name)) ?? ''); }
  /** @param {string} name @param {string} text */
  writeData(name, text) { atomicWrite(path.join(this.dir, name), text); }

  ensure() {
    fs.mkdirSync(this.dir, { recursive: true });
    writeReadme(this.dir);
    if (!fs.existsSync(path.join(this.dir, 'README.md'))) {
      this.writeData('README.md', '# .margin\n\nData for Inkwright (Windows) and Margin (Mac): planning session, roadmap, notes, history, voice profiles. Everything is plain JSON or Markdown. The chapters themselves stay ordinary Markdown files in the novel folder.\n');
    }
  }

  get settings() {
    return { chapterMin: 2500, chapterMax: 3500, sentenceMin: 10, sentenceMax: 16, oneLinerMin: 30, oneLinerMax: 45, ...this.load('settings.json', {}) };
  }
  /** @param {Record<string, unknown>} patch */
  saveSettings(patch) { this.store('settings.json', { ...this.load('settings.json', {}), ...patch }); }

  /** Every Markdown file, relative paths. */
  allMarkdown() {
    /** @type {string[]} */
    const out = [];
    /** @param {string} d */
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
    /** @type {Record<string, number>} */
    const counts = {};
    for (const f of this.allMarkdown()) {
      const d = path.posix.dirname(f);
      if (d === '.' || /^(Reference Material|Proofreading|Upload|Wiki|Story Notes)/i.test(d)) continue;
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
    return this.allMarkdown().filter(f => path.posix.dirname(f) !== folder && !f.startsWith(`${VAULT_DIR}/`)).map(p => ({ path: p, name: path.posix.basename(p).replace(MD, '') }));
  }

  title() {
    const setup = this.load('setup.json', null);
    // a novel without a plan (an opened folder) keeps a title the author gave it in Inkwright's own file
    return setup?.title || this.load('inkwright/novel.json', null)?.title || path.basename(this.root);
  }

  // ---------- history (v2, shared with Margin; see electron/storage/history.cjs and ADR 003) ----------
  /** Every version, oldest first. The first call per open novel also imports any steps still in the old (v1) format. */
  versions() {
    if (!this.legacyChecked) {
      this.legacyChecked = true;
      const r = this.history.importLegacy();
      if (r.missing) console.warn(`[inkwright] ${r.missing} old history step(s) had no version file and were skipped`);
    }
    return this.history.versions();
  }

  /** @param {string} rel @param {string} text @param {string} kind @param {string} summary @param {number[]} [delta] @param {boolean} [force] */
  record(rel, text, kind, summary, delta, force = false) {
    const added = delta?.[0] ?? 0, removed = delta?.[1] ?? 0;
    const last = [...this.versions()].reverse().find(v => v.path === rel);
    if (!force && last && last.hash === sha(text)) return;
    // Autosaves within ten minutes of the last autosave update that step instead of adding a new one. Not when words go:
    // many at once, or many bit by bit, or by an AI rewrite. The step before then keeps them.
    const apart = this.apart === rel || removed >= 40 || (removed > 0 && (last?.wordsRemoved ?? 0) + removed > 150);
    if (kind === 'edit') this.apart = '';
    if (kind === 'edit' && !apart && last && last.kind === 'edit' && last.summary === 'Edited in Inkwright' && Date.now() - Date.parse(last.date) < 600000) {
      this.history.add({ id: last.id, date: last.date, path: rel, text, kind, summary, wordsAdded: last.wordsAdded + added, wordsRemoved: last.wordsRemoved + removed });
      return;
    }
    this.history.add({ path: rel, text, kind, summary, wordsAdded: added, wordsRemoved: removed });
  }

  /** The next save of this page gets a step of its own in History (the text before it stays). @param {string} rel */
  newStep(rel) { this.apart = rel; }

  /** @param {import('../storage/history.cjs').Version} v */
  versionText(v) { return this.history.text(v); }

  /** An old version, ready to be put back; never one whose text is missing. @param {string} id @returns {{ path: string, text: string, date: string }} */
  restorable(id) {
    const v = this.versions().find(x => x.id === id), text = v ? this.versionText(v) : null;
    if (!v) throw new Error('Version not found.');
    if (text === null) throw new Error('The text of this version is missing on the disk, so it can’t be put back. If the novel is in OneDrive, Dropbox or iCloud, make sure its files are downloaded. Nothing was changed.');
    return { path: v.path, text, date: v.date };
  }

  /**
   * Writes a manuscript file and records the change as a history step (the first version of a file is kept forever).
   * With `baseHash` (the hash of the text the editor loaded) the write never overwrites a change made elsewhere
   * (Margin, sync, the agent): the other version is recorded, the author's text is kept in History as a "conflict"
   * step, and an FS_CONFLICT error tells the editor to show the file as it is now. When both sides changed different
   * paragraphs, the merged text is saved instead and FS_MERGED says so (ADR 041).
   */
  /** @param {string} rel @param {string} text */
  write(rel, text, kind = 'edit', summary = 'Edited in Inkwright', /** @type {{ baseHash?: string, provenance?: { model?: string, kind?: any } }} */ { baseHash, provenance } = {}) {
    this.ensure();
    const before = this.exists(rel) ? this.read(rel) : null;
    if (before === text) return false;
    if (baseHash && before !== null && sha(before) !== baseHash) {
      this.adoptExternal(rel);
      this.record(rel, text, 'conflict', 'Your edits — kept aside because the file was also changed outside Inkwright', wordDelta(before, text), true);
      // Three-way merge (ADR 041): with the loaded version in History, paragraphs only one side changed merge by themselves.
      /** @type {{ state: string, conflicts: number } | null} */
      let m = null;
      try { m = require('./merge3.cjs').onConflict(this, rel, baseHash, text, before); } catch (e) { console.warn('[inkwright] merge failed:', /** @type {any} */ (e)?.message || e); }
      if (m?.state === 'merged') throw appError('FS_MERGED', 'This chapter was also changed outside Inkwright (Margin, sync or the Claude agent) while you were editing. Your edits and the other changes touched different paragraphs, so Inkwright merged them. Both versions are in History.');
      if (m?.state === 'conflict') throw appError('FS_CONFLICT', `This chapter was also changed outside Inkwright (Margin, sync or the Claude agent) while you were editing, and ${m.conflicts === 1 ? 'one paragraph was' : `${m.conflicts} paragraphs were`} changed on both sides. The editor shows the other version for now; open History › Merge to combine both. Your version is safe in History (marked “Conflict”).`);
      throw appError('FS_CONFLICT', 'This chapter was changed outside Inkwright (Margin, sync or the Claude agent) while you were editing. Your version is safe in History (marked “Conflict”); the editor now shows the other version.');
    }
    if (before !== null) {
      // The text that is about to be replaced must be in History: it isn't when the file was changed while Inkwright was closed.
      const had = this.versions().filter(v => v.path === rel), hash = sha(before);
      if (!had.length) this.record(rel, before, 'baseline', 'First version Inkwright saw');
      else if (!had.some(v => v.hash === hash)) this.adoptExternal(rel);
    }
    this.writeRaw(rel, text);
    this.record(rel, text, kind, summary, wordDelta(before || '', text));
    require('./provenance.cjs').track(this, rel, before, text, kind, provenance);   // never throws
    return true;
  }

  /**
   * `write` for the editor: everything else goes on while the disk works (ADR 176). What is decided and in which order is `write`'s own
   * doing, in one go at the end, with the files as they are then. @param {string} rel @param {string} text @param {string} kind
   * @param {{ baseHash?: string }} opts @param {() => void} [starting] right before the page changes @returns {Promise<boolean>}
   */
  writeLater(rel, text, kind, opts, starting) {
    return writeAhead(this.filesOf(rel, text, kind), () => { starting?.(); return this.write(rel, text, kind, undefined, opts); });
  }
  /** What `write` will probably put on the disk. @param {string} rel @param {string} text @param {string} kind @returns {[string, string | Buffer][]} */
  filesOf(rel, text, kind) {
    try {
      const before = this.exists(rel) ? this.read(rel) : null, p = require('./provenance.cjs');
      if (before === text) return [];
      const to = p.next(this, rel, before, text, kind, undefined);
      return [[this.abs(rel), text], ...this.history.objectFile(text), ...(to ? this.storedFiles(p.STORE, to.store) : [])];
    } catch { return []; /* `write` comes to the same point and says what is wrong */ }
  }

  /** Files changed outside Inkwright (by Claude, by hand, by sync) get a history step too. */
  /** @param {string} rel */
  adoptExternal(rel, summary = 'Changed outside Inkwright') {
    const text = this.read(rel);
    const last = [...this.versions()].reverse().find(v => v.path === rel);
    if (!last || last.hash !== sha(text)) {
      const prev = last ? this.versionText(last) : '';   // null: the step's text is gone, then nobody knows how many words are new
      this.record(rel, text, last ? 'external' : 'baseline', last ? summary : 'First version Inkwright saw', prev === null ? [0, 0] : wordDelta(prev, text));
      return true;
    }
    return false;
  }

  // ---------- chapters ----------
  /** "Chapter 002 - Title.md", following the existing pattern. */
  /** @param {string} [title] */
  nextChapterPath(title) {
    const ch = this.chapters();
    const lastCh = ch[ch.length - 1];
    const folder = lastCh ? path.posix.dirname(lastCh.path) : this.chapterFolder();
    const last = lastCh ? path.posix.basename(lastCh.path) : 'Chapter 000 - .md';
    const m = last.match(/^(\D*)(\d+)/);
    const digits = m?.[2];
    const width = Math.max(3, digits ? digits.length : 3);
    const n = (digits ? parseInt(digits, 10) : ch.length) + 1;
    const prefix = m && m[1] ? m[1] : 'Chapter ';
    let p = `${folder}/${prefix}${String(n).padStart(width, '0')} - ${safeName(title || 'Untitled')}.md`;
    if (this.exists(p)) p = p.replace(/\.md$/, ` (${stamp()}).md`);
    return p;
  }

  /** The number at the start of a chapter's file name, with what stands between it and the title ("Chapter 1 – ", "01 ").
   *  Without it the file would sort to the end. "1984" and "The 7 Swords" are titles. @param {string} rel @param {string} base */
  numberOf(rel, base) {
    const m = base.match(/^\D*\d+\s*-\s*/) || base.match(/^(?:chapter|kapitel|chap|ch|kap|episode|part|teil)\b\.?\s*\d+(?:\s*[–—.:)]\s*|\s+|$)/i) || base.match(/^\d{1,3}(?:\s*[–—.:)]\s*|$)/) || base.match(/^0\d+\s+/);
    const by = m ? null : base.match(/^(\d{1,3})\s+/);   // "2 Storm": a number when it is the second chapter
    const kept = m?.[0] || (by && this.chapterPaths().indexOf(rel) + 1 === Number(by[1]) ? by[0] : '');
    return /\d$/.test(kept) ? `${kept} - ` : kept;
  }

  /** @param {string} rel @param {string} typed */
  renameChapter(rel, typed) {
    const newTitle = String(typed).replace(/[\r\n\u2028\u2029]+/g, ' ');   // a heading is one line; copied text can bring line breaks nobody sees
    const dir = path.posix.dirname(rel);
    const base = path.posix.basename(rel).replace(MD, '');
    const next = `${dir}/${this.numberOf(rel, base)}${safeName(newTitle)}.md`;
    if (this.exists(next) && next.toLowerCase() !== rel.toLowerCase()) throw new Error('A chapter with that name already exists.');
    const was = this.read(rel), front = was.match(require('./md.cjs').FRONT)?.[0] || '', rest = was.slice(front.length);   // the properties of Obsidian stay on top
    const text = front + (/^\s*#(?:\s|$)/.test(rest) ? rest.replace(/^(\s*)#[^\r\n]*/, (_, space) => `${space}# ${newTitle}`) : `# ${newTitle}\n\n${rest}`);
    // "Wait" → "Wait…" can be the same file name; the heading still changes
    if (next === rel) { if (text !== was) this.write(rel, text, 'rename', `Renamed from “${base}”`); return rel; }
    renameWithRetry(this.abs(rel), this.abs(next));
    this.movePathEverywhere(rel, next);
    this.write(next, text, 'rename', `Renamed from “${base}”`);
    return next;
  }

  /** Never deletes: moves the chapter into Reference Material/Deleted (a second copy with the same name gets a
   *  timestamp instead of overwriting the first). Its history and notes move with it and end in a "delete" step, so
   *  the deleted copy's History panel shows everything and a new chapter with the old name starts clean. The original
   *  is removed last: a crash in between leaves two copies, never none. */
  /** @param {string} rel */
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
  /** @param {string} from @param {string} to @param {{ deleted?: boolean }} [opts] */
  movePathEverywhere(from, to, { deleted = false } = {}) {
    /** @type {(name: string, fn: (v: any) => unknown) => void} */
    const edit = (name, fn) => { const v = this.load(name, null); if (v != null && fn(v) !== false) this.store(name, v); };
    this.history.move(from, to);
    edit('annotations.json', (/** @type {{ path: string }[]} */ list) => { for (const a of list) if (a.path === from) a.path = to; });
    edit('chapter-log.json', (/** @type {{ path: string }[]} */ list) => { for (const e of list) if (e.path === from) e.path = to; });
    // The explicit-content flag must follow the file (a renamed explicit chapter must stay blocked for Claude).
    edit('inkwright/mature.json', m => { if (!m.files?.[from]) return false; m.files[to] = m.files[from]; delete m.files[from]; });
    // Who wrote what (provenance) follows the file too, also into Deleted, so a restored chapter keeps its record.
    edit('inkwright/provenance.json', p => { if (!p.chapters?.[from]) return false; p.chapters[to] = p.chapters[from]; delete p.chapters[from]; });
    // Ticks of the revision passes (ADR 117)
    edit('inkwright/revision.json', s => {
      const lists = Object.values(s.done || {}).filter(d => d?.[from]);
      for (const d of lists) { if (!deleted) d[to] = d[from]; delete d[from]; }
      return lists.length > 0;
    });
    // Who is where, set by hand (ADR 156)
    edit('inkwright/whereabouts.json', w => { if (!w.chapters?.[from]) return false; w.chapters[to] = w.chapters[from]; delete w.chapters[from]; });
    // Talks with a character as of this chapter (ADR 144)
    edit('inkwright/character-talk.json', t => {
      const paths = this.chapterPaths(), at = paths.indexOf(to);
      if (at >= 0 && !paths.includes(from)) paths[at] = from;   // a renamed file has its new name already
      t.talks = Object.fromEntries(Object.entries(require('./talkKeys.cjs').byFile(t.talks || {}, paths)).map(([k, v]) => [k.endsWith(`@${from}`) ? `${k.slice(0, k.indexOf('@'))}@${to}` : k, v]));
    });
    // A merge that waits for the author, the agent's review, and the notes desk's proposals
    edit('inkwright/merges.json', m => { if (!m?.[from]) return false; m[to] = m[from]; delete m[from]; });
    edit('inkwright/chapter-revisions.json', r => { if (!r.chapters?.[from]) return false; r.chapters[to] = r.chapters[from]; delete r.chapters[from]; });
    edit('inkwright/agent-review.json', r => { const mine = (r.changes || []).filter((/** @type {any} */ c) => c.path === from); for (const c of mine) c.path = to; return mine.length > 0; });
    edit('notes-desk.json', d => { const mine = (d.proposals || []).filter((/** @type {any} */ p) => p.file === from); for (const p of mine) p.file = to; return mine.length > 0; });
    this.moveInPictures(from, to);
    edit('author-notes.json', n => { if (!n.chapters?.[from]) return false; n.chapters[to] = n.chapters[from]; delete n.chapters[from]; });
    edit('schedule.json', s => {
      if (!s.posted?.[from]) return false;
      if (!deleted) s.posted[to] = s.posted[from];
      delete s.posted[from];
    });
    // The chapters picked for the book and their pictures: a renamed one must not drop out of it unnoticed.
    edit('book.json', b => {
      const picked = Array.isArray(b.chapters) && b.chapters.includes(from), art = (/** @type {any[]} */ (Array.isArray(b.pictures) ? b.pictures : [])).filter(p => p?.chapter === from);
      for (const p of art) p.chapter = to;
      if (deleted && art.length) b.pictures = b.pictures.filter((/** @type {any} */ p) => !art.includes(p));
      if (!picked) return art.length > 0;
      b.chapters = deleted ? b.chapters.filter((/** @type {string} */ c) => c !== from) : b.chapters.map((/** @type {string} */ c) => (c === from ? to : c));
    });
    edit('roadmap.json', map => {
      // Also into Deleted: only so can "Forget the deleted chapters" tell what came from this one.
      for (const n of map.nodes || []) if (n.chapter === from) n.chapter = to;
      for (const k of ['mapped', 'chapters']) if (map[k]?.[from]) { map[k][to] = map[k][from]; delete map[k][from]; }
    });
  }

  /** The pictures painted from a chapter name it in the file next to them: an explicit chapter's picture must stay one. @param {string} from @param {string} to */
  moveInPictures(from, to) {
    const dir = this.abs('Art');
    /** @type {string[]} */
    let files;
    try { files = /** @type {string[]} */ (fs.readdirSync(dir, { recursive: true })).filter(f => /\.json$/i.test(f)); } catch { return; /* no pictures */ }
    for (const f of files) {
      try {
        const side = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
        if (side?.chapter === from) this.writeRaw(`Art/${f.split(path.sep).join('/')}`, `${JSON.stringify({ ...side, chapter: to }, null, 2)}\n`);
      } catch { /* not a file of ours */ }
    }
  }

  // ---------- posting schedule & goals (same format as Margin) ----------
  schedule() { return { days: [2, 4, 6], perDay: 1, posted: {}, dailyGoal: 1500, ...this.load('schedule.json', {}) }; }
  /** @param {unknown} s */
  saveSchedule(s) { this.store('schedule.json', s); }

  wordsToday() {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    let mine = 0, outside = 0;
    for (const v of this.versions()) {
      if (Date.parse(v.date) < start.getTime()) continue;
      const net = (v.wordsAdded || 0) - (v.wordsRemoved || 0);
      if (v.kind === 'edit') mine += net; else if (v.kind === 'external' || v.kind === 'claude') outside += net;
    }
    return { mine, outside };
  }

  streak() {
    /** @param {string | number} d */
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
/** @param {string} a @param {string} b @returns {[number, number]} */
function wordDelta(a, b) {
  /** @param {string} s */
  const count = s => { /** @type {Map<string, number>} */ const m = new Map(); for (const w of String(s).toLowerCase().split(/\s+/).filter(Boolean)) m.set(w, (m.get(w) || 0) + 1); return m; };
  const A = count(a), B = count(b);
  let added = 0, removed = 0;
  for (const [w, n] of B) added += Math.max(0, n - (A.get(w) || 0));
  for (const [w, n] of A) removed += Math.max(0, n - (B.get(w) || 0));
  return [added, removed];
}

/** @param {string} parent @param {string} title */
function createNovel(parent, title) {
  const root = path.join(parent, safeName(title));
  if (fs.existsSync(root) && fs.readdirSync(root).length) throw new Error('A folder with that name already exists and is not empty.');
  for (const d of ['Chapters', 'Reference Material', 'Proofreading', 'Upload']) fs.mkdirSync(path.join(root, d), { recursive: true });
  const n = new Novel(root);
  n.ensure();
  n.saveSettings({ chapterFolder: 'Chapters' });
  return n;
}

/**
 * Gives a novel a new title (author's list: "Untitled novel" could not be renamed). The title lives in setup.json (or,
 * without a plan, in .margin/inkwright/novel.json). The folder follows only when its name was made from the old title
 * (e.g. "Untitled novel 2"), so a folder the author named themself is never moved, and never onto an existing folder.
 * The caller must close the novel first (lock, watcher). Returns { root, title, folderRenamed }.
 * @param {string} root @param {string} title
 */
function renameNovel(root, title) {
  const t = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!t) throw appError('BAD_TITLE', 'Give the novel a title first.');
  const n = new Novel(root);
  const old = n.title();
  const setup = n.load('setup.json', null);
  if (setup) n.store('setup.json', { ...setup, title: t });
  else n.store('inkwright/novel.json', { ...n.load('inkwright/novel.json', {}), title: t });
  const base = path.basename(root);
  const auto = base === safeName(old) || /^Untitled novel( \d+)?$/.test(base);
  const want = path.join(path.dirname(root), safeName(t) || 'Untitled');
  const same = want.toLowerCase() === path.resolve(root).toLowerCase();
  if (!auto || (same && want === path.resolve(root))) return { root, title: t, folderRenamed: false };
  if (!same && fs.existsSync(want)) return { root, title: t, folderRenamed: false };
  try { renameWithRetry(root, want); } catch { return { root, title: t, folderRenamed: false }; }   // locked (OneDrive, antivirus): the title alone is enough
  return { root: want, title: t, folderRenamed: true };
}

/** This app on this computer, for history logs and locks (see electron/storage/history.cjs). */
Novel.device = deviceId('inkwright');

module.exports = { Novel, createNovel, renameNovel, sha, words, safeName, wordDelta, natural, uuid, atomicWrite, readJSON, renameWithRetry, stamp, VAULT_DIR };
