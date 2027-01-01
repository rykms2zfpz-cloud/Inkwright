// Level 4 of the story outline (ADR 121): the scenes of a planned chapter, proposed by the AI or written by the author, kept inside the chapter's entry in the outline.
// They are shown next to the editor, and every writer has to follow them. Each scene has what a scene card needs, plus its steps, so the local writer's director only works them out further.
// The AI call comes in as `ask(o)` → parsed JSON, so everything here runs offline in tests.
const ol = require('./outline.cjs');

const MOST = 8;
const TEXTS = Object.freeze({ title: 120, summary: 2000, pov: 120, place: 200, goal: 500, conflict: 500, turn: 500, end: 500 });
const SCHEMA = { type: 'object', properties: { scenes: { type: 'array', minItems: 1, maxItems: MOST, items: { type: 'object', properties: {
  title: { type: 'string' }, summary: { type: 'string' }, pov: { type: 'string' }, place: { type: 'string' }, cast: { type: 'array', items: { type: 'string' } },
  goal: { type: 'string' }, conflict: { type: 'string' }, turn: { type: 'string' }, end: { type: 'string' }, steps: { type: 'array', items: { type: 'string' } },
}, required: ['title', 'summary', 'place', 'cast', 'goal', 'conflict', 'turn', 'steps'] } } }, required: ['scenes'] };
const SYSTEM = `You work out the scenes of a planned chapter of a web novel for its author, before it is written. The author may write the chapter from them by hand, so every scene is concrete: who, where, what they want, what is in the way, what turns, how it ends. Never write prose or finished dialogue.
Keep the plan exactly (it is canon): names, ages, relationships, powers and their rules, places, what is already written. Everything the chapter's outline says must happen, happens in one of the scenes; nothing from a later chapter happens early. Where the plan leaves room, invent boldly: prefer the surprising choice that still follows from the characters over the obvious one. Every scene changes something and leads into the next.`;

const err = (/** @type {string} */ m, code = 'OUTLINE') => Object.assign(new Error(m), { code });
const list = (/** @type {any} */ x, most = 12, long = 300) => (Array.isArray(x) ? x : []).map(v => String(v ?? '').trim().slice(0, long)).filter(Boolean).slice(0, most);

/** A scene as it is kept. @param {any} s */
function clean(s) {
  /** @type {any} */
  const out = {};
  for (const [k, n] of Object.entries(TEXTS)) { const v = String(s?.[k] ?? '').trim().slice(0, n); if (v) out[k] = v; }
  const cast = list(s?.cast, 20, 120), steps = list(s?.steps, 10, 600);
  return { ...out, ...(cast.length ? { cast } : {}), ...(steps.length ? { steps } : {}), ...(s?.done ? { done: true } : {}) };
}
/** Anything written in it, also without a title. @param {any} s */
const filled = s => Object.keys(s).some(k => k !== 'done');

/** What the scenes of a chapter were made from: when this changes, they may be out of date. @param {any} c */
const from = c => require('crypto').createHash('sha256').update(JSON.stringify([c.title, c.summary, c.happens])).digest('hex').slice(0, 12);
/** Chapters whose outline changed after their scenes were made. @param {any} o @returns {number[]} */
const stale = o => (o?.chapters || []).filter((/** @type {any} */ c) => c.scenes?.length && c.scenesFrom && c.scenesFrom !== from(c)).map((/** @type {any} */ c) => c.number);

/** The scenes without their ticks and their order. @param {any[]} l */
const words = l => (l || []).map(({ done: _d, ...s }) => JSON.stringify(clean(s))).sort().join('\n');

/** Saves a chapter's scenes: the author's edit, or the AI's. An empty list takes them away. A tick or another order changes neither who made them nor the warning that they may be out of date. @param {any} novel @param {number} number @param {any[]} scenes @param {string} [by] */
function set(novel, number, scenes, by = 'you') {
  const o = ol.load(novel);
  const c = o?.chapters.find((/** @type {any} */ x) => x.number === number);
  if (!o || !c) throw err(`Chapter ${number} is not in the story outline yet.`, 'OUTLINE_NONE');
  const all = (Array.isArray(scenes) ? scenes : []).map(clean).filter(filled), next = all.slice(0, MOST);
  if (by === 'you' && all.length > MOST) throw err(`A chapter has at most ${MOST} scenes. Move or remove one first.`, 'OUTLINE_FULL');
  const { scenes: _s, scenesFrom: _f, scenesBy: _b, ...rest } = c, same = by === 'you' && c.scenesFrom && words(c.scenes) === words(next);
  Object.assign(o, { chapters: o.chapters.map((/** @type {any} */ x) => (x !== c ? x : next.length ? { ...rest, scenes: next, scenesFrom: same ? c.scenesFrom : from(rest), scenesBy: same ? c.scenesBy : by } : rest)) });
  return ol.save(novel, o);
}

/**
 * A scene goes to another planned chapter, as its last one. `scene`: its text when the author changed it at the same time.
 * What each chapter's scenes were made from stays as it was, so a warning that they are out of date stays too.
 * @param {any} novel @param {{ from: number, index: number, to: number, scene?: any }} o
 */
function move(novel, { from: at, index, to, scene }) {
  const o = ol.load(novel), find = (/** @type {number} */ n) => o?.chapters.find((/** @type {any} */ x) => x.number === n), a = find(at), b = find(to), s = a?.scenes?.[index];
  if (!o || !s) throw err('That scene is not in the outline any more.', 'OUTLINE_NONE');
  if (a === b) throw err('The scene is already in that chapter.');
  if (!b || b.written || to <= novel.chapters().length) throw err('Pick a chapter of the outline that is still to be written.', 'OUTLINE_NONE');
  if ((b.scenes || []).length >= MOST) throw err(`Chapter ${to} already has ${MOST} scenes. Move or remove one first.`, 'OUTLINE_FULL');
  const { done: _d, ...moved } = clean(scene || s);   // written there does not mean written here
  if (!filled(moved)) throw err('Give the scene a title, or say what happens in it.');
  const { scenes: _s, scenesFrom: _f, scenesBy: _b, ...bare } = a, left = a.scenes.filter((/** @type {any} */ _x, /** @type {number} */ i) => i !== index);
  o.chapters = o.chapters.map((/** @type {any} */ x) => (x === a ? (left.length ? { ...a, scenes: left } : bare) : x === b ? { ...b, scenes: [...(b.scenes || []), moved], ...(b.scenes?.length ? {} : { scenesFrom: from(b), scenesBy: 'you' }) } : x));
  return ol.save(novel, o);
}

/** One scene in words, for a prompt. @param {any} s @param {number} i */
const text = (s, i) => [`Scene ${i + 1}: ${[s.title, s.summary].filter(Boolean).join('. ')}`, s.pov && `POV: ${s.pov}`, s.place && `Place: ${s.place}`, s.cast && `Who: ${s.cast.join(', ')}`,
  s.goal && `Goal: ${s.goal}`, s.conflict && `In the way: ${s.conflict}`, s.turn && `Turn: ${s.turn}`, s.end && `Ends: ${s.end}`, s.steps && `Step by step: ${s.steps.join(' → ')}`].filter(Boolean).join('\n');
/** The scenes of a chapter for a writer. @param {any} c */
const forWriter = c => (c?.scenes?.length ? c.scenes.map(text).join('\n\n') : '');

/** Which chapters to work out. `numbers`, or every unwritten one without scenes from `from` on, at most `most`. @param {any} o @param {{ numbers?: number[] | undefined, from: number, most?: number | undefined }} w */
function pick(o, { numbers, from: first, most = 1 }) {
  const open = (o?.chapters || []).filter((/** @type {any} */ c) => !c.written && c.number >= first && (c.summary || c.happens?.length));
  return (numbers ? open.filter((/** @type {any} */ c) => numbers.includes(c.number)) : open.filter((/** @type {any} */ c) => !c.scenes?.length).slice(0, most)).map((/** @type {any} */ c) => c.number);
}

/**
 * Works out the scenes, one chapter after the other; each is saved at once, so stopping keeps what is done.
 * @param {any} novel @param {{ plan: string, bible?: string | undefined, budget?: number | undefined, written?: any[], earlier?: string | undefined, note?: string | undefined, words: number, numbers: number[], count?: number | undefined }} input
 * @param {{ ask: (o: any) => Promise<any>, by: string, signal?: AbortSignal, onStage?: (m: string) => void, onProgress?: (x: number) => void }} deps
 */
async function make(novel, input, deps) {
  if (!input.numbers.length) throw err('There is no chapter to work out. Outline the chapters first.', 'OUTLINE_ORDER');
  let done = 0;
  for (const n of input.numbers) {
    if (deps.signal?.aborted) throw Object.assign(new Error('Cancelled'), { cancelled: true });
    const o = ol.load(novel);
    const c = o?.chapters.find((/** @type {any} */ x) => x.number === n);
    if (!o || !c) continue;
    deps.onStage?.(`Working out the scenes of chapter ${n} (${done + 1} of ${input.numbers.length})`);
    const g = ol.around(o, n);
    const many = Math.max(1, Math.min(MOST, Math.round(Number(input.count) || 0)));
    const count = input.count ? `exactly ${many}` : `${Math.max(1, Math.round(input.words / 1800))}–${Math.max(2, Math.min(6, Math.ceil(input.words / 1000)))}`;
    const guide = ol.guideText(g, { storyChars: 6000, scenes: 'prev' });
    const { prompt } = await ol.lookedUp(q => ol.fitPrompt([
      ...ol.canonParts(input),
      ...ol.writtenParts(input, 'ALREADY WRITTEN (canon; the story goes on from here):', 2),
      { text: guide, keep: 6, cut: 'end', floor: 0.3 },
      { text: input.note ? `THE AUTHOR'S WISHES: ${input.note}` : '' },
      { text: `Work out the scenes of chapter ${n}: "${c.title}". The chapter has about ${input.words.toLocaleString('en')} words, so ${count} scenes, in the order they are told. For each scene: "title" (a few words), "summary" (what happens, 3–6 sentences), "pov", "place" (where, when, one telling detail), "cast" (names as in the Story Bible), "goal" (what the point-of-view character wants here), "conflict" (who or what is in the way), "turn" (what is different at the end), "end" (the last image or line of thought, and how it pulls into the next scene), and "steps": 3–7 steps that tell the scene beat by beat, each one sentence. Return JSON: { "scenes": [...] }.` },
    ], (input.budget || 400000) - SYSTEM.length, q), { focus: `${input.note || ''}\n${guide}`, task: `Work out the scenes of chapter ${n}: "${c.title}".` }, deps);
    const ask = async (/** @type {string} */ extra) => {
      const r = await deps.ask({ purpose: 'outline', system: SYSTEM, prompt: extra ? `${prompt}\n\n${extra}` : prompt, schema: SCHEMA, signal: deps.signal });
      return (Array.isArray(r?.scenes) ? r.scenes : []).map(clean).filter((/** @type {any} */ s) => s.summary);
    };
    let scenes = await ask('');
    if (input.count && scenes.length !== many) scenes = await ask(`Your last answer had ${scenes.length} scenes. Give exactly ${many}.`);
    if (!scenes.length) throw err(`The AI returned no scenes for chapter ${n}. Try again, or write them yourself.`);
    set(novel, n, scenes, deps.by);
    deps.onProgress?.(++done / input.numbers.length);
  }
  return { chapters: done };
}

module.exports = { MOST, SCHEMA, clean, set, move, stale, forWriter, pick, make };
