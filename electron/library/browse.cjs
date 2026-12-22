// The scene browser (ADR 063): the author searches the passages of their own books. Everything stays on this PC.
const { excerpt } = require('./pick.cjs');

const PER_BOOK = 3, MAX_READ = 800, MISSES = 5, PAGE = 20, MAX = 200, PREVIEW = 160;
const SORTS = Object.freeze(['match', 'rated', 'prose']);

/**
 * Who tells it, from the narration without the speech. Measured over 53 of the author's books: third person stays
 * under 1 % "I" words, first person sits at 4 to 9 %. '' when there is too little narration to tell.
 * @param {string} text @returns {'first' | 'third' | ''}
 */
function person(text) {
  const told = text.replace(/“[^”\n]*(”|\n|$)|"[^"\n]*("|\n|$)|«[^»\n]*»|‘[^‘\n]*?’(?!\p{L})/gu, ' ');
  const words = (told.match(/\p{L}[\p{L}'’]*/gu) || []).length;
  if (words < 50) return '';
  return (told.match(/\b(I|[Mm]e|[Mm]y|[Mm]ine|[Mm]yself)\b/g) || []).length / words >= 0.02 ? 'first' : 'third';
}

/** The start of a passage, whole words only. @param {string} text */
const opening = text => { const w = text.split(/(?<=\s)/); return w.length <= 110 ? text : `${w.slice(0, 110).join('').trimEnd()} …`; };

/**
 * At most three passages of a book, so one book cannot fill the list. Passages with all the words come first choice;
 * only when there are none, any of the words will do (`loose`). `partial`: stopped reading before the end of the library.
 * @param {Pick<ReturnType<typeof import('./store.cjs').open>, 'find' | 'text'>} store
 * @param {{ text?: string, genre?: string, lead?: string, person?: string, sort?: string, blocked?: boolean, limit?: number }} [o]
 */
function browse(store, o = {}) {
  const words = [...new Set(String(o.text ?? '').slice(0, 300).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])].slice(0, 12);
  const limit = Math.max(1, Math.min(MAX, Math.round(Number(o.limit)) || PAGE));
  const want = o.person === 'first' || o.person === 'third' ? o.person : '';
  const sort = /** @type {'match' | 'rated' | 'prose'} */ (SORTS.includes(String(o.sort)) ? o.sort : 'match');
  const ask = { words, genre: String(o.genre ?? ''), lead: String(o.lead ?? ''), blocked: !!o.blocked, sort };
  let rows = store.find({ ...ask, all: true });
  const loose = !rows.length && words.length > 1;
  if (loose) rows = store.find({ ...ask, all: false });

  /** @type {Map<string, { shown: number, missed: number }>} */
  const books = new Map();
  const hits = [];
  let read = 0, more = false, partial = false;
  for (const r of rows) {
    const b = books.get(r.sha256) ?? { shown: 0, missed: 0 };
    books.set(r.sha256, b);
    // a book is nearly always told one way, so a few misses are enough to move on
    if ((!o.blocked && b.shown >= PER_BOOK) || b.missed >= MISSES) continue;
    if (read >= MAX_READ) { partial = true; break; }
    const text = store.text(r.id);
    read++;
    const told = person(text);
    if (want && told !== want) { b.missed++; continue; }
    if (hits.length >= limit) { more = true; break; }
    b.shown++;
    hits.push({ id: r.id, title: r.title, author: r.author, genre: r.genre, lead: r.lead, words: r.words, prose: r.prose, stars: r.stars, rated: r.rated, person: told,
      text: (words.length && excerpt(text, words, PREVIEW)) || opening(text) });
  }
  return { hits, more: more && limit < MAX, loose: loose && hits.length > 0, partial };
}

module.exports = { browse, person, PER_BOOK, SORTS };
