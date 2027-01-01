// Voice Lab book store (ADR 060, PR C1). Imported books live in `<userData>/voice-lab/books/<sha256>.json`: never in a
// novel folder, never in the repo, never in an export. One file per book, keyed by the hash of the EPUB, so the same
// book imported twice is one book. The list never carries the text; `get` does.
const fs = require('fs');
const path = require('path');
const { storeJSON, readJSON } = require('../storage/atomic.cjs');
const epub = require('./epub.cjs');

const SHA = /^[a-f0-9]{64}$/;
/** @param {string} userData */
const dirOf = userData => path.join(userData, 'voice-lab', 'books');
/** @param {string} userData @param {string} sha */
function fileOf(userData, sha) {
  if (!SHA.test(String(sha))) throw Object.assign(new Error('That is not a Voice Lab book id.'), { code: 'VOICE_ID' });
  return path.join(dirOf(userData), `${sha}.json`);
}

/** What the list shows. @param {any} b */
const summary = b => ({ sha256: b.sha256, title: b.title, author: b.author, language: b.language, words: b.words, chapters: b.chapters.length, dropped: b.dropped.length, importedAt: b.importedAt, file: b.file });

/**
 * Reads EPUB files and stores them. A file that fails is reported, the others still import.
 * @param {string} userData @param {string[]} files
 * @returns {Promise<{ added: ReturnType<typeof summary>[], failed: { file: string, error: string }[], warnings: string[] }>}
 */
async function importFiles(userData, files) {
  fs.mkdirSync(dirOf(userData), { recursive: true });
  const added = [];
  const failed = [];
  for (const file of files) {
    try {
      const st = fs.statSync(file);
      if (st.size > epub.LIMITS.fileBytes) throw new Error(`It is larger than ${Math.round(epub.LIMITS.fileBytes / 1048576)} MB.`);
      const b = await epub.readEpub(fs.readFileSync(file), { name: path.basename(file) });
      const stored = { schemaVersion: 1, ...b, file: path.basename(file), importedAt: new Date().toISOString() };
      storeJSON(fileOf(userData, b.sha256), stored);
      added.push(summary(stored));
    } catch (e) { failed.push({ file: path.basename(file), error: /** @type {Error} */ (e).message }); }
  }
  const all = list(userData);
  return { added, failed, warnings: epub.corpus(all.map(b => ({ ...b, chapters: [] }))).warnings };
}

/** Every stored book, without its text, newest first. @param {string} userData */
function list(userData) {
  const d = dirOf(userData);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter(f => SHA.test(f.replace(/\.json$/, ''))).map(f => readJSON(path.join(d, f), null)).filter(Boolean)
    .map(summary).sort((a, b) => String(b.importedAt).localeCompare(String(a.importedAt)));
}

/** One book with its chapters. @param {string} userData @param {string} sha @returns {any} */
function get(userData, sha) {
  const b = readJSON(fileOf(userData, sha), null);
  if (!b) throw Object.assign(new Error('That book is no longer in the Voice Lab.'), { code: 'VOICE_MISSING' });
  return b;
}

/** Removes a book from the Voice Lab. @param {string} userData @param {string} sha */
function remove(userData, sha) {
  const f = fileOf(userData, sha);
  if (fs.existsSync(f)) fs.rmSync(f);
  return list(userData);
}

module.exports = { dirOf, importFiles, list, get, remove };
