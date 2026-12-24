// How the names of a novel are spoken when it is read aloud (ADR 148): a list of the author's own, one per novel.
// The text of a chapter is never changed; `spokenAs` in src/readAloud.js uses the list for the voice only.
const STORE = 'inkwright/spoken-names.json', LONGEST = 80, MOST = 1000;

/** The list as it is saved: trimmed, one entry per word (the last one counts), in order. @param {any} list @returns {{ word: string, as: string }[]} */
function clean(list) {
  if (!Array.isArray(list)) throw new Error('How names are spoken must be a list.');
  /** @type {Map<string, { word: string, as: string }>} */
  const by = new Map();
  for (const x of list) {
    const [word, as] = [x?.word, x?.as].map(v => String(v ?? '').replace(/\s+/g, ' ').trim());
    if (!word || !as) continue;
    if (word.length > LONGEST || as.length > LONGEST) throw new Error(`A name can have at most ${LONGEST} letters.`);
    by.set(word.replaceAll('’', "'"), { word, as });
  }
  if (by.size > MOST) throw new Error(`At most ${MOST} names can be listed.`);
  return [...by.values()].sort((a, b) => a.word.localeCompare(b.word, 'en'));
}

/** @param {any} novel */
const list = novel => { const l = novel.load(STORE, []); return Array.isArray(l) ? l : []; };
/** Adds a name or changes how it is spoken; without `as` it is taken off the list. @param {any} novel @param {string} word @param {string} [as] */
function set(novel, word, as = '') {
  const same = (/** @type {string} */ w) => w.replaceAll('’', "'").trim();
  const next = clean([...list(novel).filter(x => same(x.word) !== same(String(word || ''))), { word, as }]);
  novel.store(STORE, next);
  return next;
}

module.exports = { clean, list, set, STORE };
