// Whole-book outline (author's list 2026-12-14; ADR 038): every chapter from the next one to the last, each with a
// title and the things that must happen in it, without writing scenes. Claude or a local model makes it, a batch of
// chapters at a time (one arc, or ten chapters), each batch seeing the plan, what is written so far and the outline
// before it. The result is a draft in `.margin/inkwright/outline.json`; nothing changes until the author uses it.
// "Use this outline" turns it into the roadmap's chapter cards, which "Write chapter" and the local writer follow one
// card per chapter. The cards it replaces are kept in the outline file, so they can be brought back.
//
// The AI call comes in as `ask(o)` → parsed JSON, so everything here runs offline in tests.
const FILE = 'inkwright/outline.json';
const BATCH = 10;
const MAX_CHAPTERS = 400;

const SCHEMA = { type: 'object', properties: { chapters: { type: 'array', items: { type: 'object', properties: {
  number: { type: 'integer' }, title: { type: 'string' }, happens: { type: 'array', items: { type: 'string' } }, purpose: { type: 'string' },
}, required: ['number', 'title', 'happens'] } } }, required: ['chapters'] };

const SYSTEM = `You outline a web novel chapter by chapter for its author. For each chapter give a short working title and the 2–5 important things that must happen in it (events, decisions, reveals, turns in a relationship, a thread planted or paid off), plus one sentence on why the chapter matters. Do not write scenes, prose or dialogue. Keep canon, keep cause and effect from chapter to chapter, pace the arc (rising stakes, a midpoint turn, a climax near the arc's end), and give every chapter a real change. Use the names from the plan. Reply only with JSON.`;

/** Arc spans like "Chapters 1–20", "Ch. 21-45". @param {string} span @returns {[number, number] | null} */
function parseSpan(span) {
  const m = String(span || '').match(/(\d+)\s*(?:[–—-]|to)\s*~?(\d+)/i);
  return m && +m[2] >= +m[1] ? [+m[1], +m[2]] : null;
}

/** The planned number of chapters: from "Total length" ("~120 chapters"), else the last arc's end. @param {any} setup */
function plannedChapters(setup) {
  const len = String(setup?.values?.['plan.length']?.value ?? setup?.values?.['plan.length'] ?? '');
  const m = len.replace(/,/g, '').match(/(\d+)\s*(?:chapters?|ch\b|kapitel)/i);
  if (m) return Math.min(MAX_CHAPTERS, +m[1]);
  const ends = (setup?.lists?.arcs || []).map((/** @type {any} */ a) => parseSpan(a.fields?.span)?.[1] || 0);
  return ends.length && Math.max(...ends) > 0 ? Math.min(MAX_CHAPTERS, Math.max(...ends)) : null;
}

/**
 * The batches to ask for, from chapter `from` to `total`: one per arc (split into tens), or tens without arcs.
 * @param {any} setup @param {number} from @param {number} total
 * @returns {{ from: number, to: number, arc: string }[]}
 */
function batches(setup, from, total) {
  /** @type {{ from: number, to: number, arc: string }[]} */
  const out = [];
  const arcs = (setup?.lists?.arcs || []).map((/** @type {any} */ a) => ({ name: a.name, text: [a.name, ...Object.values(a.fields || {})].filter(Boolean).join(' — '), span: parseSpan(a.fields?.span) }));
  for (let n = from; n <= total;) {
    const arc = arcs.find((/** @type {any} */ a) => a.span && n >= a.span[0] && n <= a.span[1]);
    const end = Math.min(total, arc ? arc.span[1] : total, n + BATCH - 1);
    out.push({ from: n, to: end, arc: arc ? arc.text : '' });
    n = end + 1;
  }
  return out;
}

/** @param {any} c */
const line = c => `${c.number}. ${c.title}: ${(c.happens || []).join('; ')}`;

/**
 * Makes the outline. input: { plan (the planner digest or brief), written ([{ number, title, summary }]), setup,
 * from (the next chapter number), total }. deps: { ask, onStage?, signal?, by }.
 * Returns the draft (also saved): { version, by, created, from, total, chapters, warnings }.
 * @param {any} novel @param {any} input @param {{ ask: (o: any) => Promise<any>, onStage?: (m: string) => void, signal?: AbortSignal, by: string }} deps
 */
async function generate(novel, input, deps) {
  const from = Math.max(1, Math.round(Number(input.from) || 1));
  const total = Math.min(MAX_CHAPTERS, Math.round(Number(input.total) || 0));
  if (!total || total < from) throw Object.assign(new Error(`Say how many chapters the book has (at least ${from}).`), { code: 'OUTLINE_LENGTH' });
  /** @type {any[]} */
  const chapters = [];
  /** @type {string[]} */
  const warnings = [];
  const parts = batches(input.setup, from, total);
  const written = (input.written || []).map((/** @type {any} */ e) => `${e.number}. ${e.title}: ${e.summary || ''}`);
  for (const [i, b] of parts.entries()) {
    if (deps.signal?.aborted) throw Object.assign(new Error('Cancelled'), { cancelled: true });
    deps.onStage?.(`Outlining chapters ${b.from}–${b.to} of ${total} (part ${i + 1} of ${parts.length})`);
    // earlier outline: the last 15 chapters in full, the rest by title
    const before = chapters.slice(0, -15).map(c => `${c.number}. ${c.title}`).concat(chapters.slice(-15).map(line));
    const prompt = [
      `THE PLAN:\n${String(input.plan || '').slice(0, 24000)}`,
      written.length ? `ALREADY WRITTEN (canon; continue from here):\n${written.slice(-40).join('\n')}` : '',
      before.length ? `THE OUTLINE SO FAR (continue it; do not repeat it):\n${before.join('\n')}` : '',
      b.arc ? `THIS PART BELONGS TO THE ARC: ${b.arc}` : '',
      input.note ? `THE AUTHOR'S WISHES FOR THE OUTLINE: ${input.note}` : '',
      `Outline chapters ${b.from} to ${b.to} of ${total}${b.to === total ? ' (the last chapter ends the book: pay off the main threads)' : ''}. Return JSON: "chapters": one entry per chapter number from ${b.from} to ${b.to}, each { "number", "title", "happens": [2–5 short items], "purpose": one sentence }.`,
    ].filter(Boolean).join('\n\n');
    const r = await deps.ask({ purpose: 'outline', system: SYSTEM, prompt, schema: SCHEMA, signal: deps.signal });
    const got = new Map((r?.chapters || []).filter((/** @type {any} */ c) => c && Number.isInteger(+c.number)).map((/** @type {any} */ c) => [+c.number, c]));
    for (let n = b.from; n <= b.to; n++) {
      const c = got.get(n);
      if (!c) { warnings.push(`Chapter ${n} came back empty; fill it in or outline again.`); }
      chapters.push({ number: n, title: String(c?.title || `Chapter ${n}`).trim().slice(0, 120),
        happens: (Array.isArray(c?.happens) ? c.happens : []).map(String).map(x => x.trim()).filter(Boolean).slice(0, 6),
        purpose: String(c?.purpose || '').trim().slice(0, 400), ...(b.arc ? { arc: b.arc.split(' — ')[0] } : {}) });
    }
  }
  const draft = { version: 1, status: 'draft', by: deps.by, created: new Date().toISOString(), from, total, chapters, warnings, note: String(input.note || ''),
    replaced: novel.load(FILE, null)?.replaced || null };
  novel.store(FILE, draft);
  return draft;
}

/** The saved outline (draft or used), or null. @param {any} novel */
function load(novel) { const o = novel.load(FILE, null); return o && o.version === 1 && Array.isArray(o.chapters) ? o : null; }

/** The author's edits to one chapter of the draft. @param {any} novel @param {number} number @param {{ title?: string, happens?: string[], purpose?: string }} patch */
function edit(novel, number, patch) {
  const o = load(novel);
  if (!o) throw Object.assign(new Error('There is no outline yet.'), { code: 'OUTLINE_NONE' });
  o.chapters = o.chapters.map((/** @type {any} */ c) => c.number !== number ? c : {
    ...c, ...(patch.title != null ? { title: String(patch.title).slice(0, 120) } : {}),
    ...(patch.happens ? { happens: patch.happens.map(String).map(x => x.trim()).filter(Boolean).slice(0, 8) } : {}),
    ...(patch.purpose != null ? { purpose: String(patch.purpose).slice(0, 400) } : {}), edited: true });
  novel.store(FILE, o);
  return o;
}

/** A chapter card's text: what must happen, then why. @param {any} c */
function synopsis(c) { return [c.happens?.length ? `Must happen: ${c.happens.join('; ')}.` : '', c.purpose].filter(Boolean).join(' '); }

/**
 * Turns the outline into the roadmap's chapter cards (one per chapter, in order). The cards it replaces are kept in
 * the outline file. Chapters already written by now are skipped.
 * @param {any} novel
 */
function apply(novel) {
  const o = load(novel);
  if (!o) throw Object.assign(new Error('There is no outline yet.'), { code: 'OUTLINE_NONE' });
  const next = novel.chapters().length + 1;
  const map = novel.load('roadmap.json', null) || { version: 1, nodes: [], links: [], cards: [] };
  const replaced = map.cards || [];
  map.cards = o.chapters.filter((/** @type {any} */ c) => c.number >= next).map((/** @type {any} */ c) => ({ id: `card-outline-${c.number}`, title: c.title, synopsis: synopsis(c), order: c.number, origin: 'outline' }));
  novel.store('roadmap.json', map);
  novel.store(FILE, { ...o, status: 'used', used: new Date().toISOString(), replaced: o.replaced || replaced });
  return { cards: map.cards.length, replaced: replaced.length };
}

/** Brings back the chapter cards from before the outline was used. @param {any} novel */
function restore(novel) {
  const o = load(novel);
  if (!o?.replaced) throw Object.assign(new Error('There are no earlier chapter cards to bring back.'), { code: 'OUTLINE_NONE' });
  const map = novel.load('roadmap.json', null) || { version: 1, nodes: [], links: [], cards: [] };
  map.cards = o.replaced;
  novel.store('roadmap.json', map);
  novel.store(FILE, { ...o, status: 'draft', replaced: null });
  return { cards: map.cards.length };
}

module.exports = { generate, load, edit, apply, restore, batches, plannedChapters, parseSpan, synopsis, SCHEMA, FILE };
