// Reads EPUBs into the reference library on a thread of its own (ADR 063), so the window stays quick. One message per file.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { parentPort, workerData } = require('worker_threads');
const { readEpub } = require('../voice/epub.cjs');
const { fromBook } = require('./passages.cjs');
const { open } = require('./store.cjs');

/** Web novels in one file can have thousands of chapters and big pictures; pictures are never unpacked. */
const LIMITS = { fileBytes: 300 * 1024 * 1024, entries: 30000, chapters: 10000 };

(async () => {
  const store = open(workerData.userData);
  try {
    for (const f of workerData.files) {
      const name = path.basename(f.file);
      try {
        if (fs.statSync(f.file).size > LIMITS.fileBytes) throw new Error(`It is larger than ${LIMITS.fileBytes / 1048576} MB.`);
        const bytes = fs.readFileSync(f.file);
        if (store.has(crypto.createHash('sha256').update(bytes).digest('hex'))) { parentPort?.postMessage({ name, state: 'known' }); continue; }
        const b = await readEpub(bytes, { name, limits: LIMITS });
        const r = fromBook(b);
        if (!r.passages.length) throw new Error('No scene in it is long enough to learn from.');
        store.addBook({ sha256: b.sha256, title: b.title, author: b.author, language: b.language, genre: f.genre, lead: f.lead, words: b.words, chapters: b.chapters.length, file: name }, r.passages);
        parentPort?.postMessage({ name, state: 'added', passages: r.passages.length });
      } catch (e) { parentPort?.postMessage({ name, state: 'failed', error: /** @type {Error} */ (e).message }); }
    }
  } finally { store.close(); }
})();
