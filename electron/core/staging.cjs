// Staging and review of AI drafts (HANDOFF Part 0.4 rule 1, Part 2.1 step 7; ADR 007).
//
// A director draft is kept in `.margin/inkwright/staging/<id>.json` (Inkwright-only data, so a crash never loses
// it and Claude's file tools can't read it: claudeGuard denies `.margin/inkwright/**`). The author accepts or
// rejects every beat; only then does `land` write a new chapter from the accepted beats, with a History step tagged
// `ai:local:<model>` and a chapter-log entry. Discarded and landed drafts stay on disk, closed.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { appError } = require('../storage/atomic.cjs');
const guard = require('../ai/guard.cjs');

const DIR = 'inkwright/staging';
const DECISIONS = ['pending', 'accepted', 'rejected'];
const MAX_VERSIONS = 12;   // of one part

/** @param {string} id */
function file(id) {
  if (!/^[a-z0-9-]{6,64}$/.test(String(id || ''))) throw appError('BAD_DRAFT', 'That draft could not be found (bad draft id).');
  return `${DIR}/${id}.json`;
}

/** Stages a draft from director.draftChapter. Returns its id. @param {any} novel @param {any} draft */
function stage(novel, draft) {
  const id = `${new Date().toISOString().slice(0, 10)}-${crypto.randomUUID().slice(0, 8)}`;
  novel.store(file(id), {
    version: 1, id, status: 'open', created: new Date().toISOString(), title: String(draft.title || 'Untitled'), model: String(draft.model || ''),
    swaps: draft.swaps || [], ...(draft.voice ? { voice: String(draft.voice) } : {}), ...(draft.night ? { night: String(draft.night) } : {}), ...(draft.cardId ? { cardId: String(draft.cardId) } : {}),
    ...(draft.plan ? { plan: draft.plan, note: String(draft.note || '') } : {}),   // to write one part again (ADR 132)
    canonRisks: (draft.canonRisks || []).map(String).slice(0, 20), canonFixed: (draft.canonFixed || []).map(String).slice(0, 8),
    scenes: (draft.scenes || []).map((/** @type {any} */ s, i) => ({
      summary: String(s.summary || ''), mature: s.mature, ...(s.fade ? { fade: true } : {}), cast: s.cast || [],
      // which reference passages the writer saw (ADR 063): where they stand in the library, never their text
      ...(s.references?.length ? { references: s.references.map((/** @type {any} */ r) => ({ id: Number(r.id), title: String(r.title || ''), author: String(r.author || ''), tokens: Number(r.tokens) || 0,
        why: String(r.why || ''), at: Number(r.at), length: Number(r.length), mark: String(r.mark || '') })) } : {}),
      beats: (s.beats || []).map((/** @type {any} */ b, j) => ({ id: `s${i + 1}b${j + 1}`, goal: String(b.goal || ''), text: String(b.text || ''), words: b.words || 0,
        model: String(b.model || draft.model || ''), provenance: b.provenance || 'ai-generated', decision: 'pending' })),
    })),
  });
  return id;
}

/** @param {any} novel @param {string} id */
function get(novel, id) {
  const d = novel.load(file(id), null);
  if (!d || d.version !== 1 || !Array.isArray(d.scenes)) throw appError('BAD_DRAFT', 'That draft could not be found. It may have been removed outside Inkwright.');
  return d;
}

/** Open drafts in the order they were written, because each goes on from the ones before it, with how many parts still need a decision. @param {any} novel */
function list(novel) {
  /** @type {string[]} */
  let names = [];
  try { names = fs.readdirSync(path.join(novel.dir, DIR)); } catch { /* no drafts yet */ }
  return names.filter(n => /^[a-z0-9-]+\.json$/.test(n)).map(n => {
    try { return get(novel, n.slice(0, -5)); } catch { return null; }   // a damaged draft is moved aside by readJSON; skip it
  }).filter(d => d && d.status === 'open')
    .map(d => ({ id: d.id, title: d.title, created: d.created, model: d.model, night: d.night || '',
      words: d.scenes.reduce((/** @type {number} */ a, /** @type {any} */ s) => a + s.beats.reduce((/** @type {number} */ x, /** @type {any} */ b) => x + (b.words || 0), 0), 0),
      pending: d.scenes.reduce((/** @type {number} */ a, /** @type {any} */ s) => a + s.beats.filter((/** @type {any} */ b) => b.decision === 'pending').length, 0) }))
    .sort((a, b) => String(a.created).localeCompare(String(b.created)) || (Number(a.night.split('#')[1]) || 0) - (Number(b.night.split('#')[1]) || 0));
}

/** @param {any} d */
function open(d) { if (d.status !== 'open') throw appError('BAD_DRAFT', `This draft was already ${d.status === 'landed' ? 'put into a chapter' : 'discarded'}.`); }

/** @param {any} novel @param {string} id @param {string} beatId @param {string} decision */
function decide(novel, id, beatId, decision) {
  if (!DECISIONS.includes(decision)) throw new Error(`Unknown decision: ${decision}`);
  const d = get(novel, id);
  const b = d.scenes.flatMap((/** @type {any} */ s) => s.beats).find((/** @type {any} */ x) => x.id === beatId);
  if (!b) throw appError('BAD_DRAFT', 'That part of the draft could not be found.');
  b.decision = decision;
  novel.store(file(id), d);
  return d;
}

/** An open draft and one of its parts. @param {any} novel @param {string} id @param {string} beatId */
function part(novel, id, beatId) {
  const d = get(novel, id);
  open(d);
  const b = d.scenes.flatMap((/** @type {any} */ s) => s.beats).find((/** @type {any} */ x) => x.id === beatId);
  if (!b) throw appError('BAD_DRAFT', 'That part of the draft could not be found.');
  return { d, b };
}

/** The part, if it can take one more version. @param {any} novel @param {string} id @param {string} beatId */
function room(novel, id, beatId) {
  const r = part(novel, id, beatId);
  if ((r.b.versions?.length || 1) >= MAX_VERSIONS) throw appError('DRAFT_FULL', `This part already has ${MAX_VERSIONS} versions. Pick one of them.`);
  return r;
}

/**
 * Adds a version of a part and shows it (ADR 132). The part's own fields always hold the picked version, so whoever
 * reads a draft needs to know nothing about versions. The author decides again: a decision is about a text.
 * @param {any} novel @param {string} id @param {string} beatId @param {{ text: string, words?: number, model?: string }} v
 */
function addVersion(novel, id, beatId, v) {
  const { d, b } = room(novel, id, beatId);
  if (!String(v.text || '').trim()) throw appError('DRAFT_EMPTY', 'The writer returned an empty text. The version you had is still there.');
  b.versions = [...(b.versions || [{ text: b.text, words: b.words, model: b.model }]), { text: String(v.text), words: v.words || 0, model: String(v.model || '') }];
  return show(novel, d, b, b.versions.length - 1);
}

/** @param {any} novel @param {string} id @param {string} beatId @param {number} i */
function pick(novel, id, beatId, i) {
  const { d, b } = part(novel, id, beatId);
  if (!Number.isInteger(i) || !b.versions?.[i]) throw appError('BAD_DRAFT', 'That version of the part could not be found.');
  return i === b.pick ? d : show(novel, d, b, i);
}

/** @param {any} novel @param {any} d @param {any} b @param {number} i */
function show(novel, d, b, i) {
  const { text, words, model } = b.versions[i];
  Object.assign(b, { text, words, model, pick: i, decision: 'pending' });
  novel.store(file(d.id), d);
  return d;
}

/** @param {any} novel @param {string} id @param {string} decision */
function decideAll(novel, id, decision) {
  if (!DECISIONS.includes(decision)) throw new Error(`Unknown decision: ${decision}`);
  const d = get(novel, id);
  for (const s of d.scenes) for (const b of s.beats) b.decision = decision;
  novel.store(file(id), d);
  return d;
}

/** @param {any} novel @param {string} id */
function discard(novel, id) {
  const d = get(novel, id);
  open(d);
  d.status = 'discarded'; d.closed = new Date().toISOString();
  novel.store(file(id), d);
  return d;
}

/**
 * Writes a new chapter from the accepted beats. Every beat must have a decision first.
 * @param {any} novel @param {string} id
 */
function land(novel, id) {
  const d = get(novel, id);
  open(d);
  const beats = d.scenes.flatMap((/** @type {any} */ s) => s.beats);
  if (beats.some((/** @type {any} */ b) => b.decision === 'pending')) throw appError('DRAFT_UNDECIDED', 'Accept or reject every part of the draft first.');
  const scenes = d.scenes.map((/** @type {any} */ s) => ({ ...s, kept: s.beats.filter((/** @type {any} */ b) => b.decision === 'accepted') })).filter((/** @type {any} */ s) => s.kept.length);
  if (!scenes.length) throw appError('DRAFT_EMPTY', 'Nothing was accepted, so there is nothing to put into a chapter. Discard the draft instead.');

  const body = scenes.map((/** @type {any} */ s) => s.kept.map((/** @type {any} */ b) => b.text).join('').trim()).join('\n\n* * *\n\n');
  const number = novel.chapters().length + 1;
  const rel = novel.nextChapterPath(d.title);
  // Explicit first: the chapter is fenced off from Claude before its text exists (claudeGuard, ADR 004).
  if (scenes.some((/** @type {any} */ s) => s.mature === 'sexual')) guard.setLevel(novel, rel, 'sexual');
  novel.write(rel, `# ${d.title}\n\n${body}\n`, 'claude', `Drafted by the local writer (ai:local:${d.model}), accepted in review`, { provenance: { model: d.model, kind: 'ai-generated' } });

  const words = (body.match(/[\p{L}\p{N}’']+/gu) || []).length;
  const log = novel.load('chapter-log.json', []) || [];
  log.push({ number, path: rel, title: d.title, words, pov: 'main', ending: '', summary: scenes.map((/** @type {any} */ s) => s.summary).join(' '),
    newNames: [], plantsPayoffs: [], openThreads: '', canonAdditions: [], interludeNext: false, date: new Date().toISOString(), source: 'director', summarySource: 'card' });
  novel.store('chapter-log.json', log);

  // the deterministic continuity checks (ADR 013); the director's scene cards carry no ledger changes
  const cont = require('./continuity.cjs').afterChapter(novel, { number, text: body });
  // the plan card this draft was written for is used up, as when Claude writes a chapter (pipeline.save)
  if (d.cardId) { const map = novel.load('roadmap.json', null); if (map?.cards?.some((/** @type {any} */ c) => c.id === d.cardId)) novel.store('roadmap.json', { ...map, cards: map.cards.filter((/** @type {any} */ c) => c.id !== d.cardId) }); }
  d.status = 'landed'; d.closed = new Date().toISOString(); d.file = rel;
  novel.store(file(id), d);
  return { file: rel, words, issues: cont.issues, accepted: beats.filter((/** @type {any} */ b) => b.decision === 'accepted').length, rejected: beats.filter((/** @type {any} */ b) => b.decision === 'rejected').length };
}

module.exports = { stage, get, list, decide, decideAll, room, addVersion, pick, discard, land, DIR, MAX_VERSIONS };
