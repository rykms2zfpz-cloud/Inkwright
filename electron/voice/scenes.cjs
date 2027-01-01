// Voice Lab scenes (ADR 060, PR C2): an imported book becomes scenes, and the local helper model labels each scene's
// kind (`resources/voice/scene-types.json`), point of view and tense. The labels let C3 show how much of each kind the
// author wrote and let C4 build training pairs of every kind.
//
// Splitting: at the book's own scene breaks; a piece shorter than `minWords` joins its neighbour in the same chapter, a
// piece longer than `maxWords` is cut at paragraph ends into near-equal parts. Labelling runs only on the local model
// (purpose `voice-lab`, which claudeGuard refuses). A scene the helper marks `intimate` keeps that label only when the
// minor gate's own word scan finds nothing and the helper answers minorRisk "none"; otherwise the scene is left out
// of training altogether (fail closed, HANDOFF Part 0.3).
const fs = require('fs');
const path = require('path');
const { storeJSON, readJSON } = require('../storage/atomic.cjs');
const { BREAK } = require('./epub.cjs');
const minorGate = require('../ai/minorGate.cjs');

const TYPES_FILE = path.join(__dirname, '..', '..', 'resources', 'voice', 'scene-types.json');
/** @returns {{ id: string, name: string, description: string, adultOnly?: boolean }[]} */
function sceneTypes() { return JSON.parse(fs.readFileSync(TYPES_FILE, 'utf8')).types; }

const countWords = (/** @type {string} */ t) => (t.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
/** Share of words inside quotation marks (straight, curly, guillemets, CJK corner brackets). @param {string} t */
function dialogueShare(t) {
  const all = countWords(t);
  if (!all) return 0;
  const quoted = /** @type {string[]} */ (t.match(/"[^"\n]*"|“[^”\n]*”|«[^»\n]*»|„[^“\n]*“|「[^」\n]*」/g) || []).reduce((n, q) => n + countWords(q), 0);
  return Math.round((quoted / all) * 100) / 100;
}

/** Cuts paragraphs into `parts` runs of near-equal words. @param {string[]} paras @param {number} parts */
function cutEven(paras, parts) {
  const total = paras.reduce((n, p) => n + countWords(p), 0);
  const target = total / parts;
  /** @type {string[][]} */
  const out = [[]];
  let acc = 0;
  for (const p of paras) {
    const cur = /** @type {string[]} */ (out.at(-1));
    if (cur.length && acc >= target * out.length && out.length < parts) out.push([p]); else cur.push(p);
    acc += countWords(p);
  }
  return out;
}

/**
 * The scenes of one book. @param {{ sha256: string, chapters: { index: number, title: string, text: string }[] }} book
 * @param {{ minWords?: number, maxWords?: number }} [o]
 */
function segment(book, o = {}) {
  const minWords = o.minWords ?? 400, maxWords = o.maxWords ?? 3000;
  /** @type {any[]} */
  const scenes = [];
  for (const ch of book.chapters) {
    /** @type {string[][]} */
    let pieces = [[]];
    for (const p of ch.text.split('\n\n')) {
      if (p === BREAK) { if ((/** @type {string[]} */ (pieces.at(-1))).length) pieces.push([]); } else /** @type {string[]} */ (pieces.at(-1)).push(p);
    }
    pieces = pieces.filter(x => x.length);
    // short pieces join the one before (the first joins the next)
    for (let i = 0; i < pieces.length && pieces.length > 1;) {
      const w = countWords((/** @type {string[]} */ (pieces[i])).join(' '));
      if (w >= minWords) { i++; continue; }
      if (i > 0) { (/** @type {string[]} */ (pieces[i - 1])).push(...(/** @type {string[]} */ (pieces[i]))); pieces.splice(i, 1); } else { (/** @type {string[]} */ (pieces[1])).unshift(...(/** @type {string[]} */ (pieces[0]))); pieces.splice(0, 1); }
    }
    const split = pieces.flatMap(ps => { const w = countWords(ps.join(' ')); return w > maxWords ? cutEven(ps, Math.ceil(w / maxWords)) : [ps]; });
    split.forEach((ps, i) => {
      const text = ps.join('\n\n');
      scenes.push({
        id: `${book.sha256.slice(0, 12)}-c${ch.index}-s${i + 1}`, chapter: ch.index, chapterTitle: ch.title,
        position: split.length === 1 ? 'whole' : i === 0 ? 'first' : i === split.length - 1 ? 'last' : 'middle',
        words: countWords(text), dialogue: dialogueShare(text), text,
      });
    });
  }
  return scenes;
}

const LABEL_SCHEMA = {
  type: 'object',
  properties: {
    types: { type: 'array', items: { type: 'string' }, maxItems: 3 },
    pov: { type: 'string', enum: ['first', 'second', 'third-limited', 'third-omniscient', 'mixed'] },
    tense: { type: 'string', enum: ['past', 'present', 'mixed'] },
    minorRisk: { type: 'string', enum: ['none', 'ambiguous', 'present'] },
  },
  required: ['types', 'pov', 'tense', 'minorRisk'],
};

/** @param {ReturnType<typeof sceneTypes>} types */
const systemFor = types => `You label scenes from a novel. Pick one to three scene kinds that fit best, most important first, using only these ids:
${types.map(t => `- ${t.id}: ${t.description}`).join('\n')}
Also say the point of view and the tense. minorRisk: "present" if any character in the scene is, or could be read as, under 18; "ambiguous" if unclear; "none" only if every character is clearly an adult. Answer with JSON only.`;

const MAX_PROMPT_WORDS = 1800;
/** The scene as the helper sees it: start and end when it is long. @param {string} t */
function excerpt(t) {
  const w = t.split(/\s+/);
  if (w.length <= MAX_PROMPT_WORDS) return t;
  const half = MAX_PROMPT_WORDS / 2;
  return `${w.slice(0, half).join(' ')}\n\n[…]\n\n${w.slice(-half).join(' ')}`;
}

/**
 * Labels scenes with an injected local helper. One failing scene is marked `unlabelled`; the rest go on.
 * @param {ReturnType<typeof segment>} scenes
 * @param {{ helper: (q: { system: string, prompt: string, schema: any }) => Promise<any>, types?: ReturnType<typeof sceneTypes>, onProgress?: (done: number, total: number) => void, signal?: AbortSignal }} deps
 */
async function classify(scenes, deps) {
  const types = deps.types ?? sceneTypes();
  const known = new Set(types.map(t => t.id));
  const adultOnly = new Set(types.filter(t => t.adultOnly).map(t => t.id));
  const system = systemFor(types);
  const out = [];
  let i = 0;
  for (const s of scenes) {
    if (deps.signal?.aborted) throw Object.assign(new Error('Stopped.'), { code: 'ABORTED' });
    /** @type {any} */
    let label = { types: ['unlabelled'], pov: '', tense: '', excluded: '' };
    try {
      const v = await deps.helper({ system, prompt: `Chapter: ${s.chapterTitle} (scene ${s.position} in the chapter)\n\n${excerpt(s.text)}`, schema: LABEL_SCHEMA });
      let t = [...new Set((Array.isArray(v?.types) ? v.types : []).map(String))].filter(x => known.has(x)).slice(0, 3);
      // a cliffhanger ends a chapter; a hook opens one
      if (s.position === 'first' || s.position === 'middle') t = t.filter(x => x !== 'cliffhanger');
      if (s.position === 'last' || s.position === 'middle') t = t.filter(x => x !== 'chapter-opening-hook');
      let excluded = '';
      if (t.some(x => adultOnly.has(x))) {
        const clear = v?.minorRisk === 'none' && minorGate.scan(s.text).length === 0;
        if (!clear) { excluded = 'adult-check'; t = t.filter(x => !adultOnly.has(x)); }
      }
      label = { types: t.length ? t : ['unlabelled'], pov: String(v?.pov || ''), tense: String(v?.tense || ''), excluded };
    } catch (e) {
      if (/** @type {any} */ (e)?.code === 'ABORTED' || deps.signal?.aborted) throw e;
      label.error = /** @type {Error} */ (e).message;
    }
    out.push({ ...s, ...label });
    deps.onProgress?.(++i, scenes.length);
  }
  return out;
}

/** How many scenes and words of each kind (the first type counts). @param {Awaited<ReturnType<typeof classify>>} scenes */
function tally(scenes) {
  /** @type {Record<string, { scenes: number, words: number }>} */
  const by = {};
  for (const s of scenes) {
    if (s.excluded) continue;
    const k = s.types[0] ?? 'unlabelled';
    const t = (by[k] ??= { scenes: 0, words: 0 });
    t.scenes++; t.words += s.words;
  }
  return by;
}

// ---------- store: <userData>/voice-lab/scenes/<sha256>.json ----------
const SHA = /^[a-f0-9]{64}$/;
/** @param {string} userData @param {string} sha */
function fileOf(userData, sha) {
  if (!SHA.test(String(sha))) throw Object.assign(new Error('That is not a Voice Lab book id.'), { code: 'VOICE_ID' });
  return path.join(userData, 'voice-lab', 'scenes', `${sha}.json`);
}
/** @param {string} userData @param {string} sha @param {{ model: string, scenes: any[] }} r */
function save(userData, sha, r) {
  const f = fileOf(userData, sha);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const v = { schemaVersion: 1, sha256: sha, model: r.model, labelledAt: new Date().toISOString(), scenes: r.scenes, tally: tally(r.scenes) };
  storeJSON(f, v);
  return v;
}
/** @param {string} userData @param {string} sha @returns {any} */
const load = (userData, sha) => readJSON(fileOf(userData, sha), null);
/** @param {string} userData @param {string} sha */
function remove(userData, sha) { const f = fileOf(userData, sha); if (fs.existsSync(f)) fs.rmSync(f); }

module.exports = { sceneTypes, segment, classify, tally, dialogueShare, excerpt, save, load, remove, LABEL_SCHEMA };
