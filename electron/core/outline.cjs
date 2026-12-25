// The story outline (ADR 038, top-down since ADR 046). Optional. The author (or Claude, or a local model) works the
// story out from big to small before anything is written: first the whole story in one summary, then each arc
// (its chapters and a summary), then each chapter (title, a short summary, what must happen in it). Every level grows
// from the one above it and can be edited by hand; when a level changes, the ones below are marked as possibly out of
// date, never overwritten. With "Writers follow this outline" on, the chapter writers look up chapter N here, with
// the chapters around it, the arc and the story (see `guide`), so the book doesn't drift.
//
// Kept in `.margin/inkwright/outline.json`. Version 1 (chapters only, ADR 038) is read as version 2 without a story
// or arcs. The AI call comes in as `ask(o)` → parsed JSON, so everything here runs offline in tests.
const recall = require('./recall.cjs');
const FILE = 'inkwright/outline.json';
const BATCH = 10;
const MAX_CHAPTERS = 5000;   // long web serials run to thousands of chapters (author, 2026-12-15: 1,500)

const STORY_SCHEMA = { type: 'object', properties: { summary: { type: 'string' } }, required: ['summary'] };
const ARCS_SCHEMA = { type: 'object', properties: { arcs: { type: 'array', items: { type: 'object', properties: {
  name: { type: 'string' }, from: { type: 'integer' }, to: { type: 'integer' }, summary: { type: 'string' },
}, required: ['name', 'from', 'to', 'summary'] } } }, required: ['arcs'] };
const SCHEMA = { type: 'object', properties: { chapters: { type: 'array', items: { type: 'object', properties: {
  number: { type: 'integer' }, title: { type: 'string' }, summary: { type: 'string' }, happens: { type: 'array', items: { type: 'string' } }, purpose: { type: 'string' },
}, required: ['number', 'title', 'summary', 'happens'] } } }, required: ['chapters'] };

const RULES = 'Keep the plan exactly (it is canon): names, ages, relationships, powers and their costs, places, what is already written. Where the plan leaves room, invent boldly: prefer the surprising choice that still follows from the characters over the obvious one. Keep cause and effect. Do not write scenes, prose or dialogue. Reply only with JSON.';
const STORY_SYSTEM = `You work out the whole story of a web novel for its author, from the first chapter to the last, before it is written. ${RULES}`;
const ARCS_SYSTEM = `You split a web novel's story into its arcs for its author: each arc a stretch of chapters with its own goal, rising stakes and a climax near its end, each ending on a real change. ${RULES}`;
const CHECK_SCHEMA = { type: 'object', properties: { conflicts: { type: 'array', items: { type: 'object', properties: {
  number: { type: 'integer' }, problem: { type: 'string' }, fix: { type: 'string' },
}, required: ['number', 'problem', 'fix'] } } }, required: ['conflicts'] };
const CHECK_SYSTEM = 'You check a web novel\'s chapter outline against its canon for the author: the Story Bible, the whole story and the arc the chapters belong to. List only real contradictions: a fact, name, age, power, rule or relationship that differs from the Story Bible; an event the story or arc summary rules out, or one it needs that the chapters make impossible. New inventions that fit are not contradictions. Reply only with JSON.';
/** Characters the prompt may use when the caller gives no budget (Claude reads far more than this). */
const DEFAULT_BUDGET = 400000;

const SYSTEM = `You outline a web novel chapter by chapter for its author. For each chapter give a short working title, a summary of what happens in 2–4 sentences, the 2–5 important things that must happen in it (events, decisions, reveals, turns in a relationship, a thread planted or paid off), and one sentence on why the chapter matters. Follow the story and arc summaries you are given: together the chapters must make the arc happen. Pace the arc (rising stakes, a midpoint turn, a climax near the arc's end) and give every chapter a real change. Use the names from the plan. ${RULES}`;

const err = (/** @type {string} */ m, code = 'OUTLINE') => Object.assign(new Error(m), { code });
/** The chapter count asked for; a count over the limit is refused. @param {any} n */
function count(n) {
  const t = Math.round(Number(n) || 0);
  if (t > MAX_CHAPTERS) throw err(`The outline goes up to ${MAX_CHAPTERS.toLocaleString('en')} chapters.`, 'OUTLINE_LENGTH');
  return t;
}
const cancelled = () => Object.assign(new Error('Cancelled'), { cancelled: true });
const clean = (/** @type {any} */ s, n = 4000) => String(s ?? '').trim().slice(0, n);

/** Arc spans like "Chapters 1–20", "Ch. 21-45". @param {string} span @returns {[number, number] | null} */
function parseSpan(span) {
  const m = String(span || '').match(/(\d+)\s*(?:[–—-]|to)\s*~?(\d+)/i);
  const a = Number(m?.[1]), b = Number(m?.[2]);
  return m && b >= a ? [a, b] : null;
}

/** The planned number of chapters: from "Total length" ("~120 chapters"), else the last arc's end. @param {any} setup */
function plannedChapters(setup) {
  const len = String(setup?.values?.['plan.length']?.value ?? setup?.values?.['plan.length'] ?? '');
  const m = len.replace(/,/g, '').match(/(\d+)\s*(?:chapters?|ch\b|kapitel)/i);
  if (m) return Math.min(MAX_CHAPTERS, Number(m[1]));
  const ends = (setup?.lists?.arcs || []).map((/** @type {any} */ a) => parseSpan(a.fields?.span)?.[1] || 0);
  return ends.length && Math.max(...ends) > 0 ? Math.min(MAX_CHAPTERS, Math.max(...ends)) : null;
}

/** The plan's own arcs (Planner), with their chapter spans. @param {any} setup */
function planArcs(setup) {
  return (setup?.lists?.arcs || []).map((/** @type {any} */ a) => ({ name: String(a.name), text: [a.name, ...Object.values(a.fields || {})].filter(Boolean).join(' — '), span: parseSpan(a.fields?.span) }));
}

/**
 * The batches to ask for, from chapter `from` to `total`: one per arc (split into tens), or tens without arcs.
 * `arcs` (the outline's own arcs) win over the plan's arcs.
 * @param {any} setup @param {number} from @param {number} total @param {any[]} [arcs]
 * @returns {{ from: number, to: number, arc: string, index: number }[]}
 */
function batches(setup, from, total, arcs) {
  /** @type {{ from: number, to: number, arc: string, index: number }[]} */
  const out = [];
  const list = arcs?.length ? arcs.map(a => ({ name: a.name, text: a.name, span: [a.from, a.to] })) : planArcs(setup);
  for (let n = from; n <= total;) {
    const index = list.findIndex((/** @type {any} */ a) => a.span && n >= a.span[0] && n <= a.span[1]);
    const arc = list[index];
    const end = Math.min(total, arc ? arc.span[1] : total, n + BATCH - 1);
    out.push({ from: n, to: end, arc: arc ? arc.text : '', index });
    n = end + 1;
  }
  return out;
}

/**
 * Joins the parts of a prompt and shortens them to `budget` characters, the lowest `keep` first. A part never goes below its `floor` (a share of the budget) while another can still
 * give; only then it does. How a part is shortened: 'notes' (the plan, the Story Bible) and 'log' (written chapters) by what matters for `focus` (ADR 130), 'story' keeps the beginning,
 * the end and the place `at` (0–1), 'start' and 'end' lose that side. Parts without `cut` are never touched.
 * @param {{ label?: string, text: string, keep?: number, cut?: 'end' | 'start' | 'notes' | 'log' | 'story', floor?: number, at?: number, plan?: boolean }[]} parts @param {number} budget
 * @param {{ focus?: string, must?: string[], report?: { left: any[] } }} [o] must: notes the AI asked for; report: gets the notes that were left out
 */
function fitPrompt(parts, budget, { focus = '', must = [], report } = {}) {
  const list = parts.filter(p => p.text).map(p => ({ ...p, text: String(p.text), full: String(p.text), left: /** @type {any[]} */ ([]) }));
  const size = () => list.reduce((n, p) => n + (p.label ? p.label.length + 1 : 0) + p.text.length + 2, 0);
  const order = list.filter(p => p.cut).sort((a, b) => (a.keep || 0) - (b.keep || 0));
  if (size() > budget) {
    const plan = list.find(p => p.plan), bible = list.find(p => p.cut === 'notes' && !p.plan);
    if (plan && bible) plan.text = plan.full = recall.without(plan.full, bible.full);   // not twice
  }
  for (const floors of [true, false]) for (const p of order) {
    const over = size() - budget;
    if (over <= 0) break;
    const room = Math.max(floors ? Math.floor(budget * (p.floor || 0)) : 0, p.text.length - over - 40);
    if (room >= p.text.length) continue;
    if (room <= 0) { p.text = ''; if (p.cut === 'notes') p.left = recall.notes(p.full); }
    else if (p.cut === 'notes') { const r = recall.fit(p.full, { room, focus, must }); p.text = r.text; p.left = [...r.left, ...r.short]; }
    else if (p.cut === 'log') p.text = recall.fit(p.full, { room, focus, recent: 8, names: false }).text;
    else if (p.cut === 'story') p.text = recall.excerpt(p.full, room, p.at);
    else p.text = p.cut === 'start' ? `(…)\n${p.full.slice(-room)}` : `${p.full.slice(0, room)}\n(…)`;
  }
  if (report) report.left = list.flatMap(p => p.left);
  return list.filter(p => p.text).map(p => (p.label ? `${p.label}\n${p.text}` : p.text)).join('\n\n');
}

/**
 * A prompt whose plan and Story Bible may be too long: the AI first sees which notes were left out and asks for the ones it needs. When everything fits, nothing extra is asked.
 * @param {(o: { focus: string, must: string[], report?: { left: any[] } }) => string} build @param {{ focus: string, task: string }} o @param {{ ask: (o: any) => Promise<any>, signal?: AbortSignal, onStage?: (m: string) => void }} deps
 * @returns {Promise<{ prompt: string, must: string[] }>}
 */
async function lookedUp(build, { focus, task }, deps) {
  const report = { left: /** @type {any[]} */ ([]) };
  const prompt = build({ focus, must: [], report });
  if (!report.left.length) return { prompt, must: [] };
  deps.onStage?.('Looking up what it needs from the Story Bible');
  const must = await recall.lookUp(deps.ask, report.left, `${task}\n\n${focus}`, { purpose: 'outline', ...(deps.signal ? { signal: deps.signal } : {}) });
  return { prompt: must.length ? build({ focus, must }) : prompt, must };
}

/** The plan and the Story Bible as prompt parts. The Bible wins, and it has at least a third of the prompt. @param {any} input @param {string} [label] @returns {any[]} */
const canonParts = (input, label = 'THE STORY BIBLE (canon: never contradict it; it wins over everything else here):') => [
  { label: 'THE PLAN:', text: String(input.plan || ''), keep: 1, cut: 'notes', plan: true, floor: String(input.bible || '').trim() ? 0.1 : 0.35 },
  { label, text: String(input.bible || '').trim(), keep: 4, cut: 'notes', floor: 0.35 },
];

/** @param {any} c */
const line = c => `${c.number}. ${c.title}: ${c.summary ? `${c.summary} ` : ''}${(c.happens || []).length ? `Must happen: ${(c.happens || []).join('; ')}.` : ''}`.trim();

/** The saved outline as version 2, or null. @param {any} novel */
function load(novel) {
  const o = novel.load(FILE, null);
  if (!o || !Array.isArray(o.chapters) || (o.version !== 1 && o.version !== 2)) return null;
  return { story: null, arcs: [], follow: o.status === 'used', total: o.total || 0, ...o, version: 2 };
}

/** An empty outline. @param {number} total */
const empty = total => ({ version: 2, story: null, arcs: [], chapters: [], follow: false, total, warnings: [], created: new Date().toISOString() });

/** @param {any} novel @param {any} o */
function save(novel, o) { const { status: _s, ...rest } = o; novel.store(FILE, { ...rest, version: 2 }); return load(novel); }

/** What is already written, as outline lines. @param {any[]} written */
const writtenLines = written => (written || []).map((/** @type {any} */ e) => `${e.number}. ${e.title}: ${e.summary || ''}`);
/** Written chapters listed one by one; older ones come from the story memory (`earlier`, ADR 039). */
const RECENT = 40;
/**
 * What is already written, as prompt parts. The memory of the early chapters is the first thing to go when space is short,
 * so nothing a prompt had before is lost to it. @param {any} input { written, earlier } @param {string} label @param {number} keep
 * @returns {{ label: string, text: string, keep: number, cut: 'log', floor?: number }[]}
 */
const writtenParts = (input, label, keep) => [
  { label: 'THE CHAPTERS BEFORE THAT, IN SHORT (already written, canon):', text: String(input.earlier || ''), keep: 0.5, cut: 'log' },
  { label, text: writtenLines(input.written).slice(-RECENT).join('\n'), keep, cut: 'log', floor: 0.12 },
];

/**
 * Level 1: the whole story. input: { plan, written, total, note }. The arcs and chapters below are kept, marked as
 * possibly out of date.
 * @param {any} novel @param {any} input @param {{ ask: (o: any) => Promise<any>, signal?: AbortSignal, by: string, onStage?: (m: string) => void }} deps
 */
async function makeStory(novel, input, deps) {
  const total = count(input.total);
  if (!total) throw err('Say how many chapters the whole book has.', 'OUTLINE_LENGTH');
  deps.onStage?.('Working out the whole story');
  const { prompt } = await lookedUp(o => fitPrompt([...canonParts(input),
    ...writtenParts(input, 'ALREADY WRITTEN (canon; the story goes on from here):', 3),
    { text: input.note ? `THE AUTHOR'S WISHES: ${input.note}` : '' },
    { text: `The book has ${total} chapters. Write the summary of the whole story, from the first chapter to the last, in ${Math.min(1500, 300 + Math.round(total / 2))}–${Math.min(3000, 900 + total)} words (a long book needs more): the setup, every major turning point in order, the climax and the ending. Say who does what and why. Return JSON: {"summary": "..."}.` }], (input.budget || DEFAULT_BUDGET) - STORY_SYSTEM.length, o), { focus: String(input.note || ''), task: `Write the summary of the whole story, from the first chapter to the last (${total} chapters).` }, deps);
  const r = await deps.ask({ purpose: 'outline', system: STORY_SYSTEM, prompt, schema: STORY_SCHEMA, signal: deps.signal });
  const text = clean(r?.summary, 12000);
  if (!text) throw err('The AI returned no story summary. Try again, or write it yourself.');
  return setStory(novel, text, { by: deps.by, total });
}

/** Saves the story summary (the author's or the AI's); bumps its revision. @param {any} novel @param {string} text @param {{ by?: string, total?: number }} [o] */
function setStory(novel, text, o = {}) {
  const cur = load(novel) || empty(o.total || 0);
  const rev = (cur.story?.rev || 0) + 1;
  return save(novel, { ...cur, total: o.total || cur.total, story: { text: clean(text, 12000), rev, by: o.by || 'you', at: new Date().toISOString() } });
}

/** The arcs fitted to chapters 1..total, in order, without gaps or overlaps. @param {any[]} arcs @param {number} total */
function fitArcs(arcs, total) {
  const list = arcs.filter(a => a && String(a.name || '').trim()).map(a => ({ name: clean(a.name, 120), from: Math.round(+a.from) || 0, to: Math.round(+a.to) || 0, summary: clean(a.summary, 6000) }))
    .sort((a, b) => a.from - b.from);
  /** @type {any[]} */
  const out = [];
  let next = 1;
  for (const a of list) {
    if (next > total) break;
    const to = Math.min(total, Math.max(next, a.to));
    out.push({ ...a, from: next, to });
    next = to + 1;
  }
  if (out.length && next <= total) out[out.length - 1].to = total;
  return out;
}

/**
 * Level 2: the arcs, from the story summary. The plan's arcs (names and chapter spans) are kept when it has them.
 * @param {any} novel @param {any} input { plan, setup, written, total, note }
 * @param {{ ask: (o: any) => Promise<any>, signal?: AbortSignal, by: string, onStage?: (m: string) => void }} deps
 */
async function makeArcs(novel, input, deps) {
  const o = load(novel);
  if (!o?.story?.text) throw err('Work out the whole story first: the arcs grow from it.', 'OUTLINE_ORDER');
  const total = count(input.total || o.total);
  if (!total) throw err('Say how many chapters the whole book has.', 'OUTLINE_LENGTH');
  deps.onStage?.('Working out the arcs');
  const own = planArcs(input.setup).filter((/** @type {any} */ a) => a.span);
  const { prompt } = await lookedUp(q => fitPrompt([...canonParts(input),
    { label: 'THE WHOLE STORY:', text: o.story.text, keep: 6, cut: 'story' },
    ...writtenParts(input, 'ALREADY WRITTEN (canon):', 3),
    { text: own.length ? `THE PLAN'S ARCS (keep these names and chapter spans):\n${own.map((/** @type {any} */ a) => `- ${a.text}`).join('\n')}` : `Split the ${total} chapters into ${Math.max(3, Math.ceil(total / 150))}–${Math.max(8, Math.ceil(total / 50))} arcs.` },
    { text: input.note ? `THE AUTHOR'S WISHES: ${input.note}` : '' },
    { text: `The arcs cover chapters 1 to ${total} in order, without gaps. For each arc give its name, its first and last chapter, and a summary of 150–600 words (a longer arc needs more; name its main events in order): where it starts, what drives it, its turns, its climax and how it ends. Together the arcs tell the whole story above. Return JSON: {"arcs": [{"name", "from", "to", "summary"}]}.` }], (input.budget || DEFAULT_BUDGET) - ARCS_SYSTEM.length, q), { focus: `${input.note || ''}\n${o.story.text}`, task: `Split the story into arcs that cover chapters 1 to ${total}.` }, deps);
  const r = await deps.ask({ purpose: 'outline', system: ARCS_SYSTEM, prompt, schema: ARCS_SCHEMA, signal: deps.signal });
  const arcs = fitArcs(Array.isArray(r?.arcs) ? r.arcs : [], total);
  if (!arcs.length) throw err('The AI returned no arcs. Try again, or add them yourself.');
  const cur = /** @type {any} */ (load(novel));
  return save(novel, { ...cur, total, arcs: arcs.map(a => ({ ...a, rev: 1, basedOn: cur.story.rev, by: deps.by })) });
}

/** The author's edit of one arc (or a new one at the end). @param {any} novel @param {number} index @param {{ name?: string, from?: number, to?: number, summary?: string }} patch */
function editArc(novel, index, patch) {
  const o = load(novel);
  if (!o) throw err('There is no outline yet.', 'OUTLINE_NONE');
  const arcs = [...o.arcs];
  const a = arcs[index] || { name: 'New arc', from: (arcs.at(-1)?.to || 0) + 1, to: o.total || (arcs.at(-1)?.to || 0) + 1, summary: '', rev: 0, basedOn: o.story?.rev || 0 };
  arcs[index < arcs.length ? index : arcs.length] = { ...a, ...(patch.name != null ? { name: clean(patch.name, 120) } : {}), ...(patch.summary != null ? { summary: clean(patch.summary, 6000) } : {}),
    ...(patch.from != null ? { from: Math.round(+patch.from) } : {}), ...(patch.to != null ? { to: Math.round(+patch.to) } : {}), rev: (a.rev || 0) + 1, edited: true };
  return save(novel, { ...o, arcs });
}

/** Removes one arc. @param {any} novel @param {number} index */
function removeArc(novel, index) {
  const o = load(novel);
  if (!o) throw err('There is no outline yet.', 'OUTLINE_NONE');
  return save(novel, { ...o, arcs: o.arcs.filter((/** @type {any} */ _a, /** @type {number} */ i) => i !== index) });
}

/** The arc a chapter number belongs to. @param {any} o @param {number} n */
const arcOf = (o, n) => (o?.arcs || []).find((/** @type {any} */ a) => n >= a.from && n <= a.to) || null;

/**
 * The contradictions a second call finds between a batch of chapter outlines and the canon (Story Bible, story, arc):
 * at most 10, only for chapters in the batch. None when the check itself fails (the outline goes on, as with the
 * scene-card canon check, ADR 045).
 * @param {any[]} batch @param {{ bible: string, story: string, arc: string, before: string, must?: string[], at?: number }} canon @param {number} budget
 * @param {{ ask: (o: any) => Promise<any>, onStage?: (m: string) => void, signal?: AbortSignal }} deps
 * @returns {Promise<{ number: number, problem: string, fix: string }[]>}
 */
async function checkBatch(batch, canon, budget, deps) {
  const shown = batch.map(line).join('\n');
  deps.onStage?.(`Checking chapters ${batch[0]?.number}–${batch.at(-1)?.number} against the Story Bible and the arc`);
  const numbers = new Set(batch.map(c => c.number));
  try {
    const r = await deps.ask({ purpose: 'outline', system: CHECK_SYSTEM, schema: CHECK_SCHEMA, signal: deps.signal, prompt: fitPrompt([
      { label: 'THE STORY BIBLE (canon):', text: canon.bible, keep: 4, cut: 'notes', floor: 0.4 },
      { label: 'THE WHOLE STORY:', text: canon.story, keep: 3, cut: 'story', at: canon.at ?? 0.5, floor: 0.1 },
      { text: canon.arc },
      { label: 'THE CHAPTERS JUST BEFORE:', text: canon.before, keep: 1, cut: 'start' },
      { label: 'THE CHAPTER OUTLINES TO CHECK:', text: JSON.stringify(batch.map(c => ({ number: c.number, title: c.title, summary: c.summary, happens: c.happens }))) },
      { text: 'Return JSON: {"conflicts": [{"number": the chapter, "problem": what contradicts which canon fact, "fix": the smallest change that keeps the chapter}]}; an empty list when nothing contradicts the canon.' },
    ], budget - CHECK_SYSTEM.length, { focus: `${shown}\n${canon.arc}`, must: canon.must || [] }) });
    return (Array.isArray(r?.conflicts) ? r.conflicts : []).filter((/** @type {any} */ c) => c && c.problem && numbers.has(+c.number))
      .map((/** @type {any} */ c) => ({ number: +c.number, problem: clean(c.problem, 400), fix: clean(c.fix, 400) })).slice(0, 10);
  } catch (e) {
    if (/** @type {any} */ (e)?.cancelled || deps.signal?.aborted) throw e;
    deps.onStage?.('The outline check failed; going on with the chapters as they are');
    return [];
  }
}

/**
 * Level 3: the chapters, a batch at a time (one arc, or ten chapters), each batch seeing the story, its arc and the
 * outline before it. input: { plan, setup, written, from (the next chapter), total, note, arc? (only this arc's
 * chapters) }. Chapters already written are filled in from the chapter log. Other chapters are kept.
 * @param {any} novel @param {any} input
 * @param {{ ask: (o: any) => Promise<any>, onStage?: (m: string) => void, signal?: AbortSignal, by: string }} deps
 */
async function generate(novel, input, deps) {
  const cur = load(novel);
  const next = Math.max(1, Math.round(Number(input.from) || 1));
  const total = count(input.total);
  if (!total || total < next) throw err(`Say how many chapters the book has (at least ${next}).`, 'OUTLINE_LENGTH');
  const only = input.arc != null && cur?.arcs?.[input.arc] ? cur.arcs[input.arc] : null;
  const from = only ? Math.max(next, only.from) : next;
  const to = only ? Math.min(total, only.to) : total;
  if (to < from) throw err('Every chapter of this arc is already written.', 'OUTLINE_WRITTEN');
  /** @type {Map<number, any>} */
  const keep = new Map((cur?.chapters || []).filter((/** @type {any} */ c) => c.number < from || c.number > to).map((/** @type {any} */ c) => [c.number, c]));
  for (const e of input.written || []) if (e.number < next) keep.set(e.number, { number: e.number, title: clean(e.title, 120), summary: clean(e.summary, 2000), happens: [], purpose: '', written: true });
  /** @type {any[]} */
  const made = [];
  /** @type {string[]} */
  const warnings = [];
  const parts = batches(input.setup, from, to, cur?.arcs);
  const budget = (input.budget || DEFAULT_BUDGET) - SYSTEM.length;
  for (const [i, b] of parts.entries()) {
    if (deps.signal?.aborted) throw cancelled();
    deps.onStage?.(`Outlining chapters ${b.from}–${b.to} of ${total} (part ${i + 1} of ${parts.length})`);
    const arc = cur?.arcs?.[b.index] || null;
    const prior = [...keep.values()].filter(c => c.number < b.from).concat(made).sort((x, y) => x.number - y.number);
    // Not every earlier title (a long serial has thousands): the earlier arcs by name, this arc's chapters so far by
    // title, and the last 15 chapters in full.
    const recent = prior.slice(-15);
    const arcStart = arc ? arc.from : b.from;
    const earlierArcs = (cur?.arcs || []).filter((/** @type {any} */ a) => a.to < arcStart).map((/** @type {any} */ a) => `Chapters ${a.from}–${a.to}: arc "${a.name}"`);
    const inArc = prior.slice(0, -15).filter(c => c.number >= arcStart).map(c => `${c.number}. ${c.title}`);
    const before = [...earlierArcs, ...inArc, ...recent.map(line)];
    const after = [...keep.values()].filter(c => c.number > b.to && !c.written).sort((x, y) => x.number - y.number).slice(0, 3).map(line);
    const task = `Outline chapters ${b.from} to ${b.to} of ${total}${b.to === total ? ' (the last chapter ends the book: pay off the main threads)' : ''}. Return JSON: "chapters": one entry per chapter number from ${b.from} to ${b.to}, each { "number", "title", "summary" (2–4 sentences), "happens" (2–5 short items), "purpose" (one sentence) }.`;
    const arcText = arc ? `THIS PART BELONGS TO THE ARC "${arc.name}" (chapters ${arc.from}–${arc.to}). Its summary (these chapters must make it happen, and nothing in them may contradict it):\n${arc.summary}` : b.arc ? `THIS PART BELONGS TO THE ARC: ${b.arc}` : '';
    const at = (b.from + b.to) / 2 / total;
    const prompt = (/** @type {string} */ extra, /** @type {any} */ q) => fitPrompt([
      ...canonParts(input),
      { label: 'THE WHOLE STORY (follow it):', text: cur?.story?.text || '', keep: 5, cut: 'story', at, floor: 0.12 },
      ...writtenParts(input, 'ALREADY WRITTEN (canon; continue from here):', 2),
      { label: 'THE OUTLINE BEFORE THIS PART (continue it; do not repeat it):', text: before.join('\n'), keep: 3, cut: 'start', floor: 0.12 },
      { label: 'THE OUTLINE AFTER THIS PART (lead into it):', text: after.join('\n'), keep: 2, cut: 'end' },
      { text: input.note ? `THE AUTHOR'S WISHES FOR THE OUTLINE: ${input.note}` : '' },
      { text: extra, keep: 6, cut: 'end' },
      { text: arcText },
      { text: task },
    ], budget, q);
    const focus = [input.note, arcText, recent.slice(-5).map(line).join('\n'), after.join('\n'), recall.excerpt(cur?.story?.text || '', 1500, at)].filter(Boolean).join('\n');
    const { must } = await lookedUp(q => prompt('', q), { focus, task }, deps);
    deps.onStage?.(`Outlining chapters ${b.from}–${b.to} of ${total} (part ${i + 1} of ${parts.length})`);
    const ask = async (/** @type {string} */ extra) => {
      const r = await deps.ask({ purpose: 'outline', system: SYSTEM, prompt: prompt(extra, { focus: `${focus}\n${extra}`, must }), schema: SCHEMA, signal: deps.signal });
      const got = new Map((r?.chapters || []).filter((/** @type {any} */ c) => c && Number.isInteger(+c.number)).map((/** @type {any} */ c) => [+c.number, c]));
      return Array.from({ length: b.to - b.from + 1 }, (_, k) => {
        const n = b.from + k;
        const c = got.get(n);
        return { number: n, missing: !c, title: clean(c?.title || `Chapter ${n}`, 120), summary: clean(c?.summary, 2000),
          happens: (Array.isArray(c?.happens) ? c.happens : []).map(String).map((/** @type {string} */ x) => x.trim()).filter(Boolean).slice(0, 6),
          purpose: clean(c?.purpose, 400), ...(arc ? { arc: arc.name, basedOn: arc.rev } : b.arc ? { arc: b.arc.split(' — ')[0] } : {}) };
      });
    };
    let batch = await ask('');
    if (input.check !== false) {
      const canon = { bible: String(input.bible || ''), story: cur?.story?.text || '', arc: arcText, before: recent.slice(-2).map(line).join('\n'), must, at };
      const first = await checkBatch(batch, canon, budget, deps);
      if (first.length) {
        deps.onStage?.(`Fixing ${first.length} contradiction(s) in chapters ${b.from}–${b.to}`);
        batch = await ask(`YOUR FIRST OUTLINE OF THESE CHAPTERS:\n${batch.map(line).join('\n')}\n\nA CHECK FOUND THESE CONTRADICTIONS WITH THE STORY BIBLE, THE STORY OR THE ARC:\n${first.map(c => `- Chapter ${c.number}: ${c.problem} Fix: ${c.fix}`).join('\n')}\n\nOutline these chapters again with the contradictions fixed. Keep everything else.`);
        const left = await checkBatch(batch, canon, budget, deps);
        for (const c of left) { const e = batch.find(x => x.number === c.number); if (e) (/** @type {any} */ (e).flags ??= []).push(c.problem); }
      }
    }
    for (const c of batch) {
      if (c.missing) warnings.push(`Chapter ${c.number} came back empty; fill it in or outline again.`);
      const { missing: _m, ...rest } = c;
      made.push(rest);
    }
  }
  // The author may have worked on the outline meanwhile: every chapter outside this part is taken as it is now, and one inside it that they changed stays theirs.
  const base = load(novel) || empty(total), was = new Map((cur?.chapters || []).map((/** @type {any} */ c) => [c.number, JSON.stringify(c)]));
  const log = new Map([...keep].filter(([n]) => n < next));
  keep.clear();
  for (const c of base.chapters) if (c.number < from || c.number > to || was.get(c.number) !== JSON.stringify(c)) keep.set(c.number, c);
  for (const e of input.written || []) if (log.has(e.number)) keep.set(e.number, log.get(e.number));
  for (const c of made.splice(0)) if (keep.has(c.number)) warnings.push(`Chapter ${c.number} is as you changed it while the AI was working.`); else made.push(c);
  const chapters = [...keep.values(), ...made].sort((x, y) => x.number - y.number);
  return save(novel, { ...base, total, chapters, warnings, note: String(input.note || ''), by: deps.by, created: base.created || new Date().toISOString() });
}

/** The author's edits to one chapter. @param {any} novel @param {number} number @param {{ title?: string, summary?: string, happens?: string[], purpose?: string }} patch */
function edit(novel, number, patch) {
  const o = load(novel);
  if (!o) throw err('There is no outline yet.', 'OUTLINE_NONE');
  const has = o.chapters.some((/** @type {any} */ c) => c.number === number);
  const base = has ? o.chapters : [...o.chapters, { number, title: `Chapter ${number}`, summary: '', happens: [], purpose: '' }].sort((x, y) => x.number - y.number);
  o.chapters = base.map((/** @type {any} */ c) => c.number !== number ? c : {
    ...Object.fromEntries(Object.entries(c).filter(([k]) => k !== 'flags')), ...(patch.title != null ? { title: clean(patch.title, 120) } : {}), ...(patch.summary != null ? { summary: clean(patch.summary, 2000) } : {}),
    ...(patch.happens ? { happens: patch.happens.map(String).map(x => x.trim()).filter(Boolean).slice(0, 8) } : {}),
    ...(patch.purpose != null ? { purpose: clean(patch.purpose, 400) } : {}), edited: true, basedOn: arcOf(o, number)?.rev ?? c.basedOn });
  return save(novel, o);
}

/** "Writers follow this outline" on or off. @param {any} novel @param {boolean} on */
function setFollow(novel, on) {
  const o = load(novel);
  if (!o) throw err('There is no outline yet.', 'OUTLINE_NONE');
  return save(novel, { ...o, follow: !!on });
}

/** Which parts may be out of date because a level above changed since they were made. @param {any} o */
function stale(o) {
  if (!o) return { arcs: [], chapters: [] };
  const arcs = (o.arcs || []).map((/** @type {any} */ a, /** @type {number} */ i) => (o.story && a.basedOn != null && a.basedOn !== o.story.rev && !a.edited ? i : -1)).filter((/** @type {number} */ i) => i >= 0);
  const chapters = (o.chapters || []).filter((/** @type {any} */ c) => { const a = arcOf(o, c.number); return !c.written && !c.edited && a && c.basedOn != null && c.basedOn !== a.rev; }).map((/** @type {any} */ c) => c.number);
  return { arcs, chapters };
}

/** A chapter's text for a plan card: what happens, then what must happen, then why. @param {any} c */
function synopsis(c) { return [c.summary, c.happens?.length ? `Must happen: ${c.happens.join('; ')}.` : '', c.purpose].filter(Boolean).join(' '); }

/**
 * What a writer needs for chapter `number`: the story, the arc, this chapter, the one before (planned) and the one after. null when the author has the outline off
 * or it has no entry for this chapter. A chapter whose scenes are worked out is always followed (author, 2026-12-23; ADR 121).
 * @param {any} novel @param {number} number
 */
function guide(novel, number) {
  const o = load(novel);
  return o && (o.follow || o.chapters.some((/** @type {any} */ c) => c.number === number && c.scenes?.length)) ? around(o, number) : null;
}

/** Chapter `number` with what stands around it. @param {any} o @param {number} number */
function around(o, number) {
  const at = (/** @type {number} */ n) => o.chapters.find((/** @type {any} */ c) => c.number === n) || null;
  const self = at(number);
  if (!self) return null;
  const arc = arcOf(o, number);
  return { story: o.story?.text || '', arc: arc ? { name: arc.name, from: arc.from, to: arc.to, summary: arc.summary } : null, chapter: self, prev: at(number - 1), next: at(number + 1), total: o.total };
}

/** The guide as prompt text for a chapter writer. `scenes`: 'prev' gives the scenes of the chapter before instead (while this one's are worked out). @param {any} g @param {{ storyChars?: number, scenes?: 'own' | 'prev' }} [o] */
function guideText(g, { storyChars = 3000, scenes = 'own' } = {}) {
  if (!g) return '';
  const c = g.chapter, planned = require('./outlineScenes.cjs').forWriter(scenes === 'prev' ? g.prev : c);
  return [g.story ? `THE WHOLE STORY (where the book is going):\n${recall.excerpt(g.story, storyChars, g.total ? c.number / g.total : 0.5)}` : '',
    g.arc ? `THIS ARC: "${g.arc.name}" (chapters ${g.arc.from}–${g.arc.to})\n${g.arc.summary}` : '',
    g.prev ? `THE PREVIOUS CHAPTER AS PLANNED (${g.prev.number}. ${g.prev.title}): ${synopsis(g.prev)}${scenes === 'prev' && planned ? `\nIts scenes:\n${planned}` : ''}` : '',
    `THIS CHAPTER AS PLANNED (${c.number}. ${c.title}): ${synopsis(c)}`,
    scenes === 'own' && planned ? `THE SCENES OF THIS CHAPTER, WORKED OUT BY THE AUTHOR (follow them: every one of them, in this order, with its people, place, turn and steps; what you add makes them richer and never replaces them):\n${planned}` : '',
    g.next ? `THE NEXT CHAPTER AS PLANNED (${g.next.number}. ${g.next.title}; set it up, but don't make it happen now): ${synopsis(g.next)}` : ''].filter(Boolean).join('\n\n');
}

/** Brings back the chapter cards an outline replaced in version 1 ("Use as my chapter plan"). @param {any} novel */
function restore(novel) {
  const o = load(novel);
  if (!o?.replaced) throw err('There are no earlier chapter cards to bring back.', 'OUTLINE_NONE');
  const map = novel.load('roadmap.json', null) || { version: 1, nodes: [], links: [], cards: [] };
  map.cards = o.replaced;
  novel.store('roadmap.json', map);
  return save(novel, { ...o, replaced: null });
}

module.exports = { RECENT, writtenParts, MAX_CHAPTERS, generate, makeStory, setStory, save, around, makeArcs, editArc, removeArc, load, edit, setFollow, stale, guide, guideText, restore,
  batches, plannedChapters, parseSpan, synopsis, fitArcs, fitPrompt, lookedUp, canonParts, SCHEMA, CHECK_SCHEMA, FILE };
