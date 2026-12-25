// A revised chapter waits for the author (ADR 168; AGENTS.md rule 1): the AI's text is kept next to the chapter until every
// change in it was taken or left out. One revision per chapter, in .margin/inkwright/chapter-revisions.json.
const { sha, appError } = require('../storage/atomic.cjs');

const STORE = 'inkwright/chapter-revisions.json';

/** @typedef {{ id: string, date: string, by: string, model: string, before: string, after: string }} Revision `before`: the chapter the AI read */

/** @param {any} novel @returns {Record<string, Revision>} */
function all(novel) {
  const chapters = novel.load(STORE, null)?.chapters || {};
  return Object.fromEntries(Object.entries(chapters).filter(([, r]) => r && typeof r.id === 'string' && typeof r.before === 'string' && typeof r.after === 'string'));
}
/** @param {any} novel @param {Record<string, Revision>} chapters */
const save = (novel, chapters) => novel.store(STORE, { version: 1, chapters });
/** @param {any} novel @param {string} rel */
const drop = (novel, rel) => { const c = all(novel); delete c[rel]; save(novel, c); };

/** Keeps a revision until the author decides. @param {any} novel @param {string} rel @param {{ before: string, after: string, by: string, model: string }} r */
function hold(novel, rel, r) {
  save(novel, { ...all(novel), [rel]: { id: require('crypto').randomUUID(), date: new Date().toISOString(), ...r } });
}

/**
 * The revision of a chapter against the chapter as it is now, or null. What the author wrote since the AI read it stays:
 * where both changed the same paragraph, only the author's words are left (`yours` counts those places).
 * @param {any} novel @param {string} rel
 */
function state(novel, rel) {
  const r = all(novel)[rel];
  if (!r || !novel.exists(rel)) return null;
  const now = novel.read(rel);
  let after = r.after, yours = 0;
  if (now !== r.before) {
    const { merge3, resolve } = require('./merge3.cjs'), m = merge3(r.before, now, r.after);
    after = resolve(m.chunks, []);   // no choice: the author's
    yours = m.conflicts;
  }
  return { id: r.id, path: rel, date: r.date, by: r.by, now, base: sha(now), after, yours };
}

/** The chapters of the book with a revision that waits, in the order of the book. @param {any} novel @returns {string[]} */
function waiting(novel) { const c = all(novel); return Object.keys(c).length ? novel.chapterPaths().filter((/** @type {string} */ p) => c[p]) : []; }

/**
 * Takes `text` (the chapter with the changes the author took) or throws the revision away. The chapter must still be the one
 * the author looked at (`base`), and the text passes the age check first, like the agent's (ADR 005).
 * @param {any} novel @param {string} rel @param {{ id: string, take: boolean, base?: string, text?: string }} d
 * @param {{ helper?: (text: string) => Promise<{ minorRisk?: unknown }>, stays?: boolean }} [o] `stays`: “Only point out” is on (ADR 163)
 */
async function decide(novel, rel, d, o = {}) {
  /** The revision, if it and the chapter are still what the author saw. */
  const seen = () => {
    const r = all(novel)[rel];
    if (!r || r.id !== d.id) throw appError('REVISION_GONE', 'This revision is no longer waiting.');
    if (d.take && (!novel.exists(rel) || sha(novel.read(rel)) !== d.base)) throw appError('REVISION_STALE', 'The chapter was changed while you looked at the revision. Here are the changes against the chapter as it is now.');
    return r;
  };
  const r = seen(), text = d.text;
  if (!d.take) { drop(novel, rel); return false; }
  if (typeof text !== 'string') throw new Error('Internal error: a revision was accepted without its text.');
  if (o.stays) throw appError('POINT_OUT', '“Only point out, never rewrite” is on (Settings › Editor), so no AI changes your text. The revision keeps waiting.');
  await require('../ai/minorGate.cjs').textCheck(novel, rel, text, o);
  seen();   // the check can take seconds
  novel.write(rel, text, 'claude', r.by, { provenance: { model: r.model } });
  drop(novel, rel);
  return true;
}

module.exports = { STORE, hold, state, waiting, decide };
