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

function safeName(s) {
  return String(s || '').replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 90) || 'Untitled';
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
  writeRaw(rel, text) {
    const p = this.abs(rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    const tmp = p + '.inkwright-tmp';
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, p);
  }

  load(name, fallback) {
    try { return JSON.parse(fs.readFileSync(path.join(this.dir, name), 'utf8')); } catch { return fallback; }
  }
  store(name, value) {
    const p = path.join(this.dir, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(value, null, 2), 'utf8');
  }
  readData(name) { try { return fs.readFileSync(path.join(this.dir, name), 'utf8'); } catch { return ''; } }
  writeData(name, text) {
    const p = path.join(this.dir, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text, 'utf8');
  }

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
      let entries = [];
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
  versions() { return this.load('history/index.json', []); }
  saveVersions(v) { this.store('history/index.json', v); }

  record(rel, text, kind, summary, delta) {
    const versions = this.versions();
    const [added, removed] = delta || [0, 0];
    const last = [...versions].reverse().find(v => v.path === rel);
    if (last && last.hash === sha(text)) return;
    // Autosaves within ten minutes of the last autosave update that step instead of adding a new one.
    if (kind === 'edit' && last && last.kind === 'edit' && last.summary === 'Edited in Inkwright' && Date.now() - Date.parse(last.date) < 600000) {
      fs.writeFileSync(path.join(this.dir, 'history', last.file), text, 'utf8');
      last.hash = sha(text); last.wordsAdded += added; last.wordsRemoved += removed;
      return this.saveVersions(versions);
    }
    const file = `${rel.replace(/\//g, '__')}/${stamp()}-${kind}.md`;
    const dest = path.join(this.dir, 'history', file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, text, 'utf8');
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
    fs.renameSync(this.abs(rel), this.abs(next));
    this.write(next, text, 'rename', `Renamed from “${base}”`);
    // Everything keyed by path moves along.
    const versions = this.versions().map(v => (v.path === rel ? { ...v, path: next } : v));
    this.saveVersions(versions);
    const sched = this.load('schedule.json', null);
    if (sched?.posted?.[rel]) { sched.posted[next] = sched.posted[rel]; delete sched.posted[rel]; this.store('schedule.json', sched); }
    const map = this.load('roadmap.json', null);
    if (map) {
      for (const n of map.nodes || []) if (n.chapter === rel) n.chapter = next;
      if (map.mapped?.[rel]) { map.mapped[next] = map.mapped[rel]; delete map.mapped[rel]; }
      this.store('roadmap.json', map);
    }
    return next;
  }

  /** Never deletes: moves the chapter into Reference Material/Deleted. */
  removeChapter(rel) {
    const dest = `Reference Material/Deleted/${path.posix.basename(rel)}`;
    this.writeRaw(dest, this.read(rel));
    fs.unlinkSync(this.abs(rel));
    return dest;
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

module.exports = { Novel, createNovel, sha, words, safeName, wordDelta, natural, uuid };
