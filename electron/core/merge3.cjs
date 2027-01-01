// Three-way merge for a chapter changed outside Inkwright while the author was typing (ADR 041). `base` is the text
// the editor loaded (found in History by its hash), `mine` the author's text, `theirs` the file as it is now (Margin,
// sync, the agent). Lines (paragraphs) only one side changed merge by themselves; where both changed the same lines
// differently, the author picks mine, theirs or both in the Merge window. The unit is the paragraph (text between blank
// lines): blank lines alone made line matching ambiguous, and a paragraph is what the author decides about. A pending merge is kept in
// .margin/inkwright/merges.json by History step ids, so the texts themselves stay in History only.
const { sha, appError } = require('../storage/atomic.cjs');

const STORE = 'inkwright/merges.json';

/** @typedef {{ kind: 'same', text: string[] } | { kind: 'conflict', base: string, mine: string, theirs: string, baseParas: string[], mineParas: string[], theirsParas: string[] }} Chunk */

/** Paragraphs; a text with Windows line ends is read the same. @param {string} t */
const paras = t => String(t).replace(/\r\n/g, '\n').split(/\n[ \t]*\n+/);
const SEP = '\n\n';
/** @typedef {'mine' | 'theirs' | 'both'} Choice */

/** For every line of `a`, the index of the matching line of `b` in a longest common subsequence, else -1. @param {string[]} a @param {string[]} b */
function matches(a, b) {
  const n = a.length, m = b.length;
  const out = new Array(n).fill(-1);
  if (n * m > 4_000_000) return out;   // far too different to merge line by line: one big conflict
  const w = m + 1;
  const t = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * w + j] = a[i] === b[j] ? (t[(i + 1) * w + j + 1] ?? 0) + 1 : Math.max(t[(i + 1) * w + j] ?? 0, t[i * w + j + 1] ?? 0);
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out[i] = j; i++; j++; } else if ((t[(i + 1) * w + j] ?? 0) >= (t[i * w + j + 1] ?? 0)) i++; else j++;
  }
  return out;
}

/** @param {string[]} x @param {string[]} y */
const same = (x, y) => x.length === y.length && x.every((l, i) => l === y[i]);

/**
 * diff3 on paragraphs (or on lines with `lines`: the planning documents, ADR 043, where a list is one paragraph).
 * Returns the chunks, the merged text when there is no conflict, and the number of conflicts.
 * @param {string} base @param {string} mine @param {string} theirs @param {{ lines?: boolean }} [opts]
 * @returns {{ chunks: Chunk[], conflicts: number, text: string | null }}
 */
function merge3(base, mine, theirs, { lines = false } = {}) {
  const sep = lines ? '\n' : SEP;
  const split = (/** @type {string} */ t) => (lines ? String(t).replace(/\r\n/g, '\n').split('\n') : paras(t));
  const B = split(base), A = split(mine), T = split(theirs);
  const ma = matches(B, A), mt = matches(B, T);
  /** @type {Chunk[]} */
  const chunks = [];
  /** @param {string[]} lines */
  const keep = lines => { if (!lines.length) return; const last = chunks.at(-1); if (last?.kind === 'same') last.text.push(...lines); else chunks.push({ kind: 'same', text: [...lines] }); };
  let i = 0, j = 0, k = 0;
  while (i < B.length || j < A.length || k < T.length) {
    if (i < B.length && ma[i] === j && mt[i] === k) { keep([B[i] ?? '']); i++; j++; k++; continue; }
    // the next base line both sides still have, at or after their current positions
    let s = i;
    while (s < B.length && !((ma[s] ?? -1) >= j && (mt[s] ?? -1) >= k)) s++;
    const ja = s < B.length ? (ma[s] ?? A.length) : A.length, kt = s < B.length ? (mt[s] ?? T.length) : T.length;
    const b = B.slice(i, s), a = A.slice(j, ja), t = T.slice(k, kt);
    if (same(a, b)) keep(t);
    else if (same(t, b) || same(a, t)) keep(a);
    else if (b.length === a.length && b.length === t.length) {
      // the same number of paragraphs on all sides: decide paragraph by paragraph, so neighbouring edits don't clash
      b.forEach((x, n) => { const y = a[n] ?? '', z = t[n] ?? ''; if (y === x) keep([z]); else if (z === x || y === z) keep([y]); else chunks.push(conflict([x], [y], [z], sep)); });
    } else chunks.push(conflict(b, a, t, sep));
    i = s; j = ja; k = kt;
  }
  const conflicts = chunks.filter(c => c.kind === 'conflict').length;
  return { chunks, conflicts, text: conflicts ? null : resolve(chunks, [], sep) };
}

/** @param {string[]} b @param {string[]} a @param {string[]} t @param {string} sep @returns {Chunk} */
function conflict(b, a, t, sep) {
  return { kind: 'conflict', base: b.join(sep), mine: a.join(sep), theirs: t.join(sep), baseParas: b, mineParas: a, theirsParas: t };
}

/** The text with one choice per conflict, in order ('both' = mine, then theirs). @param {Chunk[]} chunks @param {Choice[]} choices @param {string} [sep] */
function resolve(chunks, choices, sep = SEP) {
  /** @type {string[]} */
  const out = [];
  let n = 0;
  for (const c of chunks) {
    if (c.kind === 'same') { out.push(...c.text); continue; }
    const pick = choices[n++] || 'mine';
    if (pick === 'mine') out.push(...c.mineParas);
    else if (pick === 'theirs') out.push(...c.theirsParas);
    else out.push(...c.mineParas, ...c.theirsParas);
  }
  return out.join(sep);
}

/** @typedef {{ rel: string, baseId: string, mineId: string, theirsHash: string, date: string }} Pending */

/** @param {any} novel @returns {Record<string, Pending>} */
function loadAll(novel) { const m = novel.load(STORE, null); return m && typeof m === 'object' ? m : {}; }

/**
 * Called by Novel.write when the file changed since the editor loaded it. Returns 'merged' (the merged text was
 * saved), 'conflict' (a merge waits for the author) or null (no loaded version in History: the old handling).
 * The caller has already recorded the other version and the author's text (kind 'conflict') in History.
 * @param {any} novel @param {string} rel @param {string} baseHash @param {string} mine @param {string} theirs
 * @returns {{ state: 'merged' | 'conflict', conflicts: number } | null}
 */
function onConflict(novel, rel, baseHash, mine, theirs) {
  const versions = novel.versions();
  const baseV = [...versions].reverse().find((/** @type {any} */ v) => v.path === rel && v.hash === baseHash);
  const mineV = [...versions].reverse().find((/** @type {any} */ v) => v.path === rel && v.kind === 'conflict' && v.hash === sha(mine));
  const baseText = baseV ? novel.versionText(baseV) : null;
  if (baseText == null || !mineV) return null;
  const r = merge3(baseText, mine, theirs);
  const all = loadAll(novel);
  if (r.text != null) {
    delete all[rel]; novel.store(STORE, all);
    novel.writeRaw(rel, r.text);
    novel.record(rel, r.text, 'merge', 'Your edits merged with the change made outside Inkwright', require('./novel.cjs').wordDelta(theirs, r.text));
    return { state: 'merged', conflicts: 0 };
  }
  all[rel] = { rel, baseId: baseV.id, mineId: mineV.id, theirsHash: sha(theirs), date: new Date().toISOString() };
  novel.store(STORE, all);
  return { state: 'conflict', conflicts: r.conflicts };
}

/**
 * The merge waiting for this chapter, or null (none, a version's text is missing, or the chapter changed again since: then it is dropped).
 * @param {any} novel @param {string} rel
 */
function pending(novel, rel) {
  const all = loadAll(novel);
  const p = all[rel];
  if (!p) return null;
  const theirs = novel.read(rel);
  const vs = novel.versions();
  const b = vs.find((/** @type {any} */ v) => v.id === p.baseId), m = vs.find((/** @type {any} */ v) => v.id === p.mineId);
  if (sha(theirs) !== p.theirsHash || !b || !m) { delete all[rel]; novel.store(STORE, all); return null; }
  const base = novel.versionText(b), mine = novel.versionText(m);
  // a text that is missing on the disk is not an empty one: it may come back with the next sync, so the merge only waits
  if (base == null || mine == null) return null;
  const r = merge3(base, mine, theirs);
  return { rel, date: p.date, conflicts: r.conflicts, chunks: r.chunks.map(c => (c.kind === 'same' ? { kind: c.kind, text: c.text.join(SEP) } : { kind: c.kind, base: c.base, mine: c.mine, theirs: c.theirs })) };
}

/**
 * Saves the merged chapter with the author's choices and clears the pending merge. Refuses when the chapter changed
 * again meanwhile. @param {any} novel @param {string} rel @param {Choice[]} choices @returns {string} the saved text
 */
function apply(novel, rel, choices) {
  const p = loadAll(novel)[rel];
  if (!p || pending(novel, rel) == null) throw appError('MERGE_STALE', 'There is nothing to merge any more: the chapter changed again since. Its versions are all in History.');
  const vs = novel.versions();
  const b = vs.find((/** @type {any} */ v) => v.id === p.baseId), m = vs.find((/** @type {any} */ v) => v.id === p.mineId);
  const theirs = novel.read(rel);
  const r = merge3(novel.versionText(b) || '', novel.versionText(m) || '', theirs);
  const text = resolve(r.chunks, choices);
  const all = loadAll(novel); delete all[rel]; novel.store(STORE, all);
  novel.write(rel, text, 'merge', 'Merged by the author (Merge window)', { baseHash: sha(theirs) });
  return text;
}

/** Drops a pending merge (the author keeps the text as it is now). @param {any} novel @param {string} rel */
function dismiss(novel, rel) { const all = loadAll(novel); delete all[rel]; novel.store(STORE, all); }

module.exports = { merge3, resolve, onConflict, pending, apply, dismiss };
