// Provenance v1 (HANDOFF Part 2.3, Part 12.2; ADR 008): who wrote which characters of each chapter.
//
// Spans cover a chapter's text exactly once: human | ai-generated | ai-edited | human-edited-ai (+ model). Every save
// through Novel.write diffs the old and new text (one changed region: common prefix and suffix) and marks the new
// part by who wrote it. The record lives in `.margin/inkwright/provenance.json`, keyed by chapter path (moved by
// Novel.movePathEverywhere). If the file was changed outside Inkwright, nothing is guessed: the record is rebuilt
// from History's first step and marked uncertain. A provenance failure never breaks a save.
const STORE = 'inkwright/provenance.json';
const AI = new Set(['ai-generated', 'ai-edited', 'human-edited-ai']);

/** @typedef {{ from: number, to: number, kind: 'human' | 'ai-generated' | 'ai-edited' | 'human-edited-ai', model?: string }} Span */

/** @param {Span[]} spans @returns {Span[]} */
function normalize(spans) {
  /** @type {Span[]} */
  const out = [];
  for (const s of spans.filter(x => x.to > x.from).sort((a, b) => a.from - b.from)) {
    const last = out.at(-1);
    if (last && last.kind === s.kind && (last.model || '') === (s.model || '') && last.to === s.from) last.to = s.to;
    else out.push(s.model ? { from: s.from, to: s.to, kind: s.kind, model: s.model } : { from: s.from, to: s.to, kind: s.kind });
  }
  return out;
}

/**
 * Applies one edit: `removed` characters at `at` replaced by `inserted` characters, written by `who`.
 * @param {Span[]} spans @param {{ at: number, removed: number, inserted: number }} edit @param {'human' | 'ai'} who
 * @param {string} [model] @param {Span['kind']} [force] the kind of the inserted text, when the caller knows it
 */
function apply(spans, { at, removed, inserted }, who, model, force) {
  const end = at + removed;
  const delta = inserted - removed;
  /** @type {Span[]} */
  const out = [];
  let hadAI = false, hadHuman = false;
  for (const s of spans) {
    if (s.from < at) out.push({ ...s, to: Math.min(s.to, at) });
    if (s.to > end) out.push({ ...s, from: Math.max(s.from, end) + delta, to: s.to + delta });
    if (s.to > at && s.from < end) { if (AI.has(s.kind)) hadAI = true; else hadHuman = true; }
  }
  if (inserted > 0) {
    const kind = force || (who === 'human' ? (hadAI ? 'human-edited-ai' : 'human') : (hadHuman ? 'ai-edited' : 'ai-generated'));
    out.push(who === 'ai' || (force && AI.has(force)) ? { from: at, to: at + inserted, kind, model: model || '' } : { from: at, to: at + inserted, kind });
  }
  return normalize(out.map(s => (s.model === '' ? (({ model: _m, ...r }) => r)(s) : s)));
}

/** One changed region between two texts. @param {string} a @param {string} b */
function diff(a, b) {
  let p = 0;
  const max = Math.min(a.length, b.length);
  while (p < max && a.charCodeAt(p) === b.charCodeAt(p)) p++;
  let s = 0;
  while (s < max - p && a.charCodeAt(a.length - 1 - s) === b.charCodeAt(b.length - 1 - s)) s++;
  return { at: p, removed: a.length - p - s, inserted: b.length - p - s };
}

/** What a chapter was before provenance existed: AI if its first History step was AI, else the author's. @param {any} novel @param {string} rel @param {number} length @param {(rel: string) => any} [firstStep] */
function baseline(novel, rel, length, firstStep = r => novel.versions().find((/** @type {any} */ v) => v.path === r)) {
  if (!length) return [];
  let first;
  try { first = firstStep(rel); } catch { /* no history: the author's */ }
  return [first?.kind === 'claude' ? { from: 0, to: length, kind: /** @type {const} */ ('ai-generated') } : { from: 0, to: length, kind: /** @type {const} */ ('human') }];
}

/** @param {any} novel */
function load(novel) {
  const v = novel.load(STORE, null);
  return v && typeof v === 'object' && v.chapters && typeof v.chapters === 'object' ? v : { version: 1, chapters: {} };
}

// AI text the author accepted in the editor (rewrite selection): the next save marks it. Kept in memory only.
/** @type {Map<string, { text: string, model: string }>} */
const expected = new Map();
/** @param {string} rel @param {string} text @param {string} model */
function expect(rel, text, model) { if (text && text.trim()) expected.set(rel, { text, model }); }

/**
 * Called by Novel.write after a save. Never throws.
 * @param {any} novel @param {string} rel @param {string | null} before @param {string} after @param {string} writeKind
 * @param {{ model?: string, kind?: Span['kind'], parts?: { from: number, to: number, model: string }[] } | undefined} meta `parts`: which model wrote which stretch of `after`
 */
function track(novel, rel, before, after, writeKind, meta) {
  try {
    const to = next(novel, rel, before, after, writeKind, meta);
    if (!to) return;
    if (to.accepted) expected.delete(rel);
    novel.store(STORE, to.store);
  } catch {
    // Provenance is a record about the text, never a reason to lose the text: the save already happened.
  }
}

/**
 * The record as it will be after this change, or null when it stays as it is; `accepted`: AI text the author took is part of it.
 * Writes nothing. @type {(...a: Parameters<typeof track>) => { store: any, accepted: boolean } | null}
 */
function next(novel, rel, before, after, writeKind, meta) {
  if (!/\.md$/i.test(rel)) return null;
  const store = load(novel);
  let rec = store.chapters[rel];
  // A renamed chapter arrives as a "new" file whose moved record already fits it.
  if (before == null && rec && rec.length === after.length) return null;
  if (!rec || (before != null && rec.length !== before.length)) {
    rec = { spans: baseline(novel, rel, before?.length || 0), length: before?.length || 0, ...(rec && before != null ? { uncertain: true } : {}) };
  }
  const who = meta || writeKind === 'claude' ? 'ai' : 'human';
  const model = meta?.model || (writeKind === 'claude' ? 'claude' : undefined);
  const d = diff(before || '', after);
  let spans = rec.spans;
  const exp = who === 'human' ? expected.get(rel) : null;
  const ins = after.slice(d.at, d.at + d.inserted);
  const k = exp ? ins.indexOf(exp.text) : -1, accepted = !!exp && k >= 0;
  if (exp && accepted) {
    const removedHuman = rec.spans.some((/** @type {Span} */ s) => s.to > d.at && s.from < d.at + d.removed && !AI.has(s.kind));
    spans = apply(spans, { at: d.at, removed: d.removed, inserted: d.inserted }, 'human');
    const aiKind = removedHuman || d.removed === 0 ? 'ai-edited' : 'ai-generated';
    spans = apply(spans, { at: d.at + k, removed: exp.text.length, inserted: exp.text.length }, 'ai', exp.model, aiKind);
  } else {
    spans = apply(spans, d, who, model, meta?.kind);
    for (const p of meta?.parts || []) spans = apply(spans, { at: p.from, removed: p.to - p.from, inserted: p.to - p.from }, 'ai', p.model, meta?.kind);
  }
  store.chapters[rel] = { ...rec, spans, length: after.length };
  return { store, accepted };
}

/** The spans of a chapter now (baseline when there is no record that fits). @param {any} novel @param {string} rel @returns {Span[]} */
function spans(novel, rel) {
  const text = novel.read(rel);
  const rec = load(novel).chapters[rel];
  return rec && rec.length === text.length ? rec.spans : baseline(novel, rel, text.length);
}

/** Shares of one chapter. @param {any} novel @param {string} rel @param {any} [store] the record, when it is already loaded @param {(rel: string) => any} [firstStep] */
function share(novel, rel, store = load(novel), firstStep) {
  const text = novel.read(rel);
  const rec = store.chapters[rel];
  /** @type {Span[]} */
  const list = rec && rec.length === text.length ? rec.spans : baseline(novel, rel, text.length, firstStep);
  const len = text.length || 1;
  const by = (/** @type {string} */ k) => list.filter(s => s.kind === k).reduce((a, s) => a + s.to - s.from, 0);
  const gen = by('ai-generated'), hea = by('human-edited-ai'), edited = by('ai-edited');
  return {
    path: rel, length: text.length,
    aiShare: round((gen + hea) / len), assisted: round(edited / len),
    models: [...new Set(list.filter(s => s.model).map(s => /** @type {string} */ (s.model)))],
    uncertain: !!rec?.uncertain || !rec || rec.length !== text.length,
  };
}
// A trace never becomes "nothing" and never "everything": what is told to the platforms depends on whether there is any (ADR 131).
const round = (/** @type {number} */ x) => (x <= 0 ? 0 : x >= 1 ? 1 : Math.min(0.999, Math.max(0.001, Math.round(x * 1000) / 1000)));

// Royal Road makes an exception for a "negligible" amount and gives no number. Below this share the exception is mentioned.
const SMALL = 0.05;
const SMALL_NOTE = 'Note: a small part of this chapter was written with an AI tool.';

/**
 * Platform hints (HANDOFF Part 2.3). KDP was checked against its Content Guidelines (2026): AI-generated text must
 * be disclosed and stays AI-generated after edits; AI-assisted editing of the author's own text need not be.
 * The same page counts pictures (cover and inside) and translations made by an AI tool; read again on 2026-12-23.
 * Royal Road and Scribble Hub pages could not be read automatically: their hints follow the HANDOFF and the author's
 * comparison of 2026-12-24, and say so (resources/platform-rules.json).
 * @param {{ aiShare: number, assisted: number }} s @param {number} [pictures] pictures in the novel made with an image model
 * @param {{ path: string, aiShare: number, uncertain: boolean }[]} [chapters]
 */
function hints(s, pictures = 0, chapters = []) {
  /** @type {{ platform: string, level: string, text: string, note?: string, chapters?: string[] }[]} */
  const out = [];
  if (pictures) out.push({ platform: 'KDP', level: 'disclose', text: `This novel has ${pictures === 1 ? 'a picture' : `${pictures} pictures`} made with AI. If one goes on the cover or into the book, tell KDP about AI images too. Edits don’t change this.` });
  const guessed = chapters.filter(c => c.uncertain).length;
  if (guessed) out.push({ platform: 'All', level: 'estimate', text: `${guessed} of ${chapters.length} chapters ${guessed === 1 ? 'is an estimate' : 'are estimates'}: Inkwright did not see all of the writing. If an AI wrote part of them, count that too.` });
  if (!s.aiShare && !s.assisted) return [...out, { platform: 'All', level: 'none', text: 'No AI text is recorded here.' }];
  if (s.aiShare > 0) {
    out.push({ platform: 'Royal Road', level: 'generated', text: 'Contains AI-generated prose: use Royal Road’s AI-Generated tag (check the current rules on Royal Road).' });
    if (s.aiShare <= SMALL) out.push({ platform: 'Royal Road', level: 'small', note: SMALL_NOTE, chapters: chapters.filter(c => c.aiShare > 0).map(c => c.path),
      text: 'For a negligible amount of AI text, Royal Road also allows the AI-Assisted tag, with a note on each chapter that has some. It gives no number for “negligible”; when in doubt, use AI-Generated.' });
    out.push({ platform: 'KDP', level: 'disclose', text: 'Contains AI-generated text: tell KDP when you publish (its AI content question). Edits don’t change this.' });
  } else {
    out.push({ platform: 'Royal Road', level: 'assisted', text: 'Only AI edits of your own text: Royal Road’s AI-Assisted tag fits (check the current rules on Royal Road).' });
    out.push({ platform: 'KDP', level: 'none', text: 'AI-assisted editing of your own text doesn’t need to be disclosed to KDP.' });
  }
  out.push({ platform: 'Royal Road', level: 'detector', text: 'Royal Road is said to check chapters with an AI detector, and text an AI only polished can be flagged too. This comes from a report and is not checked. Inkwright can stop all AI changes to your own text: Settings › Editor › Only point out, never rewrite.' });
  if (s.aiShare > 0.5) out.push({ platform: 'Scribble Hub', level: 'warn', text: 'More than half of this was written by AI. Scribble Hub rejects stories created mostly by AI (check its current rules).' });
  return out;
}

/** Every chapter and the whole book (weighted by length). @param {any} novel @param {number} [pictures] pictures made with an image model */
function summary(novel, pictures = 0) {
  const store = load(novel);
  /** @type {Map<string, any> | undefined} */
  let firsts;
  const firstStep = (/** @type {string} */ rel) => {
    if (!firsts) { firsts = new Map(); for (const v of novel.versions()) if (!firsts.has(v.path)) firsts.set(v.path, v); }
    return firsts.get(rel);
  };
  const chapters = novel.chapters().map((/** @type {any} */ c) => share(novel, c.path, store, firstStep));
  const total = chapters.reduce((/** @type {number} */ a, /** @type {any} */ c) => a + c.length, 0) || 1;
  const book = {
    aiShare: round(chapters.reduce((/** @type {number} */ a, /** @type {any} */ c) => a + c.aiShare * c.length, 0) / total),
    assisted: round(chapters.reduce((/** @type {number} */ a, /** @type {any} */ c) => a + c.assisted * c.length, 0) / total),
  };
  return { chapters, book, hints: hints(book, pictures, chapters) };
}

module.exports = { STORE, apply, diff, track, next, spans, share, hints, summary, expect, baseline };
