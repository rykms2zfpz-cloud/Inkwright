// Voice Lab stylometry (ADR 060, PR C3): how close a text is to an author's books, in numbers that may leave the PC.
//
// - Burrows' Delta on the book's 150 most frequent words: the books are cut into ~2,000-word chunks; each word's mean
//   and spread across the chunks turn any text into z-scores; Delta = the mean distance from the books' centre. The
//   books' own chunks give the "same author" range to read it against.
// - Distributions: sentence and paragraph lengths (histograms), dialogue share, -ly adverbs, first-person narration,
//   past vs present tense (narration only, quoted speech removed).
// - Verbatim overlap: any shared run of 12 or more words, or more than 2 % of 8-word sequences, fails (HANDOFF C.1).
// Everything here is plain computation on text the caller gives; nothing is sent anywhere.

const TOP = 150;
const CHUNK = 2000;

const words = (/** @type {string} */ t) => (t.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).map(w => w.replace(/’/g, "'"));
const sentences = (/** @type {string} */ t) => t.split(/(?<=[.!?…])["”’»)]*\s+|\n+/).map(s => words(s).length).filter(n => n > 0);
const paragraphs = (/** @type {string} */ t) => t.split(/\n\s*\n/).map(p => words(p).length).filter(n => n > 0);
const narration = (/** @type {string} */ t) => t.replace(/"[^"\n]*"|“[^”\n]*”|«[^»\n]*»|„[^“\n]*“|「[^」\n]*」/g, ' ');
const mean = (/** @type {number[]} */ a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const sdev = (/** @type {number[]} */ a) => { const m = mean(a); return a.length > 1 ? Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)) : 0; };
const median = (/** @type {number[]} */ a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? /** @type {number} */ (s[m]) : (/** @type {number} */ (s[m - 1]) + /** @type {number} */ (s[m])) / 2; };
const r2 = (/** @type {number} */ n) => Math.round(n * 100) / 100;

/** Cuts a list of words into chunks of about `size`; a short tail joins the last chunk. @param {string[]} w */
function chunks(w, size = CHUNK) {
  const out = [];
  for (let i = 0; i < w.length; i += size) out.push(w.slice(i, i + size));
  if (out.length > 1 && /** @type {string[]} */ (out.at(-1)).length < size / 2) { const tail = /** @type {string[]} */ (out.pop()); /** @type {string[]} */ (out.at(-1)).push(...tail); }
  return out;
}
/** Relative frequency per 1,000 words of each word in `vocab`. @param {string[]} w @param {string[]} vocab */
function freqs(w, vocab) {
  /** @type {Map<string, number>} */
  const c = new Map(vocab.map(v => [v, 0]));
  for (const x of w) if (c.has(x)) c.set(x, /** @type {number} */ (c.get(x)) + 1);
  return vocab.map(v => (/** @type {number} */ (c.get(v)) / Math.max(1, w.length)) * 1000);
}

/**
 * The reference model of the books: the 150 most frequent words with their mean and spread across chunks.
 * @param {string[]} texts the books' scenes or chapters
 */
function reference(texts) {
  const all = texts.flatMap(words);
  /** @type {Map<string, number>} */
  const count = new Map();
  for (const w of all) count.set(w, (count.get(w) ?? 0) + 1);
  const vocab = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, TOP).map(x => x[0]);
  const cs = chunks(all);
  const rows = cs.map(c => freqs(c, vocab));
  const mu = vocab.map((_, i) => mean(rows.map(r => /** @type {number} */ (r[i]))));
  const sd = vocab.map((_, i) => sdev(rows.map(r => /** @type {number} */ (r[i]))) || 1);
  const ref = { vocab, mu, sd, words: all.length, chunks: cs.length, self: { median: 0, high: 0 } };
  // the books against themselves: each chunk's Delta from the centre of the others (leave-one-out when there are enough)
  const own = rows.length >= 3 ? rows.map((r, i) => {
    const rest = rows.filter((_, j) => j !== i);
    const m = vocab.map((_, k) => mean(rest.map(x => /** @type {number} */ (x[k]))));
    const s = vocab.map((_, k) => sdev(rest.map(x => /** @type {number} */ (x[k]))) || 1);
    return mean(r.map((f, k) => Math.abs((f - /** @type {number} */ (m[k])) / /** @type {number} */ (s[k]))));
  }) : [];
  ref.self = { median: r2(median(own)), high: r2(own.length ? Math.max(...own) : 0) };
  return ref;
}

/** Burrows' Delta of a text from the books' centre (0 = the books' average). @param {ReturnType<typeof reference>} ref @param {string} text */
function delta(ref, text) {
  const f = freqs(words(text), ref.vocab);
  return r2(mean(f.map((x, i) => Math.abs((x - /** @type {number} */ (ref.mu[i])) / /** @type {number} */ (ref.sd[i])))));
}

/** Counts into buckets with upper bounds; the last bucket is "more". @param {number[]} xs @param {number[]} edges */
function histogram(xs, edges) {
  const out = edges.map(() => 0).concat(0);
  for (const x of xs) { const i = edges.findIndex(e => x <= e); const k = i < 0 ? edges.length : i; out[k] = (out[k] || 0) + 1; }
  const n = Math.max(1, xs.length);
  return out.map(c => r2(c / n));
}
const SENT_EDGES = [5, 10, 15, 20, 25, 30, 40];
const PARA_EDGES = [10, 25, 50, 75, 100, 150];

/** The traits of a text. @param {string} text */
function profile(text) {
  const w = words(text);
  const n = Math.max(1, w.length);
  const nar = words(narration(text));
  const nn = Math.max(1, nar.length);
  const count = (/** @type {string[]} */ ws, /** @type {RegExp} */ re) => ws.filter(x => re.test(x)).length;
  const s = sentences(text), p = paragraphs(text);
  const past = count(nar, /^(was|were|had|did|said|asked|looked|turned|felt|thought|knew)$/);
  const present = count(nar, /^(is|are|has|does|says|asks|looks|turns|feels|thinks|knows)$/);
  return {
    words: w.length,
    sentence: { avg: r2(mean(s)), sd: r2(sdev(s)), hist: histogram(s, SENT_EDGES) },
    paragraph: { avg: r2(mean(p)), hist: histogram(p, PARA_EDGES) },
    dialogue: r2(((w.length - nar.length) / n) * 100),
    adverbs: r2((count(w, /^\p{L}{3,}ly$/u) / n) * 1000),
    firstPerson: r2((count(nar, /^(i|me|my|mine|myself)$/) / nn) * 1000),
    pastTense: past + present ? r2(past / (past + present)) : null,
  };
}

/** Every run of `k` words as a string. @param {string[]} w @param {number} k */
const grams = (w, k) => { const out = new Set(); for (let i = 0; i + k <= w.length; i++) out.add(w.slice(i, i + k).join(' ')); return out; };

/**
 * Verbatim overlap of `text` with the source books. Fails at a shared run of `run` words or > `share` of 8-grams.
 * @param {string} text @param {string[] | Set<string>} source the books' texts, or a set from `sourceGrams`
 * @param {{ run?: number, share?: number }} [o]
 */
function overlap(text, source, o = {}) {
  const run = o.run ?? 12, share = o.share ?? 0.02;
  const src8 = source instanceof Set ? source : sourceGrams(source);
  const w = words(text);
  let hit8 = 0, total8 = 0, longest = 0, cur = 0;
  /** @type {string} */
  let example = '';
  for (let i = 0; i + 8 <= w.length; i++) {
    total8++;
    if (src8.has(w.slice(i, i + 8).join(' '))) {
      hit8++;
      cur = cur ? cur + 1 : 8;
      if (cur > longest) { longest = cur; example = w.slice(i + 8 - cur, i + 8).slice(0, 20).join(' '); }
    } else cur = 0;
  }
  const ratio = total8 ? hit8 / total8 : 0;
  return { longestRun: longest, share8: r2(ratio * 100) / 100, fail: longest >= run || ratio > share, example: longest >= run ? example : '' };
}
/** The 8-word sequences of the books, built once for many checks. @param {string[]} texts */
function sourceGrams(texts) { const s = new Set(); for (const t of texts) for (const g of grams(words(t), 8)) s.add(g); return s; }

const TRAIT_WORDS = /** @type {const} */ ([
  ['sentence.avg', 'sentences', 'longer', 'shorter', 3],
  ['paragraph.avg', 'paragraphs', 'longer', 'shorter', 15],
  ['dialogue', 'dialogue', 'more', 'less', 8],
  ['adverbs', '-ly adverbs', 'more', 'fewer', 4],
  ['firstPerson', 'first-person narration', 'more', 'less', 15],
]);
/** @param {any} o @param {string} k */
const at = (o, k) => k.split('.').reduce((x, y) => x?.[y], o);

/**
 * The report shown in the Voice Lab: how `text` differs from the books, in plain English and numbers.
 * @param {string[]} bookTexts @param {string} text @param {ReturnType<typeof reference>} [ref]
 */
function report(bookTexts, text, ref = reference(bookTexts)) {
  const book = profile(bookTexts.join('\n\n'));
  const you = profile(text);
  const d = delta(ref, text);
  const notes = [];
  for (const [k, label, more, less, tol] of TRAIT_WORDS) {
    const a = at(you, k), b = at(book, k);
    if (Math.abs(a - b) >= tol) notes.push(`${a > b ? more : less} ${label} than the book (${a} vs ${b})`);
  }
  if (you.pastTense != null && book.pastTense != null && Math.abs(you.pastTense - book.pastTense) > 0.4) notes.push(`a different tense from the book (${Math.round(you.pastTense * 100)} % past vs ${Math.round(book.pastTense * 100)} %)`);
  const band = !ref.self.high ? 'unknown' : d <= ref.self.high ? 'within the book’s own range' : d <= ref.self.high * 1.5 ? 'a little outside the book’s range' : 'far from the book';
  return {
    delta: d, self: ref.self, band, book, you, notes,
    summary: you.words < 500 ? 'Too little text to compare reliably (under 500 words).' : `Word habits: ${band} (Delta ${d}; the book’s own chapters ${ref.self.median}–${ref.self.high}).${notes.length ? ` Compared with the book: ${notes.join('; ')}.` : ' Sentence rhythm, paragraphs and dialogue are close to the book.'}`,
  };
}

module.exports = { reference, delta, profile, overlap, sourceGrams, report, histogram, words, SENT_EDGES, PARA_EDGES, TOP };
