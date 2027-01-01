// A readable diff for the review of Claude agent changes (ADR 033): paragraphs first, then words inside a changed
// paragraph. LCS on paragraphs, then on the words of each replaced pair, keeps it fast for whole chapters.

/** Longest common subsequence as a list of ops. @param {string[]} a @param {string[]} b @returns {{ op: '=' | '-' | '+', t: string }[]} */
function lcs(a, b) {
  const n = a.length, m = b.length;
  // Too big for a table (two very long, very different texts): fall back to "all removed, all added".
  if (n * m > 4_000_000) return [...a.map(t => ({ op: /** @type {'-'} */ ('-'), t })), ...b.map(t => ({ op: /** @type {'+'} */ ('+'), t }))];
  const w = m + 1;
  const t = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * w + j] = a[i] === b[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  /** @type {{ op: '=' | '-' | '+', t: string }[]} */
  const out = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push({ op: '=', t: a[i] }); i++; j++; }
    else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) out.push({ op: '-', t: a[i++] });
    else out.push({ op: '+', t: b[j++] });
  }
  while (i < n) out.push({ op: '-', t: a[i++] });
  while (j < m) out.push({ op: '+', t: b[j++] });
  return out;
}

/** The longest run of pairs that goes up in both texts. @param {[number, number][]} pairs in the order of the first text */
function rising(pairs) {
  /** @type {number[]} */
  const ends = [], prev = new Array(pairs.length).fill(-1);
  pairs.forEach(([, j], k) => {
    let lo = 0, hi = ends.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (pairs[ends[mid]][1] < j) lo = mid + 1; else hi = mid; }
    if (lo) prev[k] = ends[lo - 1];
    ends[lo] = k;
  });
  const out = [];
  for (let k = ends.at(-1) ?? -1; k >= 0; k = prev[k]) out.push(pairs[k]);
  return out.reverse();
}

/** Like `lcs`, also for long texts: equal ends are set aside, and what stands once in both texts divides the rest. @param {string[]} a @param {string[]} b @returns {ReturnType<typeof lcs>} */
function align(a, b) {
  let s = 0, e = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const same = (/** @type {string[]} */ l) => l.map(t => ({ op: /** @type {'='} */ ('='), t }));
  const x = a.slice(s, a.length - e), y = b.slice(s, b.length - e);
  if (x.length * y.length <= 4_000_000) return [...same(a.slice(0, s)), ...lcs(x, y), ...same(a.slice(a.length - e))];
  const once = (/** @type {string[]} */ l) => { const at = new Map(); l.forEach((t, i) => at.set(t, at.has(t) ? -1 : i)); return at; };
  const inY = once(y), marks = rising([...once(x)].filter(([t, i]) => i >= 0 && (inY.get(t) ?? -1) >= 0).map(([t, i]) => /** @type {[number, number]} */ ([i, inY.get(t)])));
  if (!marks.length) return [...same(a.slice(0, s)), ...lcs(x, y), ...same(a.slice(a.length - e))];
  /** @type {ReturnType<typeof lcs>} */
  const mid = [];
  let i = 0, j = 0;
  for (const [p, q] of [...marks, /** @type {[number, number]} */ ([x.length, y.length])]) {
    for (const o of align(x.slice(i, p), y.slice(j, q))) mid.push(o);
    if (p < x.length) mid.push({ op: '=', t: x[p] });
    i = p + 1; j = q + 1;
  }
  return [...same(a.slice(0, s)), ...mid, ...same(a.slice(a.length - e))];
}

/** Words with the spaces after them, so joining the parts gives the text back. @param {string} s */
const words = s => s.match(/\S+\s*|\s+/g) || [];

/**
 * Blocks to show: unchanged paragraphs (folded by the view), removed, added, and changed paragraphs as word parts.
 * @param {string} before @param {string} after
 * @returns {{ kind: 'same' | 'removed' | 'added' | 'changed', text?: string, parts?: { op: '=' | '-' | '+', t: string }[] }[]}
 */
export function diffBlocks(before, after) {
  const a = String(before || '').split(/\n/), b = String(after || '').split(/\n/);
  const ops = align(a, b);
  /** @type {any[]} */
  const out = [];
  for (let k = 0; k < ops.length; k++) {
    const o = ops[k];
    if (o.op === '=') { out.push({ kind: 'same', text: o.t }); continue; }
    // a run of removed lines followed by added lines: pair them up as changed paragraphs
    const del = [], add = [];
    while (k < ops.length && ops[k].op === '-') del.push(ops[k++].t);
    while (k < ops.length && ops[k].op === '+') add.push(ops[k++].t);
    k--;
    const pairs = Math.min(del.length, add.length);
    for (let p = 0; p < pairs; p++) out.push({ kind: 'changed', parts: merge(lcs(words(del[p]), words(add[p]))) });
    for (const t of del.slice(pairs)) out.push({ kind: 'removed', text: t });
    for (const t of add.slice(pairs)) out.push({ kind: 'added', text: t });
  }
  return out;
}

/** Sentences with the spaces after them, and line breaks by themselves; joined they are the text again. @param {string} s */
const sentences = s => s.match(/(?:\r?\n)+|[^\r\n]+?(?:[.!?…]["'”’)\]*_]*[ \t]+|(?=\r?\n|$))|[\s\S]/g) || [];

/** Paragraphs, each with the blank lines after it. @param {string} s @returns {{ t: string, gap: string }[]} */
const paragraphs = s => { const p = s.split(/((?:\r?\n)+)/), out = []; for (let i = 0; i < p.length; i += 2) if (p[i] || p[i + 1]) out.push({ t: p[i] ?? '', gap: p[i + 1] ?? '' }); return out; };
/** How often each longer word is in a text. @param {string} s */
const bag = s => { /** @type {Map<string, number>} */ const m = new Map(); for (const w of s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []) m.set(w, (m.get(w) || 0) + 1); return m; };
const MOST = 4, NEAR = 40;

/**
 * Which rewritten paragraph belongs to which old one: those that share the most words, in the same order; a word that is in many paragraphs says little. One can have become
 * several, and several one. Without any shared words they go in order. @param {{ t: string }[]} a @param {{ t: string }[]} b
 * @returns {[number, number][]} how many of each go together, from the start
 */
function matchParagraphs(a, b) {
  const n = a.length, m = b.length, A = a.map(p => bag(p.t)), B = b.map(p => bag(p.t)), w = m + 1;
  const often = new Map();
  for (const x of [...A, ...B]) for (const t of x.keys()) often.set(t, (often.get(t) || 0) + 1);
  const common = A.map(x => B.map(y => { let k = 0; for (const [t, c] of x) if (y.has(t)) k += 2 * Math.min(c, y.get(t) || 0) / often.get(t); return k; }));
  const best = new Float64Array((n + 1) * w).fill(-Infinity), step = new Map();
  best[n * w + m] = 0;
  for (let i = n; i >= 0; i--) for (let j = m; j >= 0; j--) {
    if (i === n && j === m || Math.abs(i * m - j * n) > NEAR * Math.max(n, m)) continue;   // far from the same place in the text: not looked at, so a long chapter stays quick
    const go = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ worth) => { const v = worth + (best[(i + x) * w + j + y] ?? -Infinity); if (v > best[i * w + j]) { best[i * w + j] = v; step.set(i * w + j, [x, y]); } };
    if (i < n && j < m) go(1, 1, common[i][j] + 0.3);
    let sum = i < n && j < m ? common[i][j] : 0;
    for (let k = 1; k < MOST && i + k < n && j < m; k++) go(k + 1, 1, (sum += common[i + k][j]) - k);
    sum = i < n && j < m ? common[i][j] : 0;
    for (let k = 1; k < MOST && j + k < m && i < n; k++) go(1, k + 1, (sum += common[i][j + k]) - k);
    if (i < n) go(1, 0, -0.2);
    if (j < m) go(0, 1, -0.2);
  }
  /** @type {[number, number][]} */
  const out = [];
  for (let i = 0, j = 0; i < n || j < m;) { const s = step.get(i * w + j) || [Math.min(1, n - i), Math.min(1, m - j)]; out.push(s); i += s[0]; j += s[1]; }
  return out;
}

/** Puts a piece at the end of the list, together with the one before it if both changed or both stayed. @param {Segment[]} out @param {boolean} change @param {string} before @param {string} after */
function put(out, change, before, after) {
  if (!before && !after) return;
  let last = out.at(-1);
  if (!last || last.change !== change) out.push(last = { change, before: '', after: '' });
  last.before += before; last.after += after;
}

/**
 * Paragraphs that were rewritten one after the other, each next to its own new version. Blank lines are the same everywhere, so
 * comparing by them alone puts the wrong ones side by side, and leaving one change out would lose text. @param {Segment[]} out @param {string} before @param {string} after
 */
function rewritten(out, before, after) {
  const a = paragraphs(before), b = paragraphs(after);
  let i = 0, j = 0;
  for (const [x, y] of matchParagraphs(a, b)) {
    const old = a.slice(i, i += x), now = b.slice(j, j += y), all = (/** @type {{ t: string, gap: string }[]} */ l) => l.map(p => p.t + p.gap).join('');
    const p = old.at(-1), q = now.at(-1);
    if (!p || !q) { put(out, true, all(old), all(now)); continue; }
    const end = p.gap === q.gap, cut = (/** @type {string} */ s) => (end && p.gap ? s.slice(0, -p.gap.length) : s);
    if (x === 1 && y === 1 && end) for (const { op, t } of align(sentences(p.t), sentences(q.t))) put(out, op !== '=', op === '+' ? '' : t, op === '-' ? '' : t);
    else put(out, true, cut(all(old)), cut(all(now)));
    if (end) put(out, false, p.gap, p.gap);
  }
}

/**
 * What the AI changed, one change at a time (ADR 149): what stays, and in between each change with its old and its new words.
 * @typedef {{ change: boolean, before: string, after: string }} Segment
 * @param {string} before @param {string} after @returns {Segment[]}
 */
export function changesOf(before, after) {
  /** @type {Segment[]} */
  const list = [], /** @type {Segment[]} */ out = [];
  for (const { op, t } of align(sentences(String(before || '')), sentences(String(after || '')))) put(list, op !== '=', op === '+' ? '' : t, op === '-' ? '' : t);
  for (let i = 0; i < list.length; i++) {
    let end = i;   // the last change that only blank lines part from this one
    if (list[i].change) while (list[end + 2] && !list[end + 1].before.trim()) end += 2;
    if (end === i) { put(out, list[i].change, list[i].before, list[i].after); continue; }
    const run = list.slice(i, end + 1);
    rewritten(out, run.map(s => s.before).join(''), run.map(s => s.after).join(''));
    i = end;
  }
  return out;
}
/** The text with every change in it but those left out. @param {Segment[]} list @param {Set<number>} left places in the list */
export const withChanges = (list, left) => list.map((s, i) => (left.has(i) ? s.before : s.after)).join('');

/** Joins neighbouring parts of the same kind. @param {{ op: '=' | '-' | '+', t: string }[]} parts */
function merge(parts) {
  /** @type {{ op: '=' | '-' | '+', t: string }[]} */
  const out = [];
  for (const p of parts) { const last = out.at(-1); if (last && last.op === p.op) last.t += p.t; else out.push({ ...p }); }
  return out;
}

/** Words added and removed, for the summary line. @param {ReturnType<typeof diffBlocks>} blocks */
export function diffCount(blocks) {
  let added = 0, removed = 0;
  const n = (/** @type {string} */ s) => (s.match(/\S+/g) || []).length;
  for (const b of blocks) {
    if (b.kind === 'added') added += n(b.text || '');
    else if (b.kind === 'removed') removed += n(b.text || '');
    else if (b.kind === 'changed') for (const p of b.parts || []) { if (p.op === '+') added += n(p.t); else if (p.op === '-') removed += n(p.t); }
  }
  return { added, removed };
}

/**
 * @typedef {{ op: '=' | '-' | '+', t: string }} Part
 * @typedef {{ kind: 'same' | 'changed' | 'removed' | 'added' | 'fold', left: Part[], right: Part[], count?: number }} Row
 */

/**
 * Two versions side by side (ADR 040): one row per paragraph, the older version on the left, the newer on the right.
 * A changed paragraph shows its removed words on the left and its added words on the right. Empty lines are skipped.
 * @param {string} before @param {string} after @returns {Row[]}
 */
export function sideBySide(before, after) {
  /** @type {Row[]} */
  const rows = [];
  for (const b of diffBlocks(before, after)) {
    if (b.kind === 'same') { if (b.text?.trim()) rows.push({ kind: 'same', left: [{ op: '=', t: b.text }], right: [{ op: '=', t: b.text }] }); }
    else if (b.kind === 'removed') { if (b.text?.trim()) rows.push({ kind: 'removed', left: [{ op: '-', t: b.text }], right: [] }); }
    else if (b.kind === 'added') { if (b.text?.trim()) rows.push({ kind: 'added', left: [], right: [{ op: '+', t: b.text }] }); }
    else {
      const parts = b.parts || [];
      rows.push({ kind: 'changed', left: parts.filter(p => p.op !== '+'), right: parts.filter(p => p.op !== '-') });
    }
  }
  return rows;
}

/** Folds runs of unchanged rows into one "fold" row, keeping one row of context next to each change. @param {Row[]} rows */
export function foldRows(rows) {
  const keep = rows.map((r, i) => r.kind !== 'same' || [i - 1, i + 1].some(k => rows[k] && rows[k].kind !== 'same'));
  /** @type {Row[]} */
  const out = [];
  rows.forEach((r, i) => {
    if (keep[i]) { out.push(r); return; }
    const last = out.at(-1);
    if (last?.kind === 'fold') last.count = (last.count || 0) + 1; else out.push({ kind: 'fold', count: 1, left: [], right: [] });
  });
  return out;
}
