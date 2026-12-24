// Talk the outline through (ADR 054). The author directs one part of the story outline (the whole story, one arc, or
// one arc's chapters) by talking to the AI that works the outline out. The AI answers in words and, when it has one,
// proposes a change to that part; nothing changes until the author applies it, and an applied change goes through the
// same edits as the author's own (so the parts below are marked as possibly out of date, never overwritten).
//
// Kept per part in `.margin/inkwright/outline-chat.json`. The AI call comes in as `ask(o)` → parsed JSON.
const outline = require('./outline.cjs');

const FILE = 'inkwright/outline-chat.json';
const HISTORY = 12;          // messages the AI sees
const KEEP = 200;            // messages kept per part

const CHAPTER = { type: 'object', properties: { number: { type: 'integer' }, title: { type: 'string' }, summary: { type: 'string' }, happens: { type: 'array', items: { type: 'string' } }, purpose: { type: 'string' } }, required: ['number', 'title', 'summary', 'happens'] };
const SCHEMA = { type: 'object', properties: {
  reply: { type: 'string' },
  proposal: { type: 'object', properties: {
    story: { type: 'string' },
    arc: { type: 'object', properties: { name: { type: 'string' }, from: { type: 'integer' }, to: { type: 'integer' }, summary: { type: 'string' } }, required: ['name', 'summary'] },
    chapters: { type: 'array', items: CHAPTER },
  } },
}, required: ['reply'] };

const SYSTEM = 'You help a web novel\'s author direct the outline of their story: the whole story, an arc, or an arc\'s chapters. Talk with them like a story editor: answer briefly and concretely, ask one question when their wish is unclear, offer a choice when there are two good ways. When they want a change, propose it in full for the part you are talking about. Keep the Story Bible exactly (it is canon): names, ages, relationships, powers and their costs, places. Keep the parts above this one (the whole story, the arc) unless the author asks to change them; then say so in your reply. Do not write scenes, prose or dialogue. Reply only with JSON.';

const err = (/** @type {string} */ m, code = 'OUTLINE_CHAT') => Object.assign(new Error(m), { code });
const clean = (/** @type {any} */ s, n = 4000) => String(s ?? '').trim().slice(0, n);

/**
 * What a target names, checked against the outline. 'story', 'arc:<i>' (the arc's summary) or 'chapters:<i>' (the
 * arc's chapters).
 * @param {any} o the outline or null @param {string} target
 * @returns {{ kind: 'story' } | { kind: 'arc' | 'chapters', index: number, arc: any }}
 */
function part(o, target) {
  if (target === 'story') return { kind: 'story' };
  const m = String(target).match(/^(arc|chapters):(\d+)$/);
  if (!m) throw err(`Unknown part of the outline: "${target}".`);
  const index = Number(m[2]);
  const arc = o?.arcs?.[index];
  if (!arc) throw err('There is no arc with that number. Work out the arcs first, or add one.');
  return { kind: /** @type {'arc' | 'chapters'} */ (m[1]), index, arc };
}

/** @param {any} novel */
const loadAll = novel => /** @type {Record<string, any[]>} */ (novel.load(FILE, null)?.threads || {});
/** @param {any} novel @param {Record<string, any[]>} threads */
const saveAll = (novel, threads) => novel.store(FILE, { version: 1, threads });

/** The conversation about one part. @param {any} novel @param {string} target */
function thread(novel, target) { return loadAll(novel)[target] || []; }

/** Forgets the conversation about one part. @param {any} novel @param {string} target */
function clear(novel, target) { const all = loadAll(novel); delete all[target]; saveAll(novel, all); return []; }

/** @param {any} c */
const chapterLine = c => `${c.number}. ${c.title}: ${c.summary || ''}${(c.happens || []).length ? ` Must happen: ${c.happens.join('; ')}.` : ''}${c.purpose ? ` Why: ${c.purpose}` : ''}${c.flags?.length ? ` [CHECK: ${c.flags.join(' ')}]` : ''}`;

/** The part being talked about, as prompt text, and what a proposal for it looks like. @param {any} o @param {ReturnType<typeof part>} p */
function subject(o, p) {
  if (p.kind === 'story') return { text: o?.story?.text ? `THE WHOLE STORY AS IT STANDS (what you are talking about):\n${o.story.text}` : 'THERE IS NO STORY SUMMARY YET: you are working it out together.',
    shape: '"proposal": {"story": the whole new story summary, from the first chapter to the last}' };
  const a = p.arc;
  const head = `THE ARC "${a.name}" (chapters ${a.from}–${a.to})`;
  if (p.kind === 'arc') return { text: `${head} (what you are talking about):\n${a.summary}`, shape: `"proposal": {"arc": {"name", "from", "to", "summary"}} with the whole new arc summary (150–600 words)` };
  const list = (o.chapters || []).filter((/** @type {any} */ c) => c.number >= a.from && c.number <= a.to);
  return { text: `${head}:\n${a.summary}\n\nITS CHAPTER OUTLINES (what you are talking about):\n${list.length ? list.map(chapterLine).join('\n') : '(none yet)'}`,
    shape: `"proposal": {"chapters": [{"number", "title", "summary", "happens", "purpose"}]} with only the chapters you change or add, between ${a.from} and ${a.to}` };
}

/**
 * The author says something about one part; the AI answers and may propose a change. Returns the thread.
 * input: { target, message, plan, bible, budget, written, earlier }.
 * @param {any} novel @param {any} input
 * @param {{ ask: (o: any) => Promise<any>, by: string, signal?: AbortSignal }} deps
 */
async function send(novel, input, deps) {
  const message = clean(input.message, 4000);
  if (!message) throw err('Write something first.');
  const o = outline.load(novel);
  const p = part(o, input.target);
  const s = subject(o, p);
  const past = thread(novel, input.target);
  const talk = past.slice(-HISTORY).map(m => `${m.role === 'author' ? 'Author' : 'You'}: ${m.text}${m.proposal ? ` [you proposed a change${m.applied ? '; the author applied it' : ''}]` : ''}`).join('\n');
  const budget = (input.budget || 400000) - SYSTEM.length;
  const { prompt } = await outline.lookedUp(q => outline.fitPrompt([
    ...outline.canonParts(input, 'THE STORY BIBLE (canon: never contradict it):'),
    { label: 'THE WHOLE STORY:', text: p.kind !== 'story' ? o?.story?.text || '' : '', keep: 5, cut: 'story', at: p.kind === 'arc' && o?.total ? p.arc.from / o.total : 0.5, floor: 0.1 },
    { label: 'THE ARCS:', text: (o?.arcs || []).map((/** @type {any} */ a, /** @type {number} */ i) => `${i + 1}. "${a.name}" (chapters ${a.from}–${a.to})`).join('\n'), keep: 2, cut: 'end' },
    ...outline.writtenParts(input, 'ALREADY WRITTEN (canon: the outline cannot change it):', 1.5),
    { text: s.text, keep: 6, cut: 'end' },
    { label: 'THE CONVERSATION SO FAR:', text: talk, keep: 3, cut: 'start', floor: 0.1 },
    { label: 'THE AUTHOR NOW SAYS:', text: message },
    { text: `Return JSON: {"reply": your answer to the author, and, only when you propose a change, ${s.shape}}. Leave "proposal" out when you are only talking or asking.` },
  ], budget, q), { focus: `${message}\n${s.text}\n${talk.slice(-2000)}`, task: message }, deps);
  const r = await deps.ask({ purpose: 'outline', system: SYSTEM, prompt, schema: SCHEMA, signal: deps.signal });
  const proposal = tidy(r?.proposal, p);
  const now = new Date().toISOString();
  const id = (/** @type {string} */ k) => `${Date.now().toString(36)}-${k}-${Math.random().toString(36).slice(2, 6)}`;
  const ai = { id: id('ai'), role: 'ai', text: clean(r?.reply, 6000) || (proposal ? 'Here is a proposal.' : '(no answer)'), by: deps.by, at: now, ...(proposal ? { proposal } : {}) };
  const next = [...past, { id: id('a'), role: 'author', text: message, at: now }, ai].slice(-KEEP);
  const all = loadAll(novel);
  all[input.target] = next;
  saveAll(novel, all);
  return next;
}

/** A proposal cut to what the part allows; null when nothing is left. @param {any} x @param {ReturnType<typeof part>} p */
function tidy(x, p) {
  if (!x || typeof x !== 'object') return null;
  if (p.kind === 'story') { const t = clean(x.story, 12000); return t ? { story: t } : null; }
  if (p.kind === 'arc') {
    const a = x.arc;
    if (!a || !clean(a.summary)) return null;
    return { arc: { name: clean(a.name || p.arc.name, 120), from: Math.round(+a.from) || p.arc.from, to: Math.round(+a.to) || p.arc.to, summary: clean(a.summary, 6000) } };
  }
  const list = (Array.isArray(x.chapters) ? x.chapters : []).filter((/** @type {any} */ c) => c && Number.isInteger(+c.number) && +c.number >= p.arc.from && +c.number <= p.arc.to)
    .map((/** @type {any} */ c) => ({ number: +c.number, title: clean(c.title, 120) || `Chapter ${c.number}`, summary: clean(c.summary, 2000),
      happens: (Array.isArray(c.happens) ? c.happens : []).map(String).map((/** @type {string} */ h) => h.trim()).filter(Boolean).slice(0, 8), purpose: clean(c.purpose, 400) }));
  return list.length ? { chapters: list } : null;
}

/** Applies the change an AI message proposed, as if the author had made it by hand. Returns the outline. @param {any} novel @param {string} target @param {string} id */
function apply(novel, target, id) {
  const all = loadAll(novel);
  const msgs = all[target] || [];
  const m = msgs.find(x => x.id === id);
  if (!m?.proposal) throw err('That message has no change to apply.');
  if (m.applied) throw err('That change is already applied.');
  const o = outline.load(novel);
  const p = part(o, target);
  let out;
  if (p.kind === 'story') out = outline.setStory(novel, m.proposal.story, { by: m.by || 'you', total: o?.total || 0 });
  else if (p.kind === 'arc') out = outline.editArc(novel, p.index, m.proposal.arc);
  else { for (const c of m.proposal.chapters) out = outline.edit(novel, c.number, c); }
  m.applied = true;
  saveAll(novel, all);
  return out;
}

module.exports = { send, apply, thread, clear, part, SCHEMA, FILE };
