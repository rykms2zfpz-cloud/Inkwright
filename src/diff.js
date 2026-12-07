// A readable diff for the review of Claude agent changes (ADR 033): paragraphs first, then words inside a changed
// paragraph. LCS on paragraphs, then on the words of each replaced pair, keeps it fast for whole chapters.

/** Longest common subsequence as a list of ops. @param {string[]} a @param {string[]} b */
function lcs(a, b) {
  const n = a.length, m = b.length;
  // Too big for a table (two very long, very different texts): fall back to "all removed, all added".
  if (n * m > 4_000_000) return [...a.map(t => ({ op: '-', t })), ...b.map(t => ({ op: '+', t }))];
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

/** Words with the spaces after them, so joining the parts gives the text back. @param {string} s */
const words = s => s.match(/\S+\s*|\s+/g) || [];

/**
 * Blocks to show: unchanged paragraphs (folded by the view), removed, added, and changed paragraphs as word parts.
 * @param {string} before @param {string} after
 * @returns {{ kind: 'same' | 'removed' | 'added' | 'changed', text?: string, parts?: { op: '=' | '-' | '+', t: string }[] }[]}
 */
export function diffBlocks(before, after) {
  const a = String(before || '').split(/\n/), b = String(after || '').split(/\n/);
  const ops = lcs(a, b);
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
