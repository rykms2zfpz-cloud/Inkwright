// Look-up memory for prompts (ADR 130). A plan or Story Bible that is too long for a model's window used to be cut at the end, so the places, factions and threads were simply
// gone and the AI made up new ones. Here such a text is taken apart into notes, one per person, place, rule or decision, like the notes of an Obsidian vault. A prompt gets the
// notes that matter for its task (named in it, linked to those, or about the same things), and the names of all others, so the AI knows what exists and can ask for it.
const { automaton, scan } = require('./names.cjs');

/** @typedef {{ id: number, kind: string, name: string, aliases: string[], text: string, path: string, weight: number }} Note weight: 3 the heart of the story, 2 important, 1 normal, 0 style */

const FIELD = /^([a-z]+\.[A-Za-z]+):\s/, ENTRY = /^([a-z]+) “(.+?)”:/;
/** @param {string} key */
const fieldWeight = key => (/^(core|world)\./.test(key) ? 3 : /^plan\.(start|end|turns|escalation|bigbad|finale|fixed)$/.test(key) ? 2 : /^plan\./.test(key) ? 1 : 0);
/** @type {Record<string, number>} */
const LIST_WEIGHT = { rules: 3, characters: 2, arcs: 2, antagonists: 2, banned: 0 };
/** @param {string} path the headings, lower case */
const pathWeight = path => (/style|voice|craft|format|spelling|schedule|glossary/.test(path) ? 0 : /\bcore|premise|heart|spark|world rules|world$|power|magic/.test(path) ? 3 : /main character|protagonist|arcs?\b|spine|ending/.test(path) ? 2 : 1);

/** "Mara Venn" is also found as "Mara" and "Venn". @param {string} name */
const parts = name => { const w = name.split(/\s+/).filter(x => /^\p{Lu}[\p{L}'’-]{2,}$/u.test(x) && !/^(The|Der|Die|Das|Lord|Lady|King|Queen|House|City|Old|New)$/.test(x)); return w.length > 1 ? w : []; };

/** The name a line of a document is about: its bold start, or what stands before a colon or dash. @param {string} line */
function nameOf(line) {
  const t = line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '').replace(/^\|\s*/, '');
  const m = t.match(/^\*\*(.+?)\*\*/) || t.match(/^(?:Rule|Tier|Mystery|Arc \d+)\s+—?\s*[“"]?(.{2,60}?)["”]?\s*(?:[:(]|$)/) || t.match(/^([^:|—–.]{2,60}?)\s*(?::|\s[—–→]\s|\|)/);
  return m ? String(m[1]).replace(/[:*_]/g, '').trim() : '';
}

/**
 * The notes of a text: the planner's digest (one line per decision or entry), or a document with headings.
 * @param {string} text @returns {Note[]}
 */
function notes(text) {
  /** @type {Note[]} */
  const out = [];
  /** @type {string[]} */
  const path = [];
  /** The entry with a heading of its own that the lines below belong to. @type {Note | null} */
  let open = null;
  const add = (/** @type {Omit<Note, 'id' | 'aliases'>} */ n) => { const x = { ...n, id: out.length, aliases: parts(n.name) }; out.push(x); return x; };
  for (const line of String(text || '').split(/\r?\n/)) {
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      const depth = String(h[1]).length, title = String(h[2]).replace(/[*_]/g, '').trim();
      path.length = Math.min(path.length, depth - 1); path[depth - 1] = title;
      const where = path.filter(Boolean).slice(0, -1).join(' › ');
      open = depth >= 3 ? add({ kind: path[1] || '', name: title, text: line, path: where, weight: pathWeight(where.toLowerCase()) }) : null;
      continue;
    }
    if (!line.trim()) { if (open) open.text += '\n'; continue; }
    if (open) { open.text += `\n${line}`; continue; }
    const f = line.match(FIELD), e = line.match(ENTRY), last = out[out.length - 1], where = path.filter(Boolean).join(' › ');
    if (f) add({ kind: 'decision', name: String(f[1]), text: line, path: '', weight: fieldWeight(String(f[1])) });
    else if (e) add({ kind: String(e[1]), name: String(e[2]), text: line, path: '', weight: LIST_WEIGHT[String(e[1])] ?? 1 });
    else if (last && last.path === where && !/^\s*(?:[-*+>|]|\d+[.)])/.test(line) && (!where || /^\s/.test(line))) last.text += `\n${line}`;   // the rest of an entry with several lines
    else add({ kind: path[1] || '', name: nameOf(line), text: line, path: where, weight: where ? pathWeight(where.toLowerCase()) : 1 });
  }
  const list = out.filter(n => n.text.trim());
  // a part that several names share ("Port …", a family name) points at none of them
  /** @type {Map<string, number>} */
  const seen = new Map();
  for (const n of list) for (const x of new Set(n.aliases)) seen.set(x, (seen.get(x) || 0) + 1);
  return list.map((n, id) => ({ ...n, id, aliases: n.aliases.filter(x => seen.get(x) === 1) }));
}

/** @param {string} t @returns {string[]} */
const words = t => String(t || '').toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || [];

/** Which notes a text names. @param {Note[]} list @param {string} text @returns {Map<number, number>} note id → how often */
function named(list, text) {
  const terms = list.filter(n => n.name.length > 2 && n.kind !== 'decision').flatMap(n => [n.name, ...n.aliases].map(t => /** @type {[string, string]} */ ([t, String(n.id)])));
  return new Map([...scan(automaton(terms), text)].map(([id, h]) => [Number(id), h.count]));
}

/**
 * The notes in the order they matter for a task. @param {Note[]} list
 * @param {{ focus?: string, must?: string[], recent?: number, kinds?: string[], heart?: string[] }} o focus: what the prompt is about; must: names the AI asked for; recent: so many of the last notes always count; kinds: lists or decisions the task is about; heart: sections that count as the heart of the story for this task (a writer needs voice and craft)
 */
function ranked(list, { focus = '', must = [], recent = 0, kinds = [], heart = [] }) {
  const asked = new Set(must.map(m => m.toLowerCase().trim()));
  const direct = named(list, focus);
  const linked = named(list, list.filter(n => direct.has(n.id)).map(n => n.text).join('\n'));
  // the rest by the words they share with the task; a word that stands in many notes says little
  /** @type {Map<string, number>} */
  const spread = new Map();
  const bags = list.map(n => new Set(words(n.text)));
  for (const b of bags) for (const w of b) spread.set(w, (spread.get(w) || 0) + 1);
  const about = new Set(words(focus));
  const score = bags.map(b => { let s = 0; for (const w of b) if (about.has(w)) s += Math.log(1 + list.length / (spread.get(w) || 1)); return s / Math.sqrt(b.size + 5); });
  const tier = (/** @type {Note} */ n) => (asked.has(n.name.toLowerCase()) || n.id >= list.length - recent ? 0 : direct.has(n.id) ? 1 : n.weight === 3 || heart.includes(n.kind) ? 2 : linked.has(n.id) || kinds.includes(n.kind) || kinds.includes(n.name) ? 3 : n.weight === 2 ? 4 : n.weight === 1 ? 5 : 6);
  return list.map(n => ({ n, tier: tier(n) })).sort((a, b) => a.tier - b.tier || (direct.get(b.n.id) || 0) - (direct.get(a.n.id) || 0) || (score[b.n.id] || 0) - (score[a.n.id] || 0) || a.n.id - b.n.id);
}

/** Shortened at the end of a sentence or of a part. @param {string} text @param {number} max */
function brief(text, max) {
  if (text.length <= max) return text;
  const t = text.slice(0, Math.max(0, max - 2)), i = Math.max(t.lastIndexOf('. ') + 1, t.lastIndexOf('; '), t.lastIndexOf('\n'));
  return `${(i > max * 0.4 ? t.slice(0, i) : t).trimEnd()} …`;
}

const LEFT = 'NOT SHOWN HERE, for lack of space. These also exist in the story and are canon. Use the right name, do not contradict them, and do not invent another one for the same thing:';
/** The names of notes, by kind. @param {Note[]} left @param {number} max characters */
function index(left, max) {
  /** @type {Map<string, string[]>} */
  const by = new Map();
  for (const n of left) if (n.name) by.set(n.kind || 'other', [...(by.get(n.kind || 'other') || []), n.name]);
  if (!by.size || max < LEFT.length + 40) return '';
  const lines = [...by].map(([kind, all]) => ({ kind, all, need: kind.length + 3 + all.reduce((n, x) => n + x.length + 2, 0) })).sort((a, b) => a.need - b.need);
  let room = max - LEFT.length;
  /** @type {Map<string, string>} */
  const out = new Map();
  for (const [i, { kind, all }] of lines.entries()) {   // short lists first: what they don't need goes to the long ones
    const share = Math.floor(room / (lines.length - i));
    let line = `${kind}: `;
    for (const [k, x] of all.entries()) { if (line.length + x.length + (k < all.length - 1 ? 16 : 2) > share) { line += `and ${all.length - k} more`; break; } line += `${x}${k < all.length - 1 ? ', ' : ''}`; }
    out.set(kind, line); room -= line.length + 1;
  }
  return [LEFT, ...[...by.keys()].map(k => out.get(k))].join('\n');
}

/** The part of the whole story that matters at one point of it: how it begins, what happens around there, and how it ends. @param {string} text @param {number} max @param {number} [at] 0 (start) to 1 (end) */
function excerpt(text, max, at) {
  const t = String(text || '').trim();
  if (t.length <= max) return t;
  if (max < 200) return '';
  const all = t.split(/(?<=[.!?…]["'’”)]?)\s+/);
  const take = new Set();
  let used = 0;
  const add = (/** @type {number} */ i, /** @type {number} */ limit) => { if (i < 0 || i >= all.length || take.has(i)) return true; const n = String(all[i]).length + 5; if (used + n > limit) return false; take.add(i); used += n; return true; };
  for (let i = 0; i < all.length && add(i, max * 0.25); i++);
  for (let i = all.length - 1; i >= 0 && add(i, max * 0.5); i--);
  const mid = Math.round((at ?? 0.5) * (all.length - 1));
  for (let d = 0; d < all.length; d++) if (!add(mid + d, max) || !add(mid - d, max)) break;
  if (!take.size) return brief(t, max);
  let last = -1;
  return [...take].sort((a, b) => a - b).map(i => { const gap = i > last + 1 ? '(…) ' : ''; last = i; return gap + all[i]; }).join(' ');
}

/**
 * A text fitted into `room` characters by meaning. Everything when it fits; else the notes that matter, in their old order, and the names of the others.
 * @param {string} text @param {{ room: number, focus?: string, must?: string[], recent?: number, kinds?: string[], heart?: string[], names?: boolean }} o names: false leaves out the list of the others
 * @returns {{ text: string, left: Note[], short: Note[] }} left: notes that are not there, short: notes that were shortened
 */
function fit(text, { room, focus = '', must = [], recent = 0, kinds = [], heart: also = [], names = true }) {
  const whole = String(text || '').replace(/\r\n/g, '\n').trim();
  if (whole.length <= room) return { text: whole, left: [], short: [] };
  if (room < 200) return { text: '', left: notes(whole), short: [] };
  const list = notes(whole), rows = ranked(list, { focus, must, recent, kinds, heart: also });
  const listRoom = names ? Math.min(Math.floor(room * 0.25), LEFT.length + list.reduce((n, x) => n + x.name.length + 2, 200)) : 0;
  const total = room - listRoom;
  /** @type {Map<number, string>} */
  const take = new Map();
  let used = 0;
  // a third of the room (half with voice and craft) is kept for the rules and core facts, every one of them in short before any at length
  const hearts = rows.filter(x => x.tier === 2), part = also.length ? 0.5 : 0.35, heart = Math.max(110, Math.floor(total * part / Math.max(1, hearts.length)));
  const kept = Math.min(total * part, hearts.reduce((n, x) => n + Math.min(heart, x.n.text.length) + 1, 0));
  for (const { n, tier } of rows) {
    const whole = n.text.trim(), head = n.path ? n.path.length + 4 : 0, free = total - used - head - 1 - (tier < 2 ? kept : 0);
    // one long note must not push out all others
    const cap = Math.min(free, tier === 0 ? Math.max(600, total * 0.3) : tier === 1 ? Math.max(500, total * 0.1) : tier === 2 ? heart : 450);
    if (cap < Math.min(60, whole.length)) continue;
    const t = brief(whole, cap);
    take.set(n.id, t); used += t.length + 1 + head;
  }
  // what is left of the room goes to the shortened notes, the ones that matter most first
  for (const { n } of rows) {
    const now = take.get(n.id), whole = n.text.trim();
    if (now === undefined || now.length >= whole.length || total - used < 40) continue;
    const t = brief(whole, now.length + total - used);
    if (t.length > now.length) { used += t.length - now.length; take.set(n.id, t); }
  }
  let at = '';
  const body = list.filter(n => take.has(n.id)).map(n => { const h = n.path && n.path !== at ? `[${n.path}]\n` : ''; at = n.path; return h + take.get(n.id); }).join('\n');
  const left = list.filter(n => !take.has(n.id)), short = list.filter(n => take.has(n.id) && String(take.get(n.id)).length < n.text.trim().length);
  return { text: [body, names ? index(left, Math.max(0, room - body.length - 2)) : ''].filter(Boolean).join('\n\n'), left, short };
}

/** Everything written down about what a text names: the whole notes, as many as fit. @param {string} text @param {string} focus @param {number} room */
function about(text, focus, room) {
  const list = notes(text), hits = named(list, focus);
  let used = 0;
  return list.filter(n => hits.has(n.id)).sort((a, b) => (hits.get(b.id) || 0) - (hits.get(a.id) || 0)).map(n => brief(n.text.trim(), Math.max(400, room * 0.3)))
    .filter(t => { if (used + t.length + 1 > room) return false; used += t.length + 1; return true; }).join('\n');
}

/** The lines of the plan that the Story Bible does not already say, so nothing is sent twice. @param {string} plan @param {string} bible */
function without(plan, bible) {
  const flat = (/** @type {string} */ t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ');
  const known = flat(bible);
  if (!known.trim()) return plan;
  return String(plan || '').split('\n').filter(l => { const v = l.replace(FIELD, '').replace(ENTRY, ''); return !v.trim() || !v.split(/;\s|(?<=[.!?])\s/).map(x => flat(x.replace(/^\s*\w+=/, '')).trim()).filter(Boolean).every(x => known.includes(x)); }).join('\n');
}

const SCHEMA = { type: 'object', properties: { lookup: { type: 'array', items: { type: 'string' }, maxItems: 12 } }, required: ['lookup'] };
const SYSTEM = 'You prepare the work of a novelist\'s assistant. The story\'s notes are too many to read at once. You see the task and the names of the notes that were not given yet, or only in part. Choose the ones needed to do this task without contradicting the story: people, places, groups, rules and open threads that will appear or should appear. Return JSON {"lookup": [names, exactly as listed, at most 12]}; an empty list if none is needed.';
/**
 * The AI asks for the notes it needs by name. Failing is no problem: the prompt then keeps what was chosen without it.
 * @param {(o: any) => Promise<any>} ask @param {Note[]} left @param {string} task @param {{ purpose: string, signal?: AbortSignal }} o @returns {Promise<string[]>}
 */
async function lookUp(ask, left, task, { purpose, signal }) {
  const open = left.filter(n => n.name && n.weight > 0);
  if (!open.length) return [];
  try {
    const list = open.map(n => `- ${n.name} (${n.kind || n.path}): ${n.text.replace(/\s+/g, ' ').replace(/^.*?[:—]\s*/, '').slice(0, 70)}`);
    let size = 0;
    const shown = list.filter(l => (size += l.length + 1) < 14000);
    const r = await ask({ purpose, signal, system: SYSTEM, schema: SCHEMA, maxTokens: 400, think: false, prompt: `THE TASK:\n${brief(task, 9000)}\n\nNOTES YOU CAN LOOK UP:\n${shown.join('\n')}` });
    const known = new Map(open.map(n => [n.name.toLowerCase(), n.name]));
    return [...new Set((Array.isArray(r?.lookup) ? r.lookup : []).map((/** @type {any} */ x) => known.get(String(x).replace(/\s*\(.*$/, '').trim().toLowerCase())).filter(Boolean))].slice(0, 12);
  } catch (e) {
    if (/** @type {any} */ (e)?.cancelled || signal?.aborted) throw e;
    return [];
  }
}

module.exports = { notes, fit, about, without, lookUp, index, excerpt };
