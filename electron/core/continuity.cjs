// Continuity engine v2 (HANDOFF Part 4 P2 #9; ADR 013). A typed state ledger: entities with ids, aliases, a status
// (alive / dead / absent since a chapter) and fields (stats, ranks, anything), per-chapter snapshots, and diffs the
// continuity pass proposes as {entityId, field, from, to, evidenceQuote, chapter} for the author to approve.
// Deterministic validators (no AI) check a chapter's text against it: stat arithmetic and rule bounds, status
// windows against the ledger, near-miss spellings of canonical names ("Firebolt" vs "Fire Bolt"), the order of days,
// and dead or absent characters acting. Stored in .margin/inkwright/continuity.json.
const crypto = require('crypto');
const { distance } = require('./checks.cjs');
const statblock = require('./statblock.cjs');
const levels = require('./levels.cjs');
const { amount, plus } = require('./amount.cjs');

const STORE = 'inkwright/continuity.json';
const ACT = 'said|says|asked|replied|answered|shouted|yelled|whispered|called|muttered|laughed|smiled|nodded|grinned|sighed|ran|walked|climbed|came|went|stepped|stood|sat|turned|looked|grabbed|took|pulled|pushed|held|opened|closed|drew|struck|spat|raised|reached|caught|threw|kissed|leaned|waved';
const MEMORY = /\b(remember(?:ed|s)?|recall(?:ed|s)?|memor(?:y|ies)|used to|grave|ghost|dream(?:ed|t|s)?|had once|once had|would have|in the old days|portrait|statue)\b/i;

const norm = (/** @type {string} */ s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const esc = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const num = (/** @type {any} */ v) => typeof v === 'number' ? v : (typeof v === 'string' && /^-?[\d,]+(\.\d+)?$/.test(v.trim()) ? amount(v) : null);
const slug = (/** @type {string} */ s) => norm(s).slice(0, 40) || 'entity';
const signed = (/** @type {number} */ n) => `${n < 0 ? '-' : '+'} ${Math.abs(n)}`;

/** The continuity state (ADR on continuity v2): entities by id, rules, days, snapshots and the diff log. Values are
 *  author/AI data, so entities stay loosely typed. */
/** @typedef {{ version: number, main: string | null, entities: Record<string, any>, rules: { stats: Record<string, any> }, days: Record<string, any>, snapshots: Record<string, any>, diffs: any[] }} State */
/** @returns {State} */
function empty() { return { version: 2, main: null, entities: {}, rules: { stats: {} }, days: {}, snapshots: {}, diffs: [] }; }

/** @param {any} novel */
function load(novel) { return { ...empty(), ...novel.load(STORE, null) || fromLedger(novel.load('ledger.json', null)) }; }
/** @param {any} novel @param {any} s */
function save(novel, s) { novel.store(STORE, s); }

/** Migration: the v1 ledger ({current: {who: {stat: value}}, items}) becomes entities. @param {any} ledger */
function fromLedger(ledger) {
  const s = empty();
  const add = (/** @type {string} */ name, /** @type {string} */ kind) => {
    let id = slug(name);
    while (s.entities[id] && s.entities[id].name !== name) id += '2';
    s.entities[id] = s.entities[id] || { id, name, kind, aliases: [], status: 'alive', fields: {} };
    return s.entities[id];
  };
  for (const [who, stats] of Object.entries(ledger?.current || {})) Object.assign(add(who, 'character').fields, stats);
  for (const it of ledger?.items || []) add(it.item, /skill|spell|ability/i.test(it.note || '') ? 'skill' : 'item').owner = it.who;
  s.main = Object.keys(s.entities)[0] || null;
  return s;
}

/** The entity a name (or alias) means: exact, then the same letters, then one typo away. @param {any} s @param {string} who */
function resolve(s, who) {
  const all = Object.values(s.entities);
  const w = String(who || '').trim().toLowerCase();
  const names = (/** @type {any} */ e) => [e.name, ...(e.aliases || [])];
  return all.find(e => names(e).some(n => n.toLowerCase() === w))
    || all.find(e => names(e).some(n => norm(n) === norm(w)))
    || all.find(e => names(e).some(n => norm(n).length >= 5 && distance(norm(n), norm(w)) <= 1)) || null;
}

/** Changes with a `fieldId` belong to a section of the Story Bible (moduleState.cjs): they stand only in the list, never in an entity or the ledger. */
/** Do two reported changes speak of the same number? People the ledger does not know yet are the same by name. @param {any} a @param {any} b */
const sameLine = (a, b) => a.field === b.field && !a.fieldId && !b.fieldId && (a.entityId || b.entityId ? a.entityId === b.entityId : norm(a.newEntity) === norm(b.newEntity));
const approvedValue = (/** @type {any} */ s, /** @type {any} */ d) => { const e = d.entityId ? s.entities[d.entityId] : null; return (e ? (d.field === 'status' ? e.status : e.fields[d.field]) : null) ?? null; };
/** Where a change leads from a value; a value that is not a number stays, for the author to correct. @param {any} from @param {any} d */
const leads = (from, d) => (adds(d) ? plus(from, d.change) ?? from : d.to);
/** Does it add to what was there, or name the new value itself? "+2, now 15" from 12 names the value; the check of the arithmetic speaks up. @param {any} d */
const adds = d => typeof d.change === 'number' && String(plus(d.from, d.change)) === String(d.to);

/** The changes still waiting, one after the other from the approved value: 10 → 12, then 12 → 15. @param {any} s @param {any} d any change of that number */
function chain(s, d) {
  let v = approvedValue(s, d);
  for (const x of s.diffs) if (x.status === 'pending' && sameLine(x, d)) { const to = leads(v, x); x.from = v; v = x.to = to; }
}

/**
 * Turns what the continuity pass reported into pending diffs. Nothing in the ledger changes until approved.
 * @param {any} s @param {number} chapter @param {{ who: string, field: string, change?: number, to?: any, evidenceQuote?: string }[]} reported @param {string} text
 */
function propose(s, chapter, reported, text = '') {
  const flat = String(text).replace(/\s+/g, ' ');
  const out = [];
  for (const r of reported || []) {
    const field = String(r.field || '').trim();
    if (!field) continue;
    const e = resolve(s, r.who), change = num(r.change);
    const quote = String(r.evidenceQuote || '').trim();
    /** @type {any} */
    const d = { id: crypto.randomUUID(), entityId: e ? e.id : null, ...(e ? {} : { newEntity: String(r.who || '').trim() }), field, from: null, to: null, change,
      evidenceQuote: quote, evidenceFound: !!quote && flat.includes(quote.replace(/\s+/g, ' ')), chapter, status: 'pending' };
    const before = s.diffs.findLast((/** @type {any} */ x) => x.status === 'pending' && sameLine(x, d));
    d.from = before ? before.to : approvedValue(s, d);
    d.to = r.to ?? (change === null ? null : plus(d.from, change) ?? d.from);
    s.diffs.push(d);
    out.push(d);
  }
  return out;
}

/** Approve (optionally with a corrected value) or reject one diff. @param {any} s @param {string} id @param {'approve'|'reject'} how @param {{ to?: any }} [edit] */
function decide(s, id, how, edit = {}) {
  const d = s.diffs.find((/** @type {any} */ x) => x.id === id);
  if (!d) throw new Error('Unknown diff.');
  if (d.status !== 'pending') return d;
  if (d.fieldId) { if (how === 'approve' && edit.to !== undefined) d.to = String(edit.to).trim() || d.to; d.status = how === 'approve' ? 'approved' : 'rejected'; return d; }
  if (how === 'reject') { d.status = 'rejected'; chain(s, d); return d; }
  if (edit.to !== undefined) {
    const old = { ...d }, from = d.from === null ? 0 : amount(d.from), to = amount(edit.to);
    d.to = edit.to;
    if (from !== null && to !== null && adds(old)) d.change = Math.round((to - from) * 1e6) / 1e6; else d.change = null;
  }
  if (!d.entityId) {
    let e = resolve(s, d.newEntity);
    if (!e) {
      const nid = slug(d.newEntity);
      e = s.entities[nid] = { id: nid, name: d.newEntity, kind: 'character', aliases: [], status: 'alive', fields: {} };
    }
    for (const x of s.diffs) if (!x.entityId && x !== d && norm(x.newEntity) === norm(d.newEntity)) x.entityId = e.id;
    d.entityId = e.id;
  }
  const e = s.entities[d.entityId];
  if (d.field === 'status') { e.status = String(d.to); e.since = d.chapter; } else e.fields[d.field] = leads(e.fields[d.field], d);
  d.status = 'approved';
  chain(s, d);
  return d;
}

/** Copies the entities as they stand after a chapter. @param {any} s @param {number} chapter */
function snapshot(s, chapter) { s.snapshots[String(chapter)] = JSON.parse(JSON.stringify(s.entities)); return s; }

/** The day a chapter is set on ("Day 5", "day 12"), or null. @param {string} text */
function dayOf(text) { const m = String(text).match(/\bday (\d{1,4})\b/i); return m ? Number(m[1]) : null; }

/** Status-window lines: "Strength: 14", "[Level: 4]" (which the editor saves as "\[Level: 4\]"), "| HP: 20 |". @param {string} text */
function windowStats(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    const m = line.replace(/\\([[\]|])/g, '$1').match(/^\s*[[|]?\s*([A-Z][A-Za-z' ]{0,24}?)\s*:\s*(-?\d+(?:\.\d+)?)\s*[\]|]?\s*$/);
    if (m) out.push({ stat: (m[1] ?? '').trim(), value: Number(m[2]), line: line.trim() });
  }
  return out;
}

const N = '[-−]?(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?';
const SUM = `${N}(?:\\s*[-+−]\\s*${N})+`;
const LAYOUTS = {
  plain: new RegExp(`^(${N})$`),
  sum: new RegExp(`^(${SUM})\\s*=\\s*(${N})$`),                                        // 12 + 2 = 14
  parts: new RegExp(`^(${N})\\s*\\(\\s*(${SUM})\\s*\\)$`),                                // 14 (12 + 2)
  arrow: new RegExp(`^(${N})\\s*(?:→|->|=>)\\s*(${N})(?:\\s*\\(\\s*([-+−]\\s*\\d[\\d,.]*)\\s*\\))?$`), // 12 → 14 (+2)
  bonus: new RegExp(`^(${N})\\s*\\(\\s*([-+−]\\s*\\d[\\d,.]*)\\s*\\)$`),                       // 14 (+2)
};
const EXPERIENCE = /\b(xp|exp|ep|experience|erfahrung)\b/i;
/** @param {string | undefined} s */
const plainNumber = s => Number(String(s).replace(/−/g, '-').replace(/[\s,]/g, ''));
/** @param {string | undefined} s */
const addUp = s => { const t = String(s).replace(/−/g, '-').replace(/[\s,]/g, ''); return round([...t.matchAll(/[-+]?\d+(?:\.\d+)?/g)].reduce((n, m) => n + Number(m[0]), 0)); };
const round = (/** @type {number} */ n) => Math.round(n * 1e6) / 1e6;

/**
 * One value of a stat block: what it says the stat is now (`values`: more than one when it can be read in two ways),
 * and, when the row does its own arithmetic, the result it gives and the right one. null for any other layout.
 * @param {string} label @param {string} value @returns {{ values: number[], says?: number, right?: number } | null}
 */
function readValue(label, value) {
  const v = value.trim();
  let m = v.match(LAYOUTS.plain);
  if (m) return { values: [plainNumber(m[1])] };
  if ((m = v.match(LAYOUTS.sum))) return { values: [plainNumber(m[2])], says: plainNumber(m[2]), right: addUp(m[1]) };
  if ((m = v.match(LAYOUTS.parts))) return { values: [plainNumber(m[1])], says: plainNumber(m[1]), right: addUp(m[2]) };
  if ((m = v.match(LAYOUTS.arrow))) {
    const to = plainNumber(m[2]);
    // Experience starts again at a new level, so its change does not have to add up.
    return m[3] && !EXPERIENCE.test(label) ? { values: [to], says: to, right: round(plainNumber(m[1]) + plainNumber(m[3])) } : { values: [to] };
  }
  // "14 (+2)" can mean 14 after a gain of 2, or 14 and a bonus of 2.
  if ((m = v.match(LAYOUTS.bonus))) return { values: [plainNumber(m[1]), round(plainNumber(m[1]) + plainNumber(m[2]))] };
  return null;
}

/**
 * The stats a stat block shows (ADR 042), and the character it names with a "Name:" row.
 * @param {ReturnType<typeof statblock.split>['blocks'][number]} b
 */
function blockStats(b) {
  const lines = b.body.split('\n').map(l => l.trim());
  /** @type {{ stat: string, line: string, values: number[], says?: number, right?: number }[]} */
  const stats = [];
  let name = '';
  for (const r of [...(b.title ? [{ text: `[${b.title}]` }] : []), ...b.rows]) {
    if ('divider' in r) continue;
    if ('text' in r) { stats.push(...windowStats(r.text).map(w => ({ stat: w.stat, line: w.line, values: [w.value] }))); continue; }
    const stat = r.label.replace(/^[[|]\s*/, ''), value = r.value.replace(/\s*[\]|]$/, '');
    if (/^name$/i.test(stat)) { name = value; continue; }
    const got = readValue(stat, value);
    if (got) stats.push({ stat, line: lines.find(l => l.startsWith(r.label) && l.endsWith(r.value)) || `${r.label}: ${r.value}`, ...got });
  }
  return { name, stats };
}

/**
 * Deterministic checks of one chapter against the ledger. Pending diffs for this chapter count as the expected state.
 * @param {any} s @param {{ chapter: number, text: string, flashback?: boolean, skills?: { skill: string, owner: string, names: string[], from: number, until: number }[], leveling?: any }} o
 * @returns {{ kind: string, severity: 'error'|'warn', message: string, entityId?: string, quote?: string, found?: string, canonical?: string }[]}
 */
function validate(s, { chapter, text, flashback = false, skills = [], leveling = null }) {
  /** @type {any[]} */
  const issues = [];
  const t = String(text || '');
  const rules = s.rules?.stats || {};
  const ruleCheck = (/** @type {string} */ stat, /** @type {number} */ v, /** @type {string} */ where) => {
    const r = Object.entries(rules).find(([k]) => k.toLowerCase() === stat.toLowerCase())?.[1];
    if (!r) return;
    if (r.min != null && v < r.min) issues.push({ kind: 'rule', severity: 'error', message: `${stat} is ${v} ${where}, below the minimum of ${r.min}.` });
    if (r.max != null && v > r.max) issues.push({ kind: 'rule', severity: 'error', message: `${stat} is ${v} ${where}, above the maximum of ${r.max}.` });
  };

  // 1. arithmetic of this chapter's diffs, and the rule bounds
  /** @type {Record<string, Record<string, number>>} */
  const expected = {};
  for (const d of s.diffs.filter((/** @type {any} */ x) => x.chapter === chapter && x.status !== 'rejected' && !x.fieldId)) {
    const from = num(d.from), to = num(d.to), change = num(d.change);
    const name = s.entities[d.entityId]?.name || d.newEntity || '?';
    if (from !== null && change !== null && to !== null && from + change !== to)
      issues.push({ kind: 'arithmetic', severity: 'error', entityId: d.entityId, message: `${name}'s ${d.field}: ${from} ${signed(change)} = ${from + change}, but the continuity pass says ${to}.` });
    const truth = from !== null && change !== null ? from + change : to;
    if (truth !== null && d.entityId) (expected[d.entityId] = expected[d.entityId] || {})[d.field.toLowerCase()] = truth;
    if (to !== null) ruleCheck(d.field, to, `after chapter ${chapter}`);
    if (d.evidenceQuote && d.evidenceFound === false) issues.push({ kind: 'evidence', severity: 'warn', entityId: d.entityId, message: `The quote for ${name}'s ${d.field} is not in the chapter: “${d.evidenceQuote}”.` });
  }

  // 2. status windows against the ledger: the main character's, or in a stat block the one of the character it names
  const main = s.main && s.entities[s.main];
  /** @param {any} who @param {{ stat: string, values: number[], line: string }} w */
  const windowCheck = (who, w) => {
    ruleCheck(w.stat, w.values[0] ?? NaN, 'in the status window');
    if (!who) return;
    const key = Object.keys(who.fields).find(k => k.toLowerCase() === w.stat.toLowerCase());
    const want = expected[who.id]?.[w.stat.toLowerCase()] ?? (key ? num(who.fields[key]) : null);
    if (want !== null && want !== undefined && !w.values.includes(want))
      issues.push({ kind: 'window', severity: 'error', entityId: who.id, quote: w.line, message: `The status window says ${w.stat} ${w.values[0]}; the ledger says ${want}${who === main ? '' : ` for ${who.name}`}.` });
  };
  const { blocks, rest } = statblock.split(t);
  for (const w of windowStats(rest)) windowCheck(main, { ...w, values: [w.value] });
  for (const b of blocks) {
    const { name, stats } = blockStats(b);
    const off = leveling && b.kind === 'status' ? levels.windowMismatch(leveling, b.rows.flatMap(r => ('label' in r ? [r] : []))) : '';
    if (off) issues.push({ kind: 'level', severity: 'warn', message: off });
    // A skill's or an item's level is its own, not the character's.
    const who = !['status', 'notice'].includes(b.kind) ? null : name ? resolve(s, name) : main;
    for (const w of stats) {
      if (w.right !== undefined && w.says !== w.right) issues.push({ kind: 'arithmetic', severity: 'error', quote: w.line, message: `A stat block says “${w.line}”, but that makes ${w.right}.` });
      windowCheck(who, w);
    }
  }

  // level against experience (ADR 115), only for a character whose numbers this chapter changed
  if (leveling) for (const [id, fresh] of Object.entries(expected)) {
    const e = s.entities[id], off = e && Object.keys(fresh).some(k => levels.COUNTS.test(k)) ? levels.mismatch(leveling, { ...Object.fromEntries(Object.entries(e.fields).map(([k, v]) => [k.toLowerCase(), v])), ...fresh }, e.name) : '';
    if (off) issues.push({ kind: 'level', severity: 'warn', entityId: id, message: off });
  }

  // 3. near-miss spellings of canonical names (skills, items, characters, places)
  const tokens = [...t.matchAll(/[\p{L}\p{N}'’-]+/gu)];
  const seen = new Set();
  for (const e of Object.values(s.entities)) for (const canonical of [e.name, ...(e.aliases || [])]) {
    const c = norm(canonical), n = canonical.trim().split(/\s+/).length;
    if (c.length < 5) continue;
    for (let len = Math.max(1, n - 1); len <= n + 1; len++) for (let i = 0; i + len <= tokens.length; i++) {
      const first = tokens[i], last = tokens[i + len - 1];
      if (!first || !last) continue;
      const start = first.index;
      const raw = t.slice(start, /** @type {number} */ (last.index) + last[0].length);
      if (/\n/.test(raw) || !/^\p{Lu}/u.test(raw) || raw.toLowerCase() === canonical.toLowerCase()) continue;
      const r = norm(raw);
      const near = r === c || (c.length >= 6 && Math.abs(r.length - c.length) <= 1 && distance(r, c) <= 1);
      if (!near || seen.has(raw) || Object.values(s.entities).some(x => [x.name, ...(x.aliases || [])].some(a => a.toLowerCase() === raw.toLowerCase()))) continue;
      seen.add(raw);
      issues.push({ kind: 'name', severity: 'warn', entityId: e.id, found: raw, canonical, message: `“${raw}” looks like “${canonical}”.` });
    }
  }

  // 4. the order of days
  const day = dayOf(t);
  const before = Object.entries(s.days || {}).filter(([c]) => Number(c) < chapter).sort((a, b) => Number(b[0]) - Number(a[0]))[0];
  if (!flashback && day !== null && before && day < before[1])
    issues.push({ kind: 'timeline', severity: 'warn', message: `This chapter is set on day ${day}, but chapter ${before[0]} was already day ${before[1]}. Mark it as a flashback if that is on purpose.` });

  // 5. dead or absent characters acting (memories and flashbacks are fine)
  if (!flashback) for (const e of Object.values(s.entities)) {
    if (e.kind !== 'character' || !['dead', 'absent'].includes(e.status) || !(e.since < chapter)) continue;
    const names = [e.name, ...(e.aliases || [])].filter(n => n.length >= 3).map(esc).join('|');
    if (!names) continue;
    // \b knows plain Latin letters only: Élodie and Иван were never found
    const rx = new RegExp(`(?<![\\p{L}\\p{N}])(?:(?:${names})(?:['’]s)?\\s+(?:${ACT})|(?:${ACT})\\s+(?:${names}))(?![\\p{L}\\p{N}])`, 'iu');
    for (const sentence of t.split(/(?<=[.!?])\s+|\n+/)) {
      if (!rx.test(sentence) || MEMORY.test(sentence)) continue;
      issues.push({ kind: e.status, severity: e.status === 'dead' ? 'error' : 'warn', entityId: e.id, quote: sentence.trim(),
        message: e.status === 'dead' ? `${e.name} died in chapter ${e.since}, but acts here.` : `${e.name} has been away since chapter ${e.since}, but acts here.` });
      break;
    }
  }

  // 6. a skill used before the character has it, or after they lost it (chapter ranges on the sheet, ADR 075)
  if (!flashback) issues.push(...skillIssues(s, chapter, t, skills));
  return issues;
}

/** Wanting, fearing or lacking a skill is not using it. */
const NOT_YET = /\b(will|would|could|someday|one day|not yet|never|without|wish(?:ed|es)?|want(?:ed|s)?|hope[ds]?|if only|learn(?:ed|s|ing)? (?:to|of|about)|heard of|teach|taught|lost)\b/i;

/**
 * Names a skill in a paragraph with its owner, outside its chapters. For the main character the paragraph need not name
 * them (first person), unless it names someone who does have the skill by now. One issue per skill and owner.
 * @param {any} s @param {number} chapter @param {string} text
 * @param {{ skill: string, owner: string, names: string[], from: number, until: number }[]} skills
 */
function skillIssues(s, chapter, text, skills) {
  /** @type {any[]} */
  const out = [];
  const word = (/** @type {string[]} */ xs) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${xs.filter(x => x.length >= 2).map(esc).join('|')})(?![\\p{L}\\p{N}])`, 'u');
  for (const k of skills) {
    if ((k.from <= chapter && k.until >= chapter) || !k.names.some(n => n.length >= 2)) continue;
    const rx = word([k.skill]), who = word(k.names), single = !/\s/.test(k.skill.trim());
    if (!rx.test(text)) continue;
    const able = skills.filter(x => x.skill === k.skill && x !== k && x.from <= chapter && x.until >= chapter);
    const isMain = !!s.main && resolve(s, k.owner)?.id === s.main;
    const hit = text.split(/\n+/).filter(p => (who.test(p) || isMain) && !able.some(x => word(x.names).test(p))).flatMap(p => p.split(/(?<=[.!?])\s+/)).find(sentence => {
      const m = rx.exec(sentence);
      // one common word at the start of a sentence ("Dash across!") is only a skill when it stands in brackets
      return !!m && !MEMORY.test(sentence) && !NOT_YET.test(sentence) && !(single && !/[[(]\s*$/.test(sentence.slice(0, m.index)) && /^[^\p{L}\p{N}]*$/u.test(sentence.slice(0, m.index)));
    });
    if (!hit) continue;
    const id = resolve(s, k.owner)?.id;
    out.push({ kind: 'skill', severity: 'warn', quote: hit.trim(), ...(id ? { entityId: id } : {}),
      message: chapter < k.from ? `${k.owner} seems to use ${k.skill} here, but gets it in chapter ${k.from} (Cast, Skills).` : `${k.owner} seems to use ${k.skill} here, but has it only until chapter ${k.until} (Cast, Skills).` });
  }
  return out;
}

/**
 * After a chapter is saved: files the continuity pass's changes as diffs, records the day, runs the validators and
 * keeps the issues for the chapter. @param {any} novel
 * @param {{ number: number, text: string, reported?: any[], flashback?: boolean }} o
 */
function afterChapter(novel, { number, text, reported = [], flashback = false }) {
  const s = load(novel);
  const diffs = propose(s, number, reported, text);
  const day = dayOf(text);
  if (day !== null && !flashback) s.days[String(number)] = day;
  /** @type {any[]} */
  let skills = [];
  try { skills = require('../builders/skillAdvice.cjs').timed(novel); } catch (e) { console.warn('[inkwright] the skill check was skipped:', /** @type {any} */ (e).code || 'error'); }   // the other checks still run
  const issues = validate(s, { chapter: number, text, flashback, skills, leveling: require('../builders/powers.cjs').get(novel).system?.leveling });
  s.issues = { ...(s.issues || {}), [String(number)]: issues };
  save(novel, s);
  return { diffs, issues };
}

/** What a chapter did to one number, in the ledger's list of changes per chapter: put right, or taken out. @param {any} ledger @param {any} d @param {string[]} names @param {string} was @param {string} now */
function amend(ledger, d, names, was, now) {
  const row = (ledger.perChapter || []).find((/** @type {any} */ r) => Number(String(r.chapter ?? '').match(/\d+/)?.[0]) === d.chapter);
  if (!row) return;
  const parts = String(row.changes || '').split(/;\s*/), i = parts.findIndex(p => names.some(n => norm(p) === norm(`${n} ${d.field} ${was}`) && p.endsWith(was)));
  if (i < 0) return;
  if (now) parts[i] = `${(parts[i] || '').slice(0, -was.length)}${now}`; else parts.splice(i, 1);
  row.changes = parts.join('; ');
}

/**
 * Approve or reject a diff, and keep the v1 ledger (what the writer reads) in step. The ledger took the change when the
 * chapter was written, so only a correction or a "no" moves it, by just that much: later chapters keep what they added.
 * @param {any} novel @param {string} id @param {'approve'|'reject'} how @param {{ to?: any }} [edit]
 */
function decideAndSync(novel, id, how, edit = {}) {
  const s = load(novel), before = s.diffs.find((/** @type {any} */ x) => x.id === id), old = before && { ...before };
  const d = decide(s, id, how, edit);
  save(novel, s);
  const e = s.entities[d.entityId], name = e?.name || d.newEntity, ledger = novel.load('ledger.json', null);
  if (d.fieldId || !ledger || !name || d.field === 'status' || old.status !== 'pending') return s;
  const cur = (ledger.current[name] = ledger.current[name] || {}), has = cur[d.field], approved = d.status === 'approved', to = approved ? d.to : old.from;
  const same = (/** @type {any} */ a, /** @type {any} */ b) => String(a ?? '') === String(b ?? '');
  const mark = (/** @type {any} */ x) => (typeof x.change !== 'number' ? `→ ${x.to}` : `${x.change > 0 ? '+' : ''}${x.change}`);
  const later = s.diffs.slice(s.diffs.indexOf(d) + 1).filter((/** @type {any} */ x) => x.status !== 'rejected' && sameLine(x, d));
  if (!later.length || has === undefined) { if (to === null || to === undefined) delete cur[d.field]; else cur[d.field] = to; }
  else if (!same(to, old.to) && later.every(adds)) {   // a value named later stands as it is
    const a = old.to === null ? 0 : amount(old.to), b = to === null ? 0 : amount(to);
    if (a !== null && b !== null) cur[d.field] = plus(has, b - a) ?? has;
  }
  if (!same(to, old.to)) amend(ledger, { ...old }, [name, ...(e?.aliases || [])], mark(old), approved ? mark(d) : '');
  novel.store('ledger.json', ledger);
  novel.write('Progression Ledger.md', require('./pipeline.cjs').renderLedger(ledger, novel.title()), 'edit', `Continuity: ${name}'s ${d.field} ${approved ? `set to ${d.to}` : `without the change of chapter ${d.chapter}`}`);
  return s;
}

const STATUS = new Set(['alive', 'dead', 'absent']);

/** @param {any} novel @param {string} id @param {{ status?: string, since?: number, aliases?: string[], kind?: string }} patch */
function updateEntity(novel, id, patch) {
  const s = load(novel);
  const e = s.entities[id];
  if (!e) throw new Error('Unknown entity.');
  if (patch.status !== undefined) {
    if (!STATUS.has(patch.status)) throw new Error('The status must be alive, dead or absent.');
    e.status = patch.status;
    if (patch.status === 'alive') delete e.since; else e.since = Number(patch.since) || e.since || 1;
  }
  if (patch.aliases !== undefined) e.aliases = patch.aliases.map(a => String(a).trim()).filter(Boolean);
  if (patch.kind !== undefined) e.kind = String(patch.kind);
  save(novel, s);
  return s;
}

/** @param {any} novel @param {string} id */
function setMain(novel, id) {
  const s = load(novel);
  if (!s.entities[id]) throw new Error('Unknown entity.');
  s.main = id;
  save(novel, s);
  return s;
}

module.exports = { afterChapter, decideAndSync, updateEntity, setMain, load, save, fromLedger, resolve, propose, decide, snapshot, validate, dayOf, windowStats, empty, STORE };
