// Only what the author accepted goes into the plan (ADR 128). The planning AI answers with values for the plan. What it wrote is compared, sentence by sentence,
// with what the author said or picked in this step: their own words are saved at once, everything else waits for a yes. Nothing is asked of a model here: a model that
// invents a fact also claims that the author said it.
//
// Waiting and rejected proposals are kept in `.margin/inkwright/plan-proposals.json`, never in setup.json: whatever stands there is canon for every prompt.
const crypto = require('crypto');
const catalog = require('./catalog.cjs');

const STORE = 'inkwright/plan-proposals.json';
const KEEP_REJECTED = 60;

/** @typedef {{ id: string, kind: 'field' | 'entry', key?: string, value?: string, extra?: string, list?: string, name?: string, rename?: string, fields?: Record<string, string>, was: any, question: string, resolves?: string[], at: string }} Waiting */

// Words that carry no fact of their own, so an answer may be put into a sentence with them.
const PLAIN = new Set(`the a an and or but nor so if then than when whenever while where who whom whose which what that this these those there here it its he him his she her hers they them their theirs we our you your one ones
is are was were be been being am do does did done has have had having will would can could shall should may might must get gets got become becomes became make makes made go goes give gives given take takes
in on at to of for from by with into onto upon over under up down out off about after before during between through across against within as also too only just even still yet again both all any each every some many much more most other another such same own very
time times first at always story novel book series reader readers main character characters protagonist hero heroine antagonist villain role alive someone something anyone anything everyone everything thing things way well now
der die das den dem des ein eine einen einem einer und oder aber wenn als dass ist sind war waren sein seine ihr ihre hat haben wird werden mit von zu im in am an auf für aus bei nach vor über unter durch auch nur noch sich er sie es wir man jede jeder jedes`.split(/\s+/));

// "kept" is "keep": without these a plain retelling of the answer would look like something new
const PAST = new Map(`kept keep,went go,gone go,came come,took take,taken take,gave give,given give,knew know,known know,saw see,seen see,lost lose,found find,left leave,held hold,told tell,thought think,brought bring,bought buy,sold sell,paid pay,fell fall,fallen fall,grew grow,grown grow,wrote write,written write,spoke speak,spoken speak,broke break,broken break,chose choose,chosen choose,stole steal,stolen steal,won win,fought fight,ran run,led lead,met meet,built build,sent send,spent spend,stood stand,began begin,begun begin,drank drink,ate eat,eaten eat,hid hide,hidden hide,rose rise,risen rise,swore swear,sworn swear,wore wear,drew draw,drove drive,froze freeze,frozen freeze,flew fly,sang sing,sank sink,slept sleep,struck strike,taught teach,threw throw,thrown throw,woke wake,felt feel,heard hear,meant mean,bled bleed,fed feed,said say,lit light,burnt burn,died die,dies die,lies lie,lied lie,men man,women woman,children child,wives wife,lives life,thieves thief,wolves wolf`.split(',').map(x => /** @type {[string, string]} */ (x.split(' '))));

/** A word without its ending, so "lighting" and "lights" are the same. @param {string} w */
function stem(w) {
  const s = w.replace(/['’]s?$/u, '');
  if (PAST.has(s)) return stem(String(PAST.get(s)));
  if (/^\d/.test(s) || s.length < 4) return s;
  const t = s.replace(/(?:ies|ied)$/u, 'y').replace(/(?:ing|ed|es|er|ly|s|e|y)$/u, '');
  return (t.length >= 3 ? t : s).slice(0, 7);
}
/** @param {unknown} text @returns {string[]} the words that carry a fact */
const factWords = text => (String(text ?? '').toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’]*/gu) || []).filter(w => !PLAIN.has(w)).map(stem).filter(w => w.length > 1 || /\d/.test(w));
/** Sentences, and the items of a list. @param {unknown} text */
const units = text => String(text ?? '').split(/(?<=[.!?…]["'’”)]?)\s+|(?<=;)\s+|\n+/u).map(x => x.trim()).filter(Boolean);
/** @param {string[]} us */
const joined = us => us.join(' ').replace(/;$/, '').trim();
const plain = (/** @type {unknown} */ t) => String(t ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * The part of an action that comes from the author: what they wrote, or a card or option they picked. The AI's own question is not (it may name things nobody
 * decided), and "you decide", "fill" and the reviews hold nothing the author said.
 * @param {string} action
 */
function sourceOf(action) {
  if (!/^\[(ANSWER|ADOPT)\]|THE AUTHOR'S IDEA/.test(action)) return '';
  return action.replace(/^\[\w+\]\s*(?:to “[\s\S]*?”:)?/, '').replace(/\nContradictions the author keeps for now[\s\S]*$/, '');
}

/** The names the plan already has: an answer may be written down with them. @param {any} s */
function names(s) {
  const lists = Object.values(s.lists || {}).flat().map((/** @type {any} */ e) => e?.name || '');
  return new Set(factWords([s.title, ...lists].join(' ')).concat(capitalised([s.spark, ...Object.values(s.values || {})].join('. '))));
}
/** The plain words of a question (the answer may be written down with them), never its names: the AI wrote it. @param {unknown} q */
const wordsOf = q => { const no = new Set(capitalised(`x ${q || ''}`)); return new Set(factWords(q).filter(w => !no.has(w))); };
/** Names inside running text: capitalised, and not only because a sentence starts there. @param {string} text */
const capitalised = text => [...text.matchAll(/(?<![.!?…:;"“\n]\s*|^)\p{Lu}[\p{L}\p{M}'’-]+/gu)].flatMap(m => factWords(m[0]));

/**
 * Splits a text into what the author said and what the AI added.
 * @param {string} text @param {Set<string>} said words of the answer @param {Set<string>} known names in the plan @param {string} was the value the plan has now @param {Set<string>} asked words of the question
 */
function sort(text, said, known, was, asked) {
  const old = new Set(units(was).map(plain));
  /** @type {string[]} */
  const mine = [];
  /** @type {string[]} */
  const added = [];
  for (const u of units(text)) {
    const ws = factWords(u), named = new Set(capitalised(`x ${u}`));
    const ok = old.has(plain(u)) || (ws.some(w => said.has(w)) && ws.every(w => said.has(w) || asked.has(w) || (known.has(w) && named.has(w))));
    (ok ? mine : added).push(u);
  }
  const now = new Set(units(text).map(plain));
  return { mine: joined(mine), added: joined(added), loses: [...old].some(u => !now.has(u) && !plain(text).includes(u)) };
}

/**
 * What of the AI's answer may be saved now (`r`) and what waits for the author.
 * @param {any} s setup.json @param {any} r the AI's answer @param {string} action what the author did @param {{ skip?: string[] }} [o] fields the caller saves itself
 * @returns {{ r: any, waiting: Waiting[] }}
 */
function split(s, r, action, { skip = [] } = {}) {
  const said = new Set(factWords(sourceOf(action))), known = names(s), asked = wordsOf(s.card?.question);
  const meta = () => ({ id: crypto.randomUUID().slice(0, 8), question: String(s.card?.question || ''), at: new Date().toISOString() });
  /** @type {Waiting[]} */
  const waiting = [];
  const set = [];
  for (const kv of Array.isArray(r.set) ? r.set : []) {
    const value = String(kv?.value ?? '').trim(), was = String(s.values?.[kv?.key] || '').trim();
    if (!catalog.field(kv?.key) || !value || skip.includes(kv.key) || plain(value) === plain(was)) continue;
    const x = sort(value, said, known, was, asked);
    if (was && x.loses) { waiting.push({ ...meta(), kind: 'field', key: kv.key, value, extra: value, was }); continue; }
    if (x.mine && plain(x.mine) !== plain(was)) set.push({ key: kv.key, value: x.mine });
    if (x.added) waiting.push({ ...meta(), kind: 'field', key: kv.key, value, extra: x.added, was: x.mine || was });
  }
  const add = [];
  for (const a of Array.isArray(r.add) ? r.add : []) {
    const l = catalog.list(a?.list), name = String(a?.name || '').trim(), rename = String(a?.rename || '').trim();
    if (!l || !name) continue;
    const e = (s.lists?.[l.id] || []).find((/** @type {any} */ x) => x.name.toLowerCase() === name.toLowerCase());
    const given = (/** @type {string} */ n) => { const ws = factWords(n); return ws.length > 0 && ws.every(w => said.has(w)); };
    /** @type {{ key: string, value: string }[]} */
    const now = [];
    const later = /** @type {Record<string, string>} */ ({}), was = /** @type {Record<string, string>} */ ({});
    for (const f of Array.isArray(a.fields) ? a.fields : []) {
      const value = String(f?.value ?? '').trim(), old = String(e?.fields?.[f?.key] || '').trim();
      if (!l.fields.some(k => k.key === f?.key) || !value || plain(value) === plain(old)) continue;
      const x = sort(value, said, known, old, asked);
      if ((!e && !given(name)) || (old && x.loses) || x.added) { later[f.key] = value; if (old) was[f.key] = old; }
      if ((e || given(name)) && x.mine && !(old && x.loses) && plain(x.mine) !== plain(old)) { now.push({ key: f.key, value: x.mine }); if (later[f.key]) was[f.key] = x.mine; }
    }
    const fresh = !e && !given(name), renamed = rename && rename !== name && !given(rename);
    if (!fresh && (now.length || !e || (rename && !renamed))) add.push({ list: l.id, name, ...(rename && !renamed ? { rename } : {}), fields: now });
    if (fresh || renamed || Object.keys(later).length) waiting.push({ ...meta(), kind: 'entry', list: l.id, name, ...(renamed ? { rename } : {}), fields: later, was });
  }
  return { r: { ...r, set, add }, waiting };
}

// ---------- the store ----------
/** @param {any} novel @returns {{ version: 1, waiting: Waiting[], rejected: string[] }} */
function load(novel) {
  const f = novel.load(STORE, null);
  return { version: 1, waiting: Array.isArray(f?.waiting) ? f.waiting : [], rejected: Array.isArray(f?.rejected) ? f.rejected : [] };
}
/** @param {any} novel */
const list = novel => load(novel).waiting;
const same = (/** @type {Waiting} */ a, /** @type {Waiting} */ b) => a.kind === b.kind && (a.kind === 'field' ? a.key === b.key : a.list === b.list && String(a.name).toLowerCase() === String(b.name).toLowerCase());

/** One proposal in a line, for the prompt. @param {Waiting} w */
const line = w => (w.kind === 'field' ? `${w.key}: ${w.extra || w.value}` : `${w.list} “${w.name}”${w.rename ? ` renamed “${w.rename}”` : ''}${Object.keys(w.fields || {}).length ? `: ${Object.entries(w.fields || {}).map(([k, v]) => `${k}=${v}`).join('; ')}` : ''}`);

/** Adds proposals; a newer one for the same field or entry takes the older one's place, a rejected one stays out. @param {any} novel @param {Waiting[]} items @param {string[]} [resolves] problems these fixes settle once accepted */
function add(novel, items, resolves = []) {
  if (!items.length) return;
  const f = load(novel), no = new Set(f.rejected.map(plain));
  for (const w of items) {
    if (no.has(plain(line(w)))) continue;
    f.waiting = f.waiting.filter(x => !same(x, w));
    f.waiting.push({ ...w, ...(resolves.length ? { resolves } : {}) });
  }
  novel.store(STORE, f);
}

/**
 * The author says yes: the proposals go into the plan and its documents. `edits` holds texts the author changed first (a field by its id, an entry's fields as an object).
 * @param {any} novel @param {string[]} ids @param {any} planner @param {Record<string, any>} [edits]
 */
function accept(novel, ids, planner, edits = {}) {
  const f = load(novel), s = novel.load('setup.json');
  const yes = f.waiting.filter(w => ids.includes(w.id));
  if (!yes.length) return;
  s.changed = [];
  for (const w of yes) {
    const e = edits[w.id];
    if (w.kind === 'field') {
      const now = String(s.values?.[w.key || ''] || '').trim();
      // the field was changed since: the addition goes behind it, the author's text stays
      const value = typeof e === 'string' ? e : now && plain(now) !== plain(w.was) ? `${now} ${w.extra}` : w.value;
      planner.set(s, w.key, value);
      s.edited = [...new Set([...(s.edited || []), w.key])];
    } else {
      planner.upsert(s, w.list, w.name, w.rename, { ...w.fields, ...(e && typeof e === 'object' ? e : {}) });
      s.edited = [...new Set([...(s.edited || []), `${w.list}:${w.rename || w.name}`])];
    }
  }
  const done = new Set(yes.flatMap(w => w.resolves || []));
  s.flags = (s.flags || []).filter((/** @type {any} */ x) => !done.has(x.id));
  s.reviewed = false;
  novel.store('setup.json', s);
  novel.store(STORE, { ...f, waiting: f.waiting.filter(w => !ids.includes(w.id)) });
  planner.writeDocs(novel, s, { summary: 'You accepted a proposal of the planning session' });
  planner.syncRoadmap(novel, s);
}

/** The author says no: the AI is told, and the same proposal does not come back. @param {any} novel @param {string[]} ids */
function reject(novel, ids) {
  const f = load(novel);
  const no = f.waiting.filter(w => ids.includes(w.id)).map(line);
  novel.store(STORE, { ...f, waiting: f.waiting.filter(w => !ids.includes(w.id)), rejected: [...new Set([...f.rejected, ...no])].slice(-KEEP_REJECTED) });
}

/** What the planning AI must know about proposals, for its next message. @param {any} novel */
function forPrompt(novel) {
  const f = load(novel);
  return (f.waiting.length ? `\n[WAITING] Your proposals the author has not said yes to yet. They are NOT decided: don't build on them, don't send them again, don't ask about them:\n${f.waiting.map(w => `- ${line(w)}`).join('\n')}` : '')
    + (f.rejected.length ? `\n[REJECTED] The author said no to these. They are false in this story; never bring them back in any form:\n${f.rejected.slice(-20).map(x => `- ${x.slice(0, 300)}`).join('\n')}` : '');
}

/** Whether an open item of the plan ("core.ending", "characters: 1/2") has a proposal waiting. @param {Waiting[]} waiting @param {string} open */
const covers = (waiting, open) => waiting.some(w => (w.kind === 'field' ? open === w.key : open.startsWith(`${w.list} “${w.rename || w.name}”`)));

/** The sentences of a merged brainstorm entry that none of the picked cards (or the comment) says. @param {string} value @param {string} source @param {string} [names] text whose names may be used @param {string} [question] */
function notFrom(value, source, names = '', question = '') {
  const said = new Set([...factWords(source), ...wordsOf(question)]), known = new Set(capitalised(names));
  return units(value).filter(u => { const named = new Set(capitalised(`x ${u}`)); return factWords(u).some(w => !said.has(w) && !(known.has(w) && named.has(w))); });
}

module.exports = { split, sourceOf, list, add, accept, reject, forPrompt, covers, notFrom, STORE };
