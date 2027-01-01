// Reconciliation at the end (HANDOFF 2.2c; ADR 010). Brainstorm ideas are made without the rules; this step checks
// new or changed entries (or, as the "Bible conformance pass", every entry) against the rules. Each conflict comes
// with two fixes: (a) change the new idea as little as possible, (b) change the old rule, with its knock-on effects.
// Nothing is applied until the author picks a fix or "keep as an intentional exception" (stored with a note). Each
// applied fix rewrites the documents as one History step.
//
// Targets are text values in setup.json: "field:<key>" or "list:<list>:<entry name>:<field key>".
const recall = require('./recall.cjs');
const crypto = require('crypto');
const catalog = require('./catalog.cjs');
const planner = require('./planner.cjs');
const brainstorm = require('./brainstorm.cjs');

const STORE = 'inkwright/reconcile.json';
const FIX = { type: 'object', properties: { target: { type: 'string' }, value: { type: 'string' }, summary: { type: 'string' }, knockOn: { type: 'array', items: { type: 'string' } } }, required: ['target', 'value', 'summary'] };
const SCHEMA = { type: 'object', properties: { conflicts: { type: 'array', items: { type: 'object', properties: {
  entry: { type: 'string' }, rule: { type: 'string' }, evidence: { type: 'string' }, fixIdea: FIX, fixRule: FIX,
}, required: ['entry', 'rule', 'evidence', 'fixIdea', 'fixRule'] } } }, required: ['conflicts'] };

const SYSTEM = `You check a novelist's plan for conflicts between entries and the established rules (world rules, the power system, the style guide, roadmap facts). Only real conflicts, each with the evidence (quote both sides). Never change anything yourself. For every conflict give two fixes:
- fixIdea: change the NEW entry as little as possible while keeping its core idea;
- fixRule: change the OLD rule so the new idea fits, and list in knockOn which other entries or chapters that touches.
Each fix has: target (exactly one of the TARGETS given), value (the full new text for that target), summary (one sentence).
Reply only with JSON. No conflicts: {"conflicts": []}.`;

/** Every text value of the plan, by target. @param {any} s */
function targets(s) {
  /** @type {{ target: string, label: string, value: string }[]} */
  const out = [];
  for (const f of catalog.fields) { const v = String(s.values?.[f.key] || '').trim(); if (v) out.push({ target: `field:${f.key}`, label: f.title, value: v }); }
  for (const l of catalog.lists) {
    for (const e of s.lists?.[l.id] || []) {
      for (const f of l.fields) { const v = String(e.fields?.[f.key] || '').trim(); if (v) out.push({ target: `list:${l.id}:${e.name}:${f.key}`, label: `${l.singular} “${e.name}”, ${f.label}`, value: v }); }
    }
  }
  return out;
}

/** Brainstorm entries that were put into the plan and not checked yet. @param {any} novel */
function pending(novel) {
  const s = novel.load('setup.json', null);
  if (!s) return [];
  const done = new Set(novel.load(STORE, null)?.checked || []);
  /** @type {any[]} */
  const out = [];
  for (const t of catalog.topics) {
    for (const d of brainstorm.list(novel, t.id)) {
      if (!d.applied || done.has(d.id) || !d.merged?.field) continue;
      out.push({ decision: d.id, topic: t.id, target: `field:${d.merged.field}`, value: String(s.values?.[d.merged.field] || d.merged.value) });
    }
  }
  return out;
}

/** @param {any} novel */
function read(novel) { const f = novel.load(STORE, null); return f && Array.isArray(f.runs) ? f : { version: 1, runs: [], checked: [] }; }

/** @param {any} s @param {any} fix @param {Set<string>} known */
function cleanFix(s, fix, known) {
  if (!fix || !known.has(String(fix.target)) || !String(fix.value || '').trim()) return null;
  return { target: String(fix.target), value: String(fix.value).trim(), summary: String(fix.summary || ''), knockOn: (fix.knockOn || []).map(String) };
}

/** A list in parts of at most `max`. @template T @param {T[]} list @param {(x: T) => number} size @param {number} max @returns {T[][]} */
function inParts(list, size, max) {
  /** @type {T[][]} */
  const out = [[]];
  let n = 0;
  for (const x of list) { if (n && n + size(x) > max) { out.push([]); n = 0; } out[out.length - 1]?.push(x); n += size(x); }
  return out;
}

/**
 * Asks for conflicts. { all: false } checks the pending brainstorm entries; { all: true } every entry. Stores the run;
 * changes nothing in the plan. @param {any} novel @param {{ all?: boolean, room?: number, onPart?: (n: number, of: number) => void }} o room: characters a prompt may have @param {(o: any) => Promise<any>} ask
 */
async function check(novel, { all = false, room = 400000, onPart } = {}, ask) {
  const s = novel.load('setup.json', null);
  if (!s) throw new Error('There is no plan to check yet.');
  const every = targets(s);
  const known = new Set(every.map(t => t.target));
  const fresh = all ? every : pending(novel).filter(p => known.has(p.target)).map(p => every.find(t => t.target === p.target));
  const f = read(novel);
  const run = { id: crypto.randomUUID().slice(0, 8), at: new Date().toISOString(), scope: all ? 'all' : 'new', checking: fresh.map(t => t?.target), decisions: all ? [] : pending(novel).map(p => p.decision), conflicts: /** @type {any[]} */ ([]) };
  if (fresh.length) {
    const row = (/** @type {any} */ t) => `[${t.target}] ${t.label}: ${t.value}`;
    // for the look-up (ADR 130) each line starts like a line of the plan, so it is found by the name of its entry
    const plan = every.map(t => { const [kind, list, ...rest] = t.target.split(':'); return `${kind === 'field' ? `${list}:` : `${list} “${rest.slice(0, -1).join(':')}”:`} ${row(t)}`; }).join('\n');
    const except = s.exceptions?.length ? `\n\nINTENTIONAL EXCEPTIONS (not conflicts):\n${s.exceptions.map((/** @type {any} */ e) => `- ${e.about}: ${e.note}`).join('\n')}` : '';
    // A plan too long for the model is checked in parts, each against what belongs to it
    const parts = plan.length * (all ? 1 : 1.2) <= room ? [fresh] : inParts(fresh, t => row(t).length + 1, Math.floor(room * 0.4));
    const found = [];
    for (const [i, part] of parts.entries()) {
      const entries = part.map(row).join('\n');
      onPart?.(i + 1, parts.length);
      const whole = all && parts.length === 1;   // every entry is in the plan already: not twice
      const r = await ask({ purpose: 'plan.reconcile', system: SYSTEM, schema: SCHEMA,
        prompt: `${whole ? 'Check EVERY entry of the plan against the rules and against each other.' : all ? 'Check these entries against the established plan and against each other.' : 'Check these NEW entries against the established plan.'}\n\n${whole ? '' : `ENTRIES TO CHECK:\n${entries}\n\n`}THE ESTABLISHED PLAN (TARGETS):\n${parts.length === 1 ? every.map(row).join('\n') : recall.fit(plan, { room: Math.floor(room * 0.55), focus: entries }).text}${except}` });
      found.push(...(r?.conflicts || []));
    }
    const twice = new Set();
    const conflicts = found.filter(c => { const k = [c.entry, c.rule].sort().join('|'); return parts.length === 1 || (!twice.has(k) && twice.add(k)); });
    const label = (/** @type {string} */ t) => every.find(x => x.target === t)?.label || t;
    run.conflicts = conflicts.map((/** @type {any} */ c) => ({ id: crypto.randomUUID().slice(0, 6), entry: String(c.entry || ''), rule: String(c.rule || ''), entryLabel: label(String(c.entry || '')), ruleLabel: label(String(c.rule || '')), evidence: String(c.evidence || ''),
      fixIdea: cleanFix(s, c.fixIdea, known), fixRule: cleanFix(s, c.fixRule, known), choice: null, note: '' }));
  }
  f.runs = [...f.runs, run].slice(-30);
  if (!run.conflicts.length) f.checked = [...new Set([...(f.checked || []), ...run.decisions])];
  novel.store(STORE, f);
  return run;
}

/** Sets one target in setup.json. @param {any} s @param {string} target @param {string} value */
function setTarget(s, target, value) {
  s.changed = [];
  if (target.startsWith('field:')) { planner.set(s, target.slice(6), value); return; }
  const [, list = '', ...rest] = target.split(':');
  const key = rest.pop();
  const name = rest.join(':');
  const e = (s.lists?.[list] || []).find((/** @type {any} */ x) => x.name === name);
  if (!e || !key) throw new Error('That rule no longer exists in the plan.');
  e.fields = { ...e.fields, [key]: value };
}

/**
 * The author's choice for one conflict: 'idea' | 'rule' applies that fix; 'keep' stores an intentional exception.
 * @param {any} novel @param {string} runId @param {string} conflictId @param {'idea'|'rule'|'keep'} choice @param {string} [note]
 */
function resolve(novel, runId, conflictId, choice, note = '') {
  const f = read(novel);
  const run = f.runs.find((/** @type {any} */ r) => r.id === runId);
  const c = run?.conflicts.find((/** @type {any} */ x) => x.id === conflictId);
  if (!c) throw new Error('That check could not be found. Run “Check against my rules” again.');
  const s = novel.load('setup.json');
  if (choice === 'keep') {
    s.exceptions = [...(s.exceptions || []), { about: c.entry, rule: c.rule, note: String(note || 'Kept on purpose.'), date: new Date().toISOString() }];
    novel.store('setup.json', s);
  } else {
    const fix = choice === 'idea' ? c.fixIdea : choice === 'rule' ? c.fixRule : null;
    if (!fix) throw new Error('There is no such fix for this conflict. Pick the other fix, or keep it as an exception.');
    setTarget(s, fix.target, fix.value);
    s.edited = [...new Set([...(s.edited || []), fix.target.startsWith('field:') ? fix.target.slice(6) : `${fix.target.split(':')[1]}:${fix.target.split(':').slice(2, -1).join(':')}`])];
    s.reviewed = false;
    novel.store('setup.json', s);
    planner.writeDocs(novel, s, { summary: `Rules checked: ${fix.summary || 'a conflict was fixed'}` });
  }
  c.choice = choice; c.note = choice === 'keep' ? String(note || '') : '';
  if (run.conflicts.every((/** @type {any} */ x) => x.choice)) f.checked = [...new Set([...(f.checked || []), ...(run.decisions || [])])];
  novel.store(STORE, f);
  return run;
}

/** The newest run with conflicts still open, or null. @param {any} novel */
function open(novel) { return [...read(novel).runs].reverse().find((/** @type {any} */ r) => r.conflicts.some((/** @type {any} */ c) => !c.choice)) || null; }

module.exports = { check, resolve, pending, open, targets, STORE };
