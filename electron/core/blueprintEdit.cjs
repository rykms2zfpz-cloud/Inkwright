// "Edit blueprint" (ADR 070): the Story Setup again after planning has started, or for a novel without one. The author
// works on a draft of its own (.margin/inkwright/blueprint-draft.json), so the planner's prompts and the Story Bible stay
// as they are until they approve the changes one by one. What a Blueprint gives the Story Bible is `blueprint.seeds`; the
// changes are the difference between the seeds of the old and the new one, held against what the plan says today.
const blueprint = require('./blueprint.cjs');
const catalog = require('./catalog.cjs');

const DRAFT = 'inkwright/blueprint-draft.json';
const same = (/** @type {any} */ a, /** @type {any} */ b) => String(a ?? '').trim() === String(b ?? '').trim();
const key = (/** @type {string} */ name) => name.trim().toLowerCase();

/** The Blueprint the planner uses, or null. @param {any} novel */
const inUse = novel => { const b = blueprint.load(novel).blueprint; return b?.status === 'applied' ? b : null; };

/** The draft being edited (else the Blueprint in use, else a new one), and the one in use. @param {any} novel @param {any} lib */
function open(novel, lib) {
  const cur = blueprint.load(novel);
  const draft = blueprint.load(novel, DRAFT);
  return { blueprint: draft.blueprint || (cur.blueprint && { ...cur.blueprint, status: 'draft', step: 'step.review' }), base: inUse(novel), problem: draft.problem || cur.problem, fresh: blueprint.fresh(lib) };
}

/** @param {any} novel @param {any} bp @param {any} lib */
const save = (novel, bp, lib) => blueprint.save(novel, { ...bp, status: 'draft' }, lib, DRAFT);
/** Forgets the draft (the storage layer keeps its backups). @param {any} novel */
const discard = novel => novel.store(DRAFT, null);

/**
 * What approving would change in the plan. `ticked` is the suggestion: yes where the plan is empty or still says what the
 * old Blueprint filled in, no where the author or the planner has worked on it since.
 * @typedef {{ id: string, title: string, now: string, next: string, ticked: boolean, value?: string, list?: string, name?: string, fields?: Record<string, string> }} Change
 * @param {any} s setup.json @param {any} base the Blueprint in use, or null @param {any} bp @param {any} lib @returns {Change[]}
 */
function changes(s, base, bp, lib) {
  const before = base ? blueprint.seeds(base, lib) : { values: {}, lists: {} };
  const after = blueprint.seeds(bp, lib);
  /** @type {Change[]} */
  const out = [];
  for (const k of new Set([...Object.keys(after.values), ...Object.keys(before.values)])) {
    const now = s.values?.[k] || '', old = before.values[k] || '', next = after.values[k] || '';
    if (same(old, next) || same(now, next)) continue;
    if (!next && !same(now, old)) continue;          // no longer in the setup, but the plan says something of its own: keep it
    out.push({ id: `value:${k}`, value: k, title: catalog.field(k)?.title || k, now, next, ticked: !now || same(now, old) });
  }
  for (const list of new Set([...Object.keys(after.lists), ...Object.keys(before.lists)])) {
    const l = catalog.list(list);
    if (!l) continue;
    const now = s.lists?.[list] || [], old = before.lists[list] || [], next = after.lists[list] || [];
    const find = (/** @type {any[]} */ es, /** @type {string} */ name) => es.find(e => key(e.name) === key(name));
    const text = (/** @type {any} */ e) => (e ? l.fields.filter(f => e.fields?.[f.key]).map(f => `${f.label}: ${e.fields[f.key]}`).join('; ') || e.name : '');
    const untouched = now.every((/** @type {any} */ e) => find(old, e.name));   // nobody added or renamed an entry
    for (const e of next) {
      const o = find(old, e.name), n = find(now, e.name);
      const keys = Object.keys(e.fields).filter(k => String(e.fields[k] || '').trim());
      if (o && keys.every(k => same(o.fields[k], e.fields[k]))) continue;       // the setup did not change it
      if (n && keys.every(k => same(n.fields?.[k], e.fields[k]))) continue;     // the plan already says it
      out.push({ id: `${list}:${key(e.name)}`, list, name: e.name, fields: e.fields, title: `${l.title}: ${e.name}`, now: text(n), next: text(e),
        ticked: n ? !!o && keys.every(k => !n.fields?.[k] || same(n.fields[k], o.fields[k])) : untouched && !o });
    }
    for (const o of old) {
      const n = find(now, o.name);
      if (!n || find(next, o.name)) continue;
      out.push({ id: `${list}:${key(o.name)}`, list, name: o.name, title: `${l.title}: ${o.name}`, now: text(n), next: '', ticked: Object.keys(n.fields || {}).every(k => same(n.fields[k], o.fields[k])) });
    }
  }
  return out;
}

/**
 * The approved changes go into the plan, and the draft becomes the Blueprint in use. The planner hears of them with its
 * next message, like any edit by the author. Returns the new setup.json state.
 * @param {any} novel @param {any} bp @param {string[]} approved ids from `changes` @param {any} lib
 * @param {{ set: any, upsert: any, writeDocs: any, syncRoadmap: any }} planner
 */
function apply(novel, bp, approved, lib, planner) {
  const s = novel.load('setup.json', null);
  if (!s) throw new Error('No planning session in this novel.');
  const base = inUse(novel);
  const take = changes(s, base, bp, lib).filter(c => approved.includes(c.id));
  const edited = new Set(s.edited || []);
  const filled = new Set(base?.filled || []);
  for (const c of take) {
    if (c.value) { if (c.next) planner.set(s, c.value, c.next); else delete s.values[c.value]; edited.add(c.value); }
    else if (c.list && c.name) {
      if (c.next) planner.upsert(s, c.list, c.name, undefined, c.fields);
      else s.lists[c.list] = s.lists[c.list].filter((/** @type {any} */ e) => key(e.name) !== key(String(c.name)));
      edited.add(`${c.list}:${c.name}`);
    }
    if (c.next) filled.add(c.value ? c.title : catalog.list(String(c.list))?.title || String(c.list));
  }
  // arcs and tiers have an order: the setup's, as long as every entry comes from it
  const seeded = blueprint.seeds(bp, lib), after = seeded.lists;
  Object.assign(s, seeded.price || (s.powerCost || s.hardWins ? { powerCost: '', hardWins: false } : {}));
  for (const list of new Set(take.map(c => c.list).filter(Boolean))) {
    const order = (after[String(list)] || []).map(e => key(e.name)), es = s.lists[String(list)] || [];
    if (es.every((/** @type {any} */ e) => order.includes(key(e.name)))) es.sort((/** @type {any} */ a, /** @type {any} */ b) => order.indexOf(key(a.name)) - order.indexOf(key(b.name)));
  }
  if (!s.card?.first) s.edited = [...edited];   // before the first answer the [START] message carries the Blueprint itself
  if (take.length) s.reviewed = false;
  novel.store('setup.json', s);
  const saved = blueprint.save(novel, { ...bp, status: 'applied', filled: [...filled] }, lib);
  discard(novel);
  if (take.length) { planner.writeDocs(novel, s); planner.syncRoadmap(novel, s); }
  return { setup: s, blueprint: saved, applied: take.length };
}

module.exports = { DRAFT, inUse, open, save, discard, changes, apply };
