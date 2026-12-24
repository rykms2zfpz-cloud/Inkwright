// What the AI must keep to (ADR 045). The writing brief (.margin/brief.md) is made by the planning session and only
// changes when it runs; the author's own edits to the Story Bible and Series Planning come after it. `changes()` gives
// those edits, so the director and the writers see them, and they win over the brief.
const DOCS = ['Story Bible.md', 'Series Planning.md'];
const MAX = 4000;
/** A gap the export marked (ADR 077): "- **To fill:** Want: …". It says what is missing, so no AI may read it as a fact. */
const GAP = /^\s*(?:[-*+]\s+)?\*\*To fill:\*\*\s*(.*)$/;
/** Lines, also of a file with Windows line endings: with the \r left on, no heading and no gap was found. @param {string} text */
const linesOf = text => String(text).split(/\r?\n/);
/** The text without the marked gaps. @param {string} text */
const known = text => linesOf(text).filter(l => !GAP.test(l)).join('\n');

/** The planning session's last rendering of a document (the base the author edited). @param {any} novel @param {string} rel */
function baseOf(novel, rel) {
  const saved = novel.readData(`planning-base/${rel}`);
  if (saved) return saved;
  const last = [...novel.versions()].reverse().find((/** @type {any} */ v) => v.path === rel && v.kind === 'planning');
  return last ? novel.versionText(last) : null;
}

/** A line as a fact: no list marker, bold or table pipes, spaces collapsed. @param {string} l */
const norm = l => l.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '').replace(/\*\*|__/g, '').replace(/^\||\|$/g, '').replace(/\s*\|\s*/g, ' | ').replace(/\s+/g, ' ').trim();
const skip = (/** @type {string} */ l) => !l || /^(?:[-*_]\s*){3,}$/.test(l) || /^\|?\s*:?-{3,}/.test(l) || /^>?\s*_?\(?(?:not decided|none yet|tbd)\b/i.test(l);

/** The facts of a document, each with the headings it sits under. @param {string} text */
function facts(text) {
  /** @type {string[]} */
  const path = [];
  /** @type {{ key: string, where: string, line: string }[]} */
  const out = [];
  for (const raw of linesOf(text)) {
    const h = raw.match(/^(#{1,4})\s+(.*)$/);
    if (h) { const depth = (h[1] || '#').length; path.length = depth - 1; path[depth - 1] = norm(h[2] || ''); continue; }
    const line = norm(raw);
    if (skip(line) || GAP.test(raw)) continue;
    out.push({ key: line.toLowerCase(), where: path.filter(Boolean).slice(1).join(' › '), line });
  }
  return out;
}

/**
 * The author's edits since the brief was made: added or changed lines, and lines they removed (no longer true).
 * Empty when there is no brief (the AI then reads the Story Bible itself) or nothing was edited.
 * @param {any} novel @returns {string}
 */
function changes(novel) {
  if (!novel.readData('brief.md')) return '';
  /** @type {string[]} */
  const out = [];
  /** @type {string[]} */
  const exported = [];
  // lines the builders exported (ADR 076) come after the author's own edits, so those are never crowded out
  const builders = new Set(facts(require('../builders/storyBible.cjs').exported(novel)).map(f => f.key));
  for (const rel of DOCS) {
    if (!novel.exists(rel)) continue;
    const base = baseOf(novel, rel);
    const now = novel.read(rel);
    if (base == null || base === now) continue;
    const b = facts(base), n = facts(now);
    const had = new Set(b.map(f => f.key)), has = new Set(n.map(f => f.key));
    const doc = rel.replace(/\.md$/, '');
    for (const f of n) if (!had.has(f.key)) (builders.has(f.key) ? exported : out).push(`- ${doc}${f.where ? ` › ${f.where}` : ''}: ${f.line}`);
    for (const f of b) if (!has.has(f.key)) out.push(`- REMOVED, no longer true (${doc}${f.where ? ` › ${f.where}` : ''}): ${f.line}`);
  }
  const text = [...out, ...exported].join('\n');
  return text.length > MAX ? `${text.slice(0, text.lastIndexOf('\n', MAX))}\n- (more changes: see the Story Bible)` : text;
}

module.exports = { changes, facts, known, GAP, DOCS };
