// Brainstorm with ~8 option cards (HANDOFF Part 2.2, 2.2c, Part 4 item 10; ADR 009).
//
// For one planning question Claude gives 4 cards (verbalized sampling: candidates with probabilities from the tails)
// and the local helper model gives 4 (one call per persona slot, on a temperature ladder). Creativity first: the card
// prompts get the question, the premise and the decisions so far as inspiration only, never the rules. Cards that
// break canon are labelled afterwards ("breaks: …"), never hidden. The author picks one or more; Claude merges them
// without softening, keeps every proper noun (or lists it as dropped) and lists contradictions without resolving them.
// Every decision (all cards, the selection, the comment, the merge) is kept in
// `.margin/inkwright/brainstorm/<topic>.json`, so it can be re-opened and "8 more" can avoid rejected premises.
//
// The AI calls come in as deps, so everything here runs offline in tests:
//   claude(o) / local(o) → parsed JSON; o = { purpose, system, prompt, schema, count?, temperature?, minP?, persona? }.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { notFrom } = require('./accepted.cjs');

const DIR = 'inkwright/brainstorm';
const SHOW = 8;

const PERSONAS = [
  { id: 'mythic', text: 'a mythic, epic storyteller: big stakes, old powers, legend and prophecy turned sideways' },
  { id: 'grimdark', text: 'a grimdark subverter: hard choices, compromises, the ugly version readers do not expect' },
  { id: 'mechanics', text: 'a LitRPG designer who thinks mechanics first: numbers, rules, exploits, progression hooks' },
  { id: 'strange', text: 'a writer of small-scale, strange fiction: one odd specific detail, intimate and uncanny' },
];
/** Temperatures per persona slot (Part 4 item 10: Bold is 0.8 / 1.0 / 1.15 / 1.3). */
const LADDER = { grounded: [0.7, 0.85, 0.95, 1.05], bold: [0.8, 1.0, 1.15, 1.3], wild: [0.95, 1.15, 1.35, 1.5] };
const MIN_P = 0.08;

const CARD = { type: 'object', properties: { title: { type: 'string' }, pitch: { type: 'string' }, implications: { type: 'string' }, risks: { type: 'string' } }, required: ['title', 'pitch', 'implications', 'risks'] };
const VS_SCHEMA = { type: 'object', properties: { candidates: { type: 'array', items: { ...CARD, properties: { ...CARD.properties, probability: { type: 'number' } }, required: [...CARD.required, 'probability'] } } }, required: ['candidates'] };
const LABEL_SCHEMA = { type: 'object', properties: { labels: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, breaks: { type: 'array', items: { type: 'string' } } }, required: ['id', 'breaks'] } } }, required: ['labels'] };
const MERGE_SCHEMA = { type: 'object', properties: {
  field: { type: 'string' }, value: { type: 'string' }, rationale: { type: 'string' },
  keptFrom: { type: 'object', additionalProperties: { type: 'array', items: { type: 'string' } } },
  droppedDetails: { type: 'array', items: { type: 'string' } }, contradictions: { type: 'array', items: { type: 'string' } },
}, required: ['field', 'value', 'rationale', 'keptFrom', 'droppedDetails', 'contradictions'] };
const DECIDE_SCHEMA = { type: 'object', properties: { picked: { type: 'array', items: { type: 'string' } }, reason: { type: 'string' } }, required: ['picked', 'reason'] };

// ---------- prompts (creativity first: no rules, no "must fit") ----------
const CARD_SYSTEM = 'You are a bold brainstorming partner for a novelist. Give ideas that surprise: specific, concrete, with names, numbers and images where they help. Everything you are told about the story so far is inspiration, not a fence: you may break or twist any of it if the idea is better. Reply only with JSON.';

/** @param {any} q @param {string} task @param {'claude' | 'local'} [source] picks the Blueprint text sized for that model */
function cardPrompt(q, task, source = 'claude') {
  const parts = [`QUESTION: ${q.question}`];
  if (q.problem) parts.push(`WHY IT MATTERS: ${q.problem}`);
  if (q.premise) parts.push(`PREMISE (inspiration): ${q.premise}`);
  if (q.decisions?.length) parts.push(`DECIDED SO FAR (inspiration; you may break or twist any of it if the idea is better):\n- ${q.decisions.join('\n- ')}`);
  const bp = q.blueprint?.[source];
  if (bp) parts.push(`THE AUTHOR'S STORY SETUP (inspiration, like the decisions):\n${bp}`);
  if (q.craft) parts.push(`HOW SCENES READERS LIKED WORK (craft notes from published web novels; use a mechanism if it makes the idea stronger, never a fence):\n${q.craft}`);
  if (q.open) parts.push('The author left this to brainstorming: invent freely within the blueprint.');
  if (q.direction) parts.push(`THE AUTHOR'S DIRECTION FOR THESE NEW IDEAS (follow it; it wins over the premise and the decisions): ${q.direction}`);
  if (q.rejected?.length) parts.push(`The author already rejected these; do not repeat these premises or close variants:\n- ${q.rejected.join('\n- ')}`);
  parts.push(task);
  return parts.join('\n\n');
}

/** @param {any} c @param {'claude'|'local'} source @param {string} model */
function toCard(c, source, model) {
  return { id: `${source === 'claude' ? 'c' : 'l'}-${crypto.randomUUID().slice(0, 6)}`, source, model,
    title: String(c?.title || '').trim(), pitch: String(c?.pitch || '').trim(), implications: String(c?.implications || '').trim(), risks: String(c?.risks || '').trim(),
    ...(typeof c?.probability === 'number' ? { probability: c.probability } : {}) };
}

/** @param {any} c */
const unusual = c => typeof c.probability !== 'number' || c.probability < 0.1;
/** Claude: verbalized sampling. Asks for count+1 candidates with probabilities, each from the tails (p < 0.10). */
async function fromClaude(/** @type {any} */ q, /** @type {number} */ count, /** @type {any} */ deps) {
  const task = `Give ${count + 1} candidate answers as cards. For each, estimate the probability that a typical writer would come up with it, and sample from the tails of that distribution: every candidate must have probability below 0.10. Each card: title (≤ 8 words), pitch (1–3 sentences), implications (what it gives the story), risks (what could go wrong). Make them genuinely different from each other.`;
  /** Shown while Claude was still writing: these stay, whatever comes after them. @type {any[]} */
  const shown = [];
  const same = (/** @type {any} */ c) => shown.find(x => x.title === String(c.title).trim());
  const onItem = deps.onCard && ((/** @type {any} */ c) => { if (shown.length < count && c?.title && c?.pitch && unusual(c) && !same(c)) { const card = toCard(c, 'claude', 'claude'); if (deps.onCard(card)) shown.push(card); } });
  const r = await deps.claude({ purpose: 'brainstorm.cards', system: CARD_SYSTEM, prompt: cardPrompt(q, task, 'claude'), schema: VS_SCHEMA, count, signal: deps.signal, ...(onItem ? { onItem } : {}) });
  const all = (r?.candidates || []).filter((/** @type {any} */ c) => c?.title && c?.pitch);
  const tails = all.filter(unusual), rest = (tails.length >= count ? tails : all).filter((/** @type {any} */ c) => !same(c));
  return [...shown, ...rest.sort((/** @type {any} */ a, /** @type {any} */ b) => (a.probability ?? 0) - (b.probability ?? 0)).map((/** @type {any} */ c) => toCard(c, 'claude', 'claude'))].slice(0, count);
}

/** The local helper: one call per persona slot, on the temperature ladder. One model on the GPU, so one after another. */
async function fromLocal(/** @type {any} */ q, /** @type {number} */ count, /** @type {any} */ deps, /** @type {string[]} */ warnings) {
  const ladder = LADDER[/** @type {keyof typeof LADDER} */ (q.wildness)] || LADDER.bold;
  const out = [];
  let failed = 0;
  for (let i = 0; i < count; i++) {
    const p = /** @type {typeof PERSONAS[number]} */ (PERSONAS[i % PERSONAS.length]);
    const task = `Answer as ${p.text}. Give ONE card: title (≤ 8 words), pitch (1–3 sentences), implications (what it gives the story), risks (what could go wrong).`;
    try {
      const c = await deps.local({ purpose: 'brainstorm.card', system: CARD_SYSTEM, prompt: cardPrompt(q, task, 'local'), schema: CARD, temperature: ladder[i % ladder.length], minP: MIN_P, persona: p.id, signal: deps.signal });
      if (c?.title && c?.pitch) { const card = toCard(c, 'local', deps.localModel || 'local'); out.push(card); deps.onCard?.(card); }
    } catch (e) {
      if (/** @type {any} */ (e)?.cancelled || deps.signal?.aborted) throw e;
      failed++;
      if (!out.length && failed >= 2) break;   // the helper is not there at all: stop asking
    }
  }
  if (failed && out.length) warnings.push(`The local model gave ${out.length} of ${count} cards.`);
  return out;
}

/** Words for comparing cards. @param {any} c */
function words(c) { return new Set(`${c.title} ${c.pitch}`.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2)); }

/** Drops near-duplicates (word overlap ≥ 60%), keeping the first. @param {any[]} cards */
function dedupe(cards) {
  /** @type {{ c: any, w: Set<string> }[]} */
  const kept = [];
  for (const c of cards) {
    const w = words(c);
    const dup = kept.some(k => { let same = 0; for (const x of w) if (k.w.has(x)) same++; const union = new Set([...w, ...k.w]).size; return union > 0 && same / union >= 0.6; });
    if (!dup) kept.push({ c, w });
  }
  return kept.map(k => k.c);
}

/**
 * ~8 cards for one question. q: { question, problem?, premise?, decisions?, rejected?, wildness?, direction? }.
 * deps: { claude?, local?, localModel?, signal? }. A missing or failing source is replaced by the other one.
 * `onCards(cards)` hears of every idea as soon as it is there (ADR 177); the finished round begins with the same cards in the same order.
 * Returns { cards, warnings }.
 */
async function generate(/** @type {any} */ q, /** @type {any} */ given) {
  /** @type {any[]} */
  let early = [];
  const deps = !given.onCards ? given : { ...given, onCard: (/** @type {any} */ c) => {
    if (early.length >= (given.show || SHOW) || dedupe([...early, c]).length === early.length) return false;
    early = [...early, c]; given.onCards(early);
    return true;
  } };
  /** @type {string[]} */
  const warnings = [];
  const show = deps.show || SHOW;   // the blind comparison asks for fewer (ADR 068)
  const half = Math.ceil(show / 2);
  const useClaude = !!deps.claude, useLocal = !!deps.local;
  const want = { claude: useClaude && useLocal ? half : useClaude ? show : 0, local: useClaude && useLocal ? half : useLocal ? show : 0 };
  const err = (/** @type {any} */ e) => { if (e?.cancelled || deps.signal?.aborted) throw e; return null; };
  const [c, l] = await Promise.all([
    want.claude ? fromClaude(q, want.claude, deps).catch(err) : Promise.resolve([]),
    want.local ? fromLocal(q, want.local, deps, warnings) : Promise.resolve([]),
  ]);
  let cards = dedupe([...new Set([...early, ...(c || []), ...l])]);
  if (useClaude && c === null) warnings.push(early.some(x => x.source === 'claude') ? 'Claude stopped before it had written all its cards.' : 'Claude could not brainstorm right now, so all cards come from the local model.');
  if (useLocal && !l.length) warnings.push('The local model is not available (is Ollama running?), so all cards come from Claude.');
  // top up from whichever source works
  const missing = show - cards.length;
  if (missing > 0) {
    const seen = cards.map(x => `${x.title} — ${x.pitch}`);
    const again = { ...q, rejected: [...(q.rejected || []), ...seen] };
    if (useClaude && c !== null) cards = dedupe([...cards, ...((await fromClaude(again, missing, deps).catch(err)) || [])]);
    else if (useLocal && l.length) cards = dedupe([...cards, ...(await fromLocal(again, missing, deps, warnings))]);
    else if (useLocal && c?.length) { /* nothing else to ask */ }
  }
  if (!cards.length) throw new Error(useClaude || useLocal ? 'No ideas came back. Check Claude or Ollama in Settings › AI and try again.' : 'No AI is set up. Sign in to Claude or start Ollama in Settings › AI.');
  return { cards: cards.slice(0, show), warnings };
}

/**
 * Labels cards that conflict with canon ("breaks: …"). Runs after generation, so the rules never shape the ideas.
 * A failure means no badges; no card is ever hidden. `checks` are the story-setup warnings for this topic (ADR 057):
 * they only label, they never reach the card prompts.
 * @param {any[]} cards @param {string} rules @param {(o: any) => Promise<any>} ask @param {string[]} [checks]
 */
async function label(cards, rules, ask, checks = []) {
  /** @type {Record<string, string[]>} */
  let by = {};
  if ((rules || checks.length) && cards.length) {
    try {
      const r = await ask({ purpose: 'brainstorm.label', schema: LABEL_SCHEMA,
        system: 'You compare brainstorm cards with a novel\'s established canon. Do not judge or change the cards. For each card, list the specific established rules or facts it breaks (short phrases), or an empty list. A break is not a flaw: the author may want it.',
        prompt: `ESTABLISHED CANON:\n${rules}${checks.length ? `\n\nTHE AUTHOR'S STORY SETUP CHECKS (a card that goes against one breaks it):\n- ${checks.join('\n- ')}` : ''}\n\nCARDS:\n${cards.map(c => `[${c.id}] ${c.title}: ${c.pitch}`).join('\n')}\n\nReturn labels for every card id.` });
      by = Object.fromEntries((r?.labels || []).map((/** @type {any} */ x) => [String(x.id), (x.breaks || []).map(String).filter(Boolean).slice(0, 3)]));
    } catch { /* no badges this time */ }
  }
  return cards.map(c => ({ ...c, breaks: by[c.id] || [] }));
}

// ---------- merging ----------
const STARTERS = new Set(['the', 'a', 'an', 'and', 'but', 'or', 'so', 'if', 'when', 'then', 'there', 'here', 'this', 'that', 'these', 'those', 'it', 'its', 'he', 'she', 'they', 'we', 'i', 'you', 'his', 'her', 'their', 'our', 'my', 'your', 'every', 'each', 'all', 'some', 'no', 'not', 'one', 'only', 'once', 'after', 'before', 'while', 'as', 'at', 'in', 'on', 'of', 'for', 'with', 'without', 'from', 'to', 'by', 'what', 'who', 'why', 'how', 'where', 'which', 'magic', 'anyone', 'nobody', 'someone', 'everyone', 'nothing', 'something', 'could', 'would', 'should', 'may', 'might', 'can', 'will', 'must', 'der', 'die', 'das', 'ein', 'eine', 'und', 'aber', 'wenn', 'jeder', 'jede']);

/** Proper nouns: capitalised words inside sentences, and sentence starts that are not ordinary words. @param {string} text */
function properNouns(text) {
  const t = String(text || '');
  const lower = new Set(t.split(/[^\p{L}]+/u).filter(w => w && w === w.toLowerCase()));
  /** @type {Set<string>} */
  const out = new Set();
  for (const sentence of t.split(/(?<=[.!?:;])\s+|\n+/u)) {
    const ws = sentence.match(/[\p{L}][\p{L}\p{M}'’-]*/gu) || [];
    ws.forEach((w, i) => {
      const base = w.replace(/['’]s$/u, '');
      if (!/^\p{Lu}/u.test(base) || base.length < 2) return;
      const l = base.toLowerCase();
      const forms = [l, l.replace(/s$/u, ''), l.replace(/es$/u, ''), l.replace(/ies$/u, 'y'), `${l}s`];
      if (i === 0 && (STARTERS.has(l) || forms.some(f => lower.has(f)))) return;
      if (STARTERS.has(base.toLowerCase())) return;
      out.add(base);
    });
  }
  return [...out];
}

const MERGE_SYSTEM = `You merge the brainstorm cards a novelist picked into ONE canonical entry for their Story Bible. Combine, do not soften: keep each picked idea's edge, and keep every concrete name, number and mechanic. Add nothing: no name, number, cause, backstory or consequence that is not in the picked cards or the author's comment. Do not "fix" the ideas to fit earlier canon. List contradictions with the existing bible; do not resolve them. The author's comment wins over the cards. Reply only with JSON:
- field: the key from FIELDS this entry belongs to, or "" if none fits;
- value: the finished bible text, concrete, only what the cards and the comment say, 1–4 short paragraphs;
- rationale: one sentence on how you combined them;
- keptFrom: for each paragraph number of value ("1", "2", …), the ids of the cards it draws on;
- droppedDetails: every detail of a picked card you left out (so the author can restore it);
- contradictions: conflicts with the existing bible, each with the fact it contradicts.`;

/**
 * Merges the picked cards (+ comment) into one entry. Checks that every proper noun of the picked cards survives, in
 * the value or in droppedDetails; asks once more if not, then lists the missing ones as dropped.
 * input: { question, fields: {key,label}[], cards (the picked ones), comment?, bible? }.
 */
async function merge(/** @type {any} */ input, /** @type {(o: any) => Promise<any>} */ ask) {
  const cards = input.cards || [];
  const ids = new Set(cards.map((/** @type {any} */ c) => c.id));
  const fields = input.fields || [];
  const base = [
    `QUESTION: ${input.question}`,
    `FIELDS: ${fields.length ? fields.map((/** @type {any} */ f) => `${f.key} (${f.label})`).join('; ') : '(none: use "")'}`,
    `PICKED CARDS:\n${cards.map((/** @type {any} */ c) => `[${c.id}] ${c.title}: ${c.pitch}${c.implications ? ` Implications: ${c.implications}` : ''}`).join('\n')}`,
    input.comment ? `THE AUTHOR'S COMMENT (wins over the cards): ${input.comment}` : '',
    input.bible ? `EXISTING BIBLE (only to list contradictions):\n${input.bible}` : '',
  ].filter(Boolean).join('\n\n');
  // names from the pitches only: titles are often in Title Case, where every word looks like a name
  const nouns = properNouns(cards.map((/** @type {any} */ c) => c.pitch).join('\n'));
  const lost = (/** @type {any} */ r) => { const all = `${r.value} ${(r.droppedDetails || []).join(' ')}`; return nouns.filter(n => !all.includes(n)); };
  // sentences nobody picked: the author accepts the cards, not what the merge makes up around them (ADR 128)
  const picked = [...cards.map((/** @type {any} */ c) => `${c.title}. ${c.pitch} ${c.implications || ''}`), input.comment || ''].join('\n');
  const extra = (/** @type {any} */ r) => notFrom(String(r.value || ''), picked, input.bible || '', input.question || '');
  let r = await ask({ purpose: 'brainstorm.merge', system: MERGE_SYSTEM, prompt: base, schema: MERGE_SCHEMA });
  let missing = lost(r || {}), added = extra(r || {});
  if (missing.length || added.length) {
    r = await ask({ purpose: 'brainstorm.merge', system: MERGE_SYSTEM, schema: MERGE_SCHEMA,
      prompt: `${base}\n\nYOUR LAST MERGE:\n${String(r?.value || '')}${missing.length ? `\n\nYour last merge lost these names from the picked cards: ${missing.join(', ')}. Keep each one in value, or list it in droppedDetails.` : ''}${added.length ? `\n\nThese sentences say something that no picked card and no comment says:\n${added.map(x => `- ${x}`).join('\n')}\nWrite them again with only what the cards say, or leave them out.` : ''}` });
    missing = lost(r || {}); added = extra(r || {});
  }
  const source = (/** @type {string} */ n) => cards.find((/** @type {any} */ c) => `${c.title} ${c.pitch}`.includes(n));
  const keptFrom = Object.fromEntries(Object.entries(r?.keptFrom || {}).map(([k, v]) => [k, (Array.isArray(v) ? v : []).map(String).filter(id => ids.has(id))]));
  return {
    field: fields.some((/** @type {any} */ f) => f.key === r?.field) ? r.field : '',
    value: String(r?.value || '').trim(),
    rationale: String(r?.rationale || ''),
    keptFrom,
    droppedDetails: [...(r?.droppedDetails || []).map(String), ...missing.map(n => `${n} (from “${source(n)?.title || 'a picked card'}”)`)],
    contradictions: (r?.contradictions || []).map(String),
    added,
  };
}

/** "You decide": Claude picks one or more cards with a reason. @param {any} input @param {(o: any) => Promise<any>} ask */
async function decide(input, ask) {
  const ids = new Set(input.cards.map((/** @type {any} */ c) => c.id));
  const r = await ask({ purpose: 'brainstorm.decide', schema: DECIDE_SCHEMA,
    system: 'You help a novelist choose between brainstorm cards. Pick the card (or the few cards that combine well) that make the most interesting story. Prefer the bold over the safe. Reply only with JSON: picked (card numbers or ids), reason (one or two sentences).',
    prompt: `QUESTION: ${input.question}\n\nCARDS:\n${input.cards.map((/** @type {any} */ c, /** @type {number} */ i) => `${i + 1}. [${c.id}] ${c.title}: ${c.pitch}`).join('\n')}` });
  // a card id, or its number as shown
  const toId = (/** @type {string} */ p) => (ids.has(p) ? p : /^\d+$/.test(p) ? input.cards[Number(p) - 1]?.id : undefined);
  return { picked: [...new Set((r?.picked || []).map(String).map(toId).filter(Boolean))], reason: String(r?.reason || '') };
}

// ---------- decision history ----------
/** @param {string} topic */
function slug(topic) { return String(topic || 'general').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).join('-').slice(0, 60) || 'general'; }
/** @param {string} topic */
function fileOf(topic) { return `${DIR}/${slug(topic)}.json`; }
/** @param {any} novel @param {string} topic */
function read(novel, topic) { const f = novel.load(fileOf(topic), null); return f && Array.isArray(f.decisions) ? f : { version: 1, topic: slug(topic), decisions: [] }; }

/** All decisions of a topic, newest first. @param {any} novel @param {string} topic */
function list(novel, topic) { return read(novel, topic).decisions.slice().reverse(); }

/** @param {any} novel @param {string} topic @param {string} id */
function get(novel, topic, id) {
  const d = read(novel, topic).decisions.find((/** @type {any} */ x) => x.id === id);
  if (!d) throw Object.assign(new Error('That brainstorm could not be found.'), { code: 'BAD_BRAINSTORM' });
  return d;
}

/** @param {any} novel @param {string} topic @param {any} d */
function save(novel, topic, d) {
  const f = read(novel, topic);
  const i = f.decisions.findIndex((/** @type {any} */ x) => x.id === d.id);
  if (i >= 0) f.decisions[i] = d; else f.decisions.push(d);
  f.decisions = f.decisions.slice(-100);
  novel.store(fileOf(topic), f);
  return d;
}

/** A new decision with its first round of cards. @param {any} novel @param {any} o */
function start(novel, o) {
  return save(novel, o.topic, { id: crypto.randomUUID().slice(0, 8), topic: String(o.topic || ''), question: String(o.question || ''), problem: String(o.problem || ''),
    round: 1, cards: (o.cards || []).map((/** @type {any} */ c) => ({ ...c, round: 1 })), picked: [], starred: [], comment: '', merged: null, rejectedMemory: [],
    blind: !!o.blind, wildness: o.wildness || 'bold', warnings: o.warnings || [], ...(o.direction ? { directions: { 1: String(o.direction) } } : {}), createdAt: new Date().toISOString() });
}

/** Changes the selection, stars, comment, edited card texts or the merge. @param {any} novel @param {string} topic @param {string} id @param {any} patch */
function update(novel, topic, id, patch) {
  const d = get(novel, topic, id);
  const ids = new Set(d.cards.map((/** @type {any} */ c) => c.id));
  if (patch.picked) d.picked = patch.picked.filter((/** @type {string} */ x) => ids.has(x));
  if (patch.starred) d.starred = patch.starred.filter((/** @type {string} */ x) => ids.has(x));
  if (patch.comment != null) d.comment = String(patch.comment);
  if (patch.edit) d.cards = d.cards.map((/** @type {any} */ c) => c.id === patch.edit.id ? { ...c, title: String(patch.edit.title ?? c.title), pitch: String(patch.edit.pitch ?? c.pitch), edited: true } : c);
  if (patch.merged !== undefined) { d.merged = patch.merged; if (patch.merged) d.decidedAt = new Date().toISOString(); }
  if (patch.applied) d.applied = patch.applied;
  if (patch.reason != null) d.reason = String(patch.reason);
  return save(novel, topic, d);
}

/** Premises the author passed over in the rounds so far (not picked, not starred). @param {any} d */
function rejectedMemory(d) {
  const keep = new Set([...(d.picked || []), ...(d.starred || [])]);
  const now = d.cards.filter((/** @type {any} */ c) => c.round === d.round && !keep.has(c.id)).map((/** @type {any} */ c) => `${c.title} — ${c.pitch}`);
  return [...new Set([...(d.rejectedMemory || []), ...now])];
}

/**
 * "8 more" (optionally "in this direction"): remembers what was passed over, then adds the new cards as the next round.
 * @param {any} novel @param {string} topic @param {string} id @param {any[]} cards @param {string} [direction]
 */
function addRound(novel, topic, id, cards, direction) {
  const d = get(novel, topic, id);
  d.rejectedMemory = rejectedMemory(d);
  d.round += 1;
  const dir = String(direction || '').trim();
  if (dir) d.directions = { ...(d.directions || {}), [String(d.round)]: dir };
  d.cards = [...d.cards, ...cards.map(c => ({ ...c, round: d.round, ...(dir ? { direction: dir } : {}) }))];
  return save(novel, topic, d);
}

/** Which source the author picks, over all decisions (blind picks counted apart). @param {any} novel */
function stats(novel) {
  const s = { claude: { shown: 0, picked: 0 }, local: { shown: 0, picked: 0 }, blind: { claude: 0, local: 0 } };
  /** @type {string[]} */
  let names = [];
  try { names = fs.readdirSync(path.join(novel.dir, DIR)).filter(n => /^[a-z0-9-]+\.json$/.test(n)); } catch { /* none yet */ }
  for (const n of names) {
    for (const d of read(novel, n.slice(0, -5)).decisions) {
      for (const c of d.cards) {
        const src = c.source === 'claude' ? 'claude' : 'local';
        s[src].shown++;
        if (d.picked.includes(c.id)) { s[src].picked++; if (d.blind) s.blind[src]++; }
      }
    }
  }
  return s;
}

module.exports = { generate, label, merge, decide, dedupe, properNouns, start, update, get, list, addRound, rejectedMemory, stats, slug, PERSONAS, LADDER, DIR };
