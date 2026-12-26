// After a chapter: what it changed in the lines the genre sections follow, and what goes against them (ADR 171, step 8).
// A call of its own, not part of the continuity pass: it knows the author's secrets, and the pass writes the chapter log,
// which the writer reads. What comes back is only a proposal in the Continuity box; without the author's yes nothing counts.
const crypto = require('crypto');
const continuity = require('./continuity.cjs');
const facts = require('./moduleFacts.cjs');
const state = require('./moduleState.cjs');
const guard = require('../ai/guard.cjs');
const { estTokens, head } = require('../ai/promptBuilder.cjs');

const MOST = 60, FACTS = 2500;   // followed lines, and tokens of the author's facts, in one call
const flat = (/** @type {any} */ t) => String(t ?? '').replace(/[“”„«»]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
const SYSTEM = `You check one finished chapter of a novel against a short list that its author keeps. You never judge the writing and never suggest anything. Report only what the chapter itself shows: no guesses, no plans, no dreams or lies of a character. Most chapters change little, so an empty list is a good answer. Every quote is copied exactly from the chapter. Return JSON only.`;
const LINE = { type: 'object', properties: { id: { type: 'string' }, quote: { type: 'string' } } };
const SCHEMA = { type: 'object', properties: {
  changes: { type: 'array', items: { ...LINE, properties: { ...LINE.properties, to: { type: 'string' } }, required: ['id', 'to', 'quote'] } },
  problems: { type: 'array', items: { ...LINE, properties: { ...LINE.properties, note: { type: 'string' } }, required: ['id', 'quote', 'note'] } },
}, required: ['changes', 'problems'] };

/** @typedef {{ lines: import('./moduleState.cjs').State[], checks: { id: string, text: string }[], prompt: string }} Asked */
/** What to ask about a chapter; null when nothing that is on follows or checks anything. @param {any} novel @param {number} number @param {string} text @returns {Asked | null} */
function ask(novel, number, text) {
  const on = require('../builders/bibleSections.cjs').on(novel), checks = on.flatMap(({ module }) => module.checks);
  if (!on.length) return null;
  const all = facts.entries(novel, undefined, { secrets: true }), before = state.stateAt(novel, number - 1);
  const here = facts.present([...new Set([...all, ...before].flatMap(x => x.who || []))], text, novel.load(require('./codex.cjs').STORE, []) || []);
  const lines = before.filter(x => !x.who || here.has(x.who)).slice(0, MOST);
  if (!lines.length && !checks.length) return null;
  let left = FACTS;
  const known = all.filter(e => !e.who || here.has(e.who)).flatMap(e => { const l = `- ${e.who ? `${e.who}: ` : ''}${e.text}`, t = estTokens(l) + 1; if (t > left) return []; left -= t; return [l]; });
  const can = (/** @type {import('./moduleState.cjs').State} */ x) => (x.field.type === 'select' ? `; it can be: ${(x.field.options || []).join(' | ')}` : '; say in a few words how it stands now');
  const prompt = [known.length ? `WHAT THE AUTHOR DECIDED (true in this story):\n${known.join('\n')}` : '',
    lines.length ? `LINES TO FOLLOW, as they stood before this chapter:\n${lines.map((x, i) => `L${i + 1}. ${x.label}: ${head(x.value, 60) || '(open)'}${x.about && x.written !== x.value ? ` (the author's note: ${head(x.written, 60)})` : ''}${can(x)}`).join('\n')}` : '',
    checks.length ? `MISTAKES TO LOOK FOR:\n${checks.map((c, i) => `C${i + 1}. ${c.text}`).join('\n')}` : '',
    `CHAPTER ${number}:\n"""\n${text}\n"""`,
    `Return JSON with:
- "changes": the lines (L…) that stand differently at the end of this chapter, each {"id", "to": how it stands now, "quote": the exact words that show it}. Leave out a line that did not change.
- "problems": the mistakes (C…) that this chapter really makes, each {"id", "quote": the exact words, "note": in one sentence what is wrong}. Leave out a mistake that is not there, or that the chapter explains.`].filter(Boolean).join('\n\n');
  return { lines, checks, prompt };
}

/**
 * Files the answer: changes wait for the author, problems stay with the chapter. Whatever has no quote from the chapter is dropped.
 * Read again, a chapter's open proposals are replaced; what the author decided or waved through stays decided.
 * @param {any} novel @param {number} number @param {string} text @param {Asked} asked @param {any} answer
 */
function file(novel, number, text, asked, answer) {
  const s = continuity.load(novel), body = flat(text), firewall = guard.Firewall.forNovel(novel), key = String(number);
  const said = (/** @type {any} */ q) => { const t = flat(q).replace(/^["'…. ]+|["'… ]+$/g, ''); return t.length > 3 && body.includes(t); };
  /** @type {<T>(list: T[], id: any, letter: string) => T | undefined} */
  const pick = (list, id, letter) => { const m = String(id ?? '').trim().match(/^([A-Z])?\s*(\d+)/i); return m && (!m[1] || m[1].toUpperCase() === letter) ? list[Number(m[2]) - 1] : undefined; };
  const mine = (/** @type {any} */ d) => d.fieldId && Number(d.chapter) === number;
  s.diffs = s.diffs.filter((/** @type {any} */ d) => !(mine(d) && d.status === 'pending'));
  const decided = new Set(s.diffs.filter(mine).map((/** @type {any} */ d) => state.keyOf(s, d)));
  /** @type {any[]} */
  const diffs = [];
  for (const c of answer?.changes || []) {
    const x = pick(asked.lines, c?.id, 'L'), quote = String(c?.quote || '').trim();
    let to = String(c?.to ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (x?.field.type === 'select') to = x.field.options?.find(o => o.toLowerCase() === to.toLowerCase()) || '';
    // the words of an explicit chapter must not travel on in a value: later calls read it
    if (!x || !to || flat(to).toLowerCase() === flat(x.value).toLowerCase() || !said(quote) || decided.has(x.key) || firewall.match(to) != null) continue;
    decided.add(x.key);
    diffs.push({ ...state.change(s, x, number), from: x.value || null, to, evidenceQuote: quote, evidenceFound: true, status: 'pending' });
  }
  const fine = (s.sections?.[key] || []).filter((/** @type {any} */ i) => i.fine), seen = new Set(fine.map((/** @type {any} */ i) => `${i.check}|${flat(i.quote)}`));
  /** @type {any[]} */
  const problems = [];
  for (const p of answer?.problems || []) {
    const c = pick(asked.checks, p?.id, 'C'), quote = String(p?.quote || '').trim(), id = `${c?.id}|${flat(quote)}`;
    if (!c || !said(quote) || seen.has(id)) continue;
    seen.add(id);
    problems.push({ id: crypto.randomUUID(), check: c.id, message: String(p.note || '').replace(/\s+/g, ' ').trim().slice(0, 300) || c.text, quote });
  }
  s.diffs.push(...diffs);
  s.sections = { ...s.sections, [key]: [...fine, ...problems] };
  s.read = { ...s.read, [key]: hash(text) };
  continuity.save(novel, s);
  return { diffs, problems };
}

const hash = (/** @type {string} */ t) => crypto.createHash('sha1').update(t).digest('hex').slice(0, 12);
const bodyOf = (/** @type {any} */ novel, /** @type {string} */ rel) => String(novel.read(rel) || '').replace(/^---\n[\s\S]*?\n---\n/, '').replace(/^#.*\n+/, '').trim();

/**
 * Reads one chapter for the sections. An explicit chapter is read on this PC only.
 * @param {any} novel @param {string} rel @param {{ complete?: (o: any) => Promise<{ value: any }>, signal?: AbortSignal, local?: string, again?: boolean, onStage?: (t: string) => void, onLimit?: (e: any) => Promise<void> }} [o]
 *   `local`: use this model on this PC; `again`: also when this text was read before
 * @returns {Promise<{ diffs: any[], problems: any[] } | null>} null: there was nothing to ask, or it was read already
 */
async function read(novel, rel, { complete = require('../ai/llm.cjs').complete, signal, local, again = false, onStage, onLimit } = {}) {
  const number = novel.chapterPaths().indexOf(rel) + 1, text = bodyOf(novel, rel);
  if (!number || !text || (!again && continuity.load(novel).read?.[String(number)] === hash(text))) return null;
  const asked = ask(novel, number, text);
  if (!asked) return null;
  onStage?.('Looking for changes in your genre sections');
  const own = local !== undefined || guard.explicitPaths(novel).has(rel);
  const r = await complete({ guard: { purpose: 'sections.check', sceneIds: [rel] }, system: SYSTEM, prompt: asked.prompt, schema: SCHEMA, kind: 'write', temperature: 0.1, maxTokens: 2000,
    ...(own ? { via: 'local' } : {}), ...(local ? { model: local } : {}), ...(signal ? { signal } : {}), ...(onStage ? { onStage } : {}), ...(onLimit ? { onLimit } : {}) });
  return file(novel, novel.chapterPaths().indexOf(rel) + 1 || number, text, asked, r.value);
}

/** "This is fine as it is": the note goes, and stays away when the chapter is read again. @param {any} novel @param {number} number @param {string} id */
function fine(novel, number, id) {
  const s = continuity.load(novel), i = (s.sections?.[String(number)] || []).find((/** @type {any} */ x) => x.id === id);
  if (i) { i.fine = true; continuity.save(novel, s); }
}

/** What is still open in a chapter. @param {any} s the continuity state @param {number} number @returns {{ id: string, check: string, message: string, quote: string }[]} */
const open = (s, number) => (s.sections?.[String(number)] || []).filter((/** @type {any} */ x) => !x.fine);

/**
 * What the Continuity box shows: how every followed line stands, what waits, and the notes on chapters. Without a chapter: now.
 * @param {any} novel @param {number} [chapter]
 */
function view(novel, chapter) {
  const s = continuity.load(novel), rows = state.stateAt(novel, chapter, s), byKey = new Map(rows.map(x => [x.key, x]));
  return { on: require('../builders/bibleSections.cjs').on(novel).length > 0,
    rows: rows.map(x => ({ key: x.key, module: x.module, title: x.title, label: x.label, secret: x.secret, value: x.value, since: x.since, ...(x.field.type === 'select' ? { options: x.field.options } : {}) })),
    // a line that left the Story Bible since keeps the name it had
    pending: s.diffs.filter((/** @type {any} */ d) => d.fieldId && d.status === 'pending').map((/** @type {any} */ d) => { const x = byKey.get(state.keyOf(s, d)); return { id: d.id, label: x?.label || [d.newEntity || s.entities[d.entityId]?.name, d.field, d.about].filter(Boolean).join(': '), ...(x?.field.type === 'select' ? { options: x.field.options } : {}) }; }),
    problems: Object.keys(s.sections || {}).map(Number).sort((a, b) => a - b).flatMap(n => open(s, n).map(p => ({ ...p, chapter: n }))) };
}

module.exports = { view, ask, file, read, fine, open, SCHEMA };
