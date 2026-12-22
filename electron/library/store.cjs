// Reference library store (ADR 063): one SQLite file in <userData>/library. Lists and searches never load book text;
// `text` reads single passages. The full-text table holds the passages themselves, so nothing is stored twice.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const weigh = require('./weigh.cjs');
const { clean } = require('./clean.cjs');

const VERSION = 3;
const fail = (/** @type {string} */ m, /** @type {string} */ code) => Object.assign(new Error(m), { code });
/** @param {string} userData */
const fileOf = userData => path.join(userData, 'library', 'library.db');

/** Search words as a full-text query that cannot be broken by what is in them. @param {string[]} words */
const query = words => words.map(w => w.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean).map(w => `"${w}"`).join(' OR ');

/** @typedef {{ sha256: string, title: string, author: string, language?: string, genre?: string, lead?: string, words: number, chapters: number, file?: string }} BookInfo */
/** @typedef {{ chapter: number, position: string, words: number, dialogue: number, adult: boolean, prose: number, text: string }} Passage */
/** @typedef {{ id: number, sha256: string, title: string, author: string, genre: string, lead: string, words: number, prose: number, weight: number, rank: number }} Hit */

/** @param {string} userData */
function open(userData) {
  const file = fileOf(userData);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA cache_size = -16000; PRAGMA foreign_keys = ON;');
    const v = Number(db.prepare('PRAGMA user_version').get()?.['user_version'] ?? 0);
    if (v > VERSION) throw fail('The reference library was made by a newer Inkwright. Update Inkwright to use it.', 'LIBRARY_NEWER');
    if (v < VERSION) {
      db.exec(`BEGIN;
        CREATE TABLE IF NOT EXISTS books (sha256 TEXT PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL, language TEXT NOT NULL, genre TEXT NOT NULL,
          lead TEXT NOT NULL, words INTEGER NOT NULL, chapters INTEGER NOT NULL, file TEXT NOT NULL, ratings TEXT NOT NULL DEFAULT '[]',
          stars REAL NOT NULL, prose REAL NOT NULL, weight REAL NOT NULL, added TEXT NOT NULL, looked TEXT NOT NULL DEFAULT '');
        ${v === 1 || v === 2 ? "ALTER TABLE books ADD COLUMN looked TEXT NOT NULL DEFAULT '';" : ''}
        CREATE TABLE IF NOT EXISTS passages (id INTEGER PRIMARY KEY, sha256 TEXT NOT NULL REFERENCES books(sha256), chapter INTEGER NOT NULL, position TEXT NOT NULL,
          words INTEGER NOT NULL, dialogue REAL NOT NULL, adult INTEGER NOT NULL, prose REAL NOT NULL, blocked INTEGER NOT NULL DEFAULT 0);
        CREATE INDEX IF NOT EXISTS passages_book ON passages(sha256);
        CREATE VIRTUAL TABLE IF NOT EXISTS passage_text USING fts5(text, tokenize = 'porter unicode61');
        CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, sha256 TEXT NOT NULL, note TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS notes_book ON notes(sha256);
        PRAGMA user_version = ${VERSION}; COMMIT;`);
    }
  } catch (e) {
    db.close();
    if (/** @type {any} */ (e).code === 'LIBRARY_NEWER') throw e;
    throw fail(`The reference library could not be opened (${/** @type {Error} */ (e).message}). Your books are not affected.`, 'LIBRARY_DAMAGED');
  }

  /** All or nothing. @template T @param {() => T} fn @returns {T} */
  const tx = fn => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const clear = (/** @type {string} */ sha) => {
    db.prepare('DELETE FROM passage_text WHERE rowid IN (SELECT id FROM passages WHERE sha256 = ?)').run(sha);
    db.prepare('DELETE FROM notes WHERE sha256 = ?').run(sha);
    db.prepare('DELETE FROM passages WHERE sha256 = ?').run(sha);
  };
  const book = (/** @type {string} */ sha) => db.prepare('SELECT * FROM books WHERE sha256 = ?').get(sha);

  return {
    close: () => db.close(),
    /** @param {string} sha */
    has: sha => !!book(sha),

    /** Adds a book, or replaces its passages; ratings the author has are kept. @param {BookInfo} b @param {Passage[]} passages */
    addBook(b, passages) {
      return tx(() => {
        clear(b.sha256);
        const ratings = String(book(b.sha256)?.['ratings'] ?? '[]');
        const stars = weigh.rating(JSON.parse(ratings));
        const prose = passages.length ? passages.reduce((n, p) => n + p.prose, 0) / passages.length : 0;
        db.prepare(`INSERT INTO books (sha256, title, author, language, genre, lead, words, chapters, file, ratings, stars, prose, weight, added)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (sha256) DO UPDATE SET title = excluded.title, author = excluded.author, language = excluded.language, genre = excluded.genre, lead = excluded.lead,
            words = excluded.words, chapters = excluded.chapters, file = excluded.file, stars = excluded.stars, prose = excluded.prose, weight = excluded.weight`)
          .run(b.sha256, b.title, b.author, b.language ?? '', b.genre ?? '', b.lead ?? '', b.words, b.chapters, b.file ?? '', ratings, stars, prose, weigh.weight(stars, prose), new Date().toISOString());
        const meta = db.prepare('INSERT INTO passages (sha256, chapter, position, words, dialogue, adult, prose) VALUES (?, ?, ?, ?, ?, ?, ?)');
        const text = db.prepare('INSERT INTO passage_text (rowid, text) VALUES (?, ?)');
        for (const p of passages) {
          const { lastInsertRowid } = meta.run(b.sha256, p.chapter, p.position, p.words, p.dialogue, p.adult ? 1 : 0, p.prose);
          text.run(lastInsertRowid, p.text);
        }
        return passages.length;
      });
    },

    /** @param {string} sha @param {{ source: string, value: number, max?: number, count: number }[]} ratings */
    setRatings(sha, ratings) {
      const b = book(sha);
      if (!b) throw fail('That book is no longer in the reference library.', 'LIBRARY_MISSING');
      const stars = weigh.rating(ratings);
      db.prepare('UPDATE books SET ratings = ?, stars = ?, weight = ? WHERE sha256 = ?').run(JSON.stringify(ratings), stars, weigh.weight(stars, Number(b['prose'])), sha);
    },

    /** Ratings from the web lookup; an empty list means none was found. The author's own rating stays. @param {string} sha @param {{ source: string, value: number, max: number, count: number, url: string }[]} ratings */
    saveFound(sha, ratings) {
      const b = book(sha);
      if (!b) return;
      if (!JSON.parse(String(b['ratings'])).some((/** @type {any} */ r) => r.source === 'author')) this.setRatings(sha, ratings);
      db.prepare('UPDATE books SET looked = ? WHERE sha256 = ?').run(new Date().toISOString(), sha);
    },

    /** @param {string} sha */
    removeBook(sha) { tx(() => { clear(sha); db.prepare('DELETE FROM books WHERE sha256 = ?').run(sha); }); },

    /** @param {number} id @param {boolean} on */
    block(id, on) { db.prepare('UPDATE passages SET blocked = ? WHERE id = ?').run(on ? 1 : 0, id); },

    /** True when the author hid this passage. @param {number} id */
    blocked(id) { return Number(db.prepare('SELECT blocked FROM passages WHERE id = ?').get(id)?.['blocked'] ?? 0) === 1; },

    /** Every book, best first, without text. */
    list() {
      return db.prepare('SELECT b.*, (SELECT count(*) FROM passages p WHERE p.sha256 = b.sha256) AS passages FROM books b ORDER BY weight DESC, title').all()
        .map(b => ({ ...b, ratings: JSON.parse(String(b['ratings'])) }));
    },

    /** Passages with any of the words, closest first, without text. @param {string[]} words @param {{ adult?: boolean, limit?: number }} [o] @returns {Hit[]} */
    search(words, o = {}) {
      const q = query(words);
      if (!q) return [];
      return /** @type {any} */ (db.prepare(`SELECT p.id, p.sha256, b.title, b.author, b.genre, b.lead, p.words, p.prose, b.weight, -bm25(passage_text) AS rank
        FROM passage_text JOIN passages p ON p.id = passage_text.rowid JOIN books b ON b.sha256 = p.sha256
        WHERE passage_text MATCH ? AND p.blocked = 0 AND p.adult <= ? ORDER BY bm25(passage_text) LIMIT ?`).all(q, o.adult ? 1 : 0, o.limit ?? 200));
    },

    /** How much a word tells apart: high when few passages have it. @param {string[]} words @returns {Map<string, number>} */
    rarity(words) {
      const total = Number(db.prepare('SELECT count(*) AS n FROM passages').get()?.['n']);
      const st = db.prepare('SELECT count(*) AS n FROM passage_text WHERE passage_text MATCH ?');
      return new Map(words.map(w => [w, Math.log(1 + total / (1 + (query([w]) ? Number(st.get(query([w]))?.['n']) : 0)))]));
    },

    /** For the scene browser: passages without text, best first. Without words, every passage counts. Never adult ones.
     * @param {{ words: string[], all: boolean, genre: string, lead: string, blocked: boolean, sort: 'match' | 'rated' | 'prose' }} o
     * @returns {{ id: number, sha256: string, title: string, author: string, genre: string, lead: string, words: number, prose: number, stars: number, rated: number }[]} */
    find(o) {
      const q = o.all ? query(o.words).replace(/ OR /g, ' AND ') : query(o.words);
      const order = o.sort === 'rated' ? 'b.stars DESC, p.prose DESC' : o.sort === 'prose' ? 'p.prose DESC, b.weight DESC'
        : q ? 'bm25(passage_text) * p.prose * p.prose' : 'b.weight DESC, p.prose DESC';
      return /** @type {any} */ (db.prepare(`SELECT p.id, p.sha256, b.title, b.author, b.genre, b.lead, p.words, p.prose, b.stars, b.ratings <> '[]' AS rated
        FROM ${q ? 'passage_text JOIN passages p ON p.id = passage_text.rowid' : 'passages p'} JOIN books b ON b.sha256 = p.sha256
        WHERE ${q ? 'passage_text MATCH ? AND ' : ''}p.adult = 0 AND p.blocked = ? AND (? = '' OR b.genre = ?) AND (? = '' OR b.lead = ?) ORDER BY ${order}, p.id`)
        .all(...(q ? [q] : []), o.blocked ? 1 : 0, o.genre, o.genre, o.lead, o.lead));
    },

    /** The best passages without a note, from all over a book, one from every book before a second. Never adult ones: notes may reach Claude. @param {number} count @returns {number[]} */
    unnoted(count) {
      return db.prepare(`SELECT id FROM (SELECT p.id, b.weight, p.prose, row_number() OVER (PARTITION BY p.sha256 ORDER BY (p.id * 7919) % 10007, p.id) AS n
          FROM passages p JOIN books b ON b.sha256 = p.sha256 WHERE p.adult = 0 AND p.blocked = 0 AND p.prose >= 0.75 AND p.words >= 500 AND b.weight >= 0.5)
        WHERE id NOT IN (SELECT id FROM notes) ORDER BY n, weight DESC LIMIT ?`).all(count).map(r => Number(r['id']));
    },
    /** null remembers that this passage gave no usable note. @param {number} id @param {any} note */
    saveNote(id, note) { db.prepare('INSERT OR REPLACE INTO notes (id, sha256, note) SELECT id, sha256, ? FROM passages WHERE id = ?').run(note ? JSON.stringify(note) : '', id); },
    /** @returns {number} */
    noteCount() { return Number(db.prepare("SELECT count(*) AS n FROM notes WHERE note <> ''").get()?.['n']); },
    /** Every usable note with its book's weight. Notes are short: a thousand are well under a megabyte. @returns {{ id: number, sha256: string, weight: number, note: any }[]} */
    allNotes() {
      return /** @type {any} */ (db.prepare("SELECT n.id, n.sha256, b.weight, n.note FROM notes n JOIN passages p ON p.id = n.id JOIN books b ON b.sha256 = n.sha256 WHERE n.note <> '' AND p.blocked = 0").all()
        .map(r => ({ ...r, note: JSON.parse(String(r['note'])) })));
    },
    /** True when only one book of a library of ten or more uses this word: an invented word. @param {string} word */
    onlyOneBook(word) {
      const q = query([word]);
      if (!q || Number(db.prepare('SELECT count(*) AS n FROM books').get()?.['n']) < 10) return false;
      return db.prepare('SELECT DISTINCT p.sha256 FROM passage_text JOIN passages p ON p.id = passage_text.rowid WHERE passage_text MATCH ? LIMIT 2').all(q).length === 1;
    },
    /** The newest notes, for the screen. @param {number} limit */
    notes(limit) {
      return db.prepare("SELECT n.id, b.title, n.note FROM notes n JOIN books b ON b.sha256 = n.sha256 JOIN passages p ON p.id = n.id WHERE n.note <> '' AND p.blocked = 0 ORDER BY n.rowid DESC LIMIT ?").all(limit)
        .map(r => ({ id: Number(r['id']), title: String(r['title']), ...JSON.parse(String(r['note'])) }));
    },

    /** One passage's text. Cleaned here too, for books imported before the site notices were taken out. @param {number} id */
    text(id) { return clean(String(db.prepare('SELECT text FROM passage_text WHERE rowid = ?').get(id)?.['text'] ?? '')); },
  };
}

module.exports = { open, fileOf };
