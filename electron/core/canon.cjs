// What the AI must keep to (ADR 045). The writing brief (.margin/brief.md) is made by the planning session and only
// changes when it runs; the author's own edits to the Story Bible and Series Planning come after it. `changes()` gives
// those edits, so the director and the writers see them, and they win over the brief.
const DOCS = ['Story Bible.md', 'Series Planning.md'];
const MAX = 4000;
/** A gap the export marked (ADR 077): "- **To fill:** Want: …". It says what is missing, so no AI may read it as a fact. */
const GAP = /^\s*(?:[-*+]\s+)?\*\*To fill:\*\*\s*(.*)$/;
/** Lines, also of a file with Windows line endings: with the \r left on, no heading and no gap was found. @param {string} text */
const linesOf = text => String(text).split(/\r?\n/);
/** A secret of the author's (ADR 171): "- **Secret:** …", also "**Secrets** (who knows what): …" as in the template. */
const SECRET = /^(?:(?:[-*+]|\d+[.)])\s+)?(\*\*|__|\*|_)?secrets?\s*(?:\([^)]*\))?\s*(?::\s*\1|\1\s*(?:\([^)]*\))?\s*:)\s*/i;
/** A heading that is switched off (ADR 171): "### Romance (resting since chapter 212)". */
const RESTING = /\s*\(resting(?:\s+since\b[^)]*)?\)\s*(?=[*_]*\s*#*\s*$)/i;
/** What a Claude that opens the files itself is told about the two marks. */
const MARKS = 'Two marks of the author in these files: everything under a heading that ends in "(resting since chapter N)" is switched off. Don\'t use it, don\'t bring it up and don\'t change it unless the author asks about it. A line that starts with "Secret:" is known to the author only: you may use it to advise them, but never put it into a chapter or hint at it there.';

/**
 * What each line is: '' (open), 'gap', 'secret' or 'resting'. A secret takes along the rest of its paragraph or list entry
 * and what is indented under it; a resting heading everything down to the next heading of its depth or higher.
 * @param {string[]} lines
 */
function marksOf(lines) {
  const bare = lines.map(l => l.replace(/^\s*(?:>\s?)+/, '').replace(/\t/g, '    ')), indent = (/** @type {string} */ l) => l.length - l.trimStart().length;
  const item = (/** @type {string} */ l) => /^\s*(?:[-*+]|\d+[.)])\s/.test(l), blank = (/** @type {number} */ i) => !(bare[i] || '').trim();
  /** @type {string[]} */
  const out = [];
  let fenceEnd = -1, rest = 0;   // a fence that is never closed is none
  /** @type {{ at: number, list: boolean, empty: boolean } | null} the secret we are in */
  let secret = null;
  for (let i = 0; i < lines.length; i++) {
    const l = bare[i] || '', fenced = i <= fenceEnd;
    if (!fenced && /^\s*```/.test(l)) fenceEnd = Math.max(fenceEnd, lines.findIndex((x, k) => k > i && /^\s*(?:>\s?)*\s*```/.test(x)));
    const h = fenced || i <= fenceEnd ? null : l.match(/^(#{1,6})\s+\S/), depth = (h?.[1] || '').length;
    if (h) { secret = null; if (rest && depth <= rest) rest = 0; if (!rest && RESTING.test(l)) rest = depth; }
    if (rest) { out.push('resting'); continue; }
    if (GAP.test(l)) { secret = null; out.push('gap'); continue; }
    if (secret && !blank(i)) {
      const deeper = indent(l) > secret.at, next = !blank(i - 1);
      const mine = secret.list ? deeper || (next && !item(l) && !/^\s*(?:\*\*|__)[^*_]+(?:\*\*|__)/.test(l))
        : item(l) ? secret.empty || (deeper && next) : (next && !/^\s*(?:\*\*|__)[^*_]+(?::\s*(?:\*\*|__)|(?:\*\*|__)\s*:)/.test(l)) || (secret.empty && deeper);
      if (!mine) secret = null;
    }
    /** @type {RegExpMatchArray | null} */
    const m = secret || h ? null : l.trimStart().match(SECRET);
    if (m) secret = { at: indent(l), list: item(l), empty: l.trimStart().length === m[0].length };
    out.push(secret && !blank(i) ? 'secret' : '');
  }
  return out;
}
/**
 * The text as an AI may read it: never a marked gap or a block that rests. Secrets stay out too, unless the call only plans
 * or advises (`secrets: true`); a call that writes prose never gets them. @param {string} text @param {{ secrets?: boolean }} [o]
 */
function known(text, { secrets = false } = {}) {
  const lines = linesOf(text), marks = marksOf(lines);
  return lines.filter((_, i) => !marks[i] || (secrets && marks[i] === 'secret')).join('\n');
}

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

/** The facts of a document, each with the headings it sits under. @param {string} text @param {{ secrets?: boolean }} [o] see known() */
function facts(text, o = {}) {
  /** @type {string[]} */
  const path = [];
  /** @type {{ key: string, where: string, line: string }[]} */
  const out = [];
  for (const raw of linesOf(known(text, o))) {
    const h = raw.match(/^(#{1,4})\s+(.*)$/);
    if (h) { const depth = (h[1] || '#').length; path.length = depth - 1; path[depth - 1] = norm(h[2] || ''); continue; }
    const line = norm(raw);
    if (skip(line)) continue;
    out.push({ key: line.toLowerCase(), where: path.filter(Boolean).slice(1).join(' › '), line });
  }
  return out;
}

/** The headings of a document that rest, and the lines under them. @param {string} text */
function restingIn(text) {
  const lines = linesOf(text), marks = marksOf(lines), at = lines.filter((_, i) => marks[i] === 'resting');
  return { titles: at.filter(l => /^#{1,6}\s/.test(l) && RESTING.test(l)).map(l => norm(l.replace(/^#+\s+/, '').replace(RESTING, ''))), lines: new Set(at.map(l => norm(l).toLowerCase().replace(SECRET, ''))) };
}

/**
 * The author's edits since the brief was made: added or changed lines, and lines they removed (no longer true).
 * Empty when there is no brief (the AI then reads the Story Bible itself) or nothing was edited.
 * What the author made a secret or put to rest is not "no longer true": the director hears that it is one now, the writer nothing.
 * @param {any} novel @param {{ secrets?: boolean, skip?: (f: { where: string, line: string }) => boolean }} [o] see known(); `skip`: facts the call gets in another way @returns {string}
 */
function changes(novel, { secrets = false, skip } = {}) {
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
    const b = facts(base, { secrets }), n = facts(now, { secrets }), all = facts(now, { secrets: true });
    const open = (/** @type {string} */ key) => key.replace(SECRET, '');
    const had = new Set(b.map(f => f.key)), has = new Set(all.map(f => open(f.key)));
    const asleep = restingIn(now), hides = new Set(secrets ? [] : all.filter(f => SECRET.test(f.key)).map(f => f.where));
    const doc = rel.replace(/\.md$/, '');
    for (const f of n) if (!had.has(f.key) && !skip?.(f)) (builders.has(f.key) ? exported : out).push(`- ${doc}${f.where ? ` › ${f.where}` : ''}: ${f.line}`);
    const gone = b.filter(f => !has.has(open(f.key)) && !asleep.lines.has(open(f.key)));
    const rests = (/** @type {string} */ where) => asleep.titles.find(t => where.toLowerCase().split(' › ').includes(t.toLowerCase()));
    for (const t of new Set(gone.concat(b.filter(f => asleep.lines.has(open(f.key)))).map(f => rests(f.where)))) if (t) out.push(`- RESTING, not part of the story for now (${doc}): ${t}`);
    for (const f of gone) if (!rests(f.where) && !hides.has(f.where)) out.push(`- REMOVED, no longer true (${doc}${f.where ? ` › ${f.where}` : ''}): ${f.line}`);
  }
  const text = [...out, ...exported].join('\n');
  return text.length > MAX ? `${text.slice(0, text.lastIndexOf('\n', MAX))}\n- (more changes: see the Story Bible)` : text;
}

module.exports = { changes, facts, known, marksOf, GAP, SECRET, RESTING, MARKS, DOCS };
