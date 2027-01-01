// Rehearse a scene (ADR 161): two to four characters in one place, played in turn by a model on this PC, while the author
// steers. Each of them gets only their own background as of a chapter (characterTalk.cjs) and what has been said and done
// aloud here, so nobody knows another's secrets; the author can whisper to one of them (ADR 169). What comes out is a list of beats for the outline, never text for the book.
const { appError } = require('../storage/atomic.cjs');
const { EXPLICIT } = require('../ai/explicitWords.cjs');
const { background } = require('./characterTalk.cjs');
const scenes = require('./outlineScenes.cjs');
const outline = require('./outline.cjs');

const FILE = 'inkwright/rehearsal.json';
const KEEP = 120, SEEN = 24, BEATS = 10, LONG = 240, COPIED = 7;
const clean = (/** @type {any} */ s, n = 2000) => String(s ?? '').trim().slice(0, n);
const explicit = (/** @type {string} */ who) => appError('TALK_EXPLICIT', `${who} has explicit words in it, and a rehearsal doesn't do that. Nothing was kept. Write such a moment as a scene marked explicit instead.`);
const lineOf = (/** @type {string} */ who, /** @type {string} */ text, more = {}) => ({ id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, who, text, ...more });

/** @typedef {{ cast: { id: string, name: string }[], chapter: number, place: string, about: string, lines: { id: string, who: string, text: string, by?: string, to?: string }[], beats: string[] }} Rehearsal `who`: a sheet's id, or 'author'; `to`: the only one who hears it */

/** The rehearsal of this novel, or null. There is one at a time. @param {any} novel @returns {Rehearsal | null} */
function get(novel) {
  const r = novel.load(FILE, null);
  return r && Array.isArray(r.cast) && Array.isArray(r.lines) ? { place: '', about: '', beats: [], ...r, chapter: Math.min(Number(r.chapter) || 0, novel.chapters().length) } : null;
}
/** @param {any} novel @param {Rehearsal | null} r */
function keep(novel, r) { novel.store(FILE, r ? { version: 1, ...r, lines: r.lines.slice(-KEEP) } : null); return get(novel); }
const need = (/** @type {any} */ novel) => { const r = get(novel); if (!r) throw appError('REHEARSAL_NONE', 'Pick who is in the scene first.'); return r; };

/** @param {any} novel @param {{ cast: string[], chapter: number, place?: string, about?: string }} o */
function start(novel, o) {
  const all = require('../builders/sheets.cjs').list(novel), cast = [...new Set((o.cast || []).map(String))].map(id => all.find((/** @type {any} */ s) => s.id === id)).filter(Boolean);
  if (cast.length < 2 || cast.length > 4) throw appError('REHEARSAL_CAST', 'Pick two to four characters who have a sheet in the Cast.');
  const about = clean(o.about), place = clean(o.place, 200);
  if (EXPLICIT.test(`${about} ${place}`)) throw explicit('What you wrote');
  return keep(novel, { cast: cast.map((/** @type {any} */ s) => ({ id: s.id, name: s.name })), chapter: Math.max(0, Math.min(novel.chapters().length, Math.round(Number(o.chapter) || 0))), place, about, lines: [], beats: [] });
}

/** Whose turn it is: the one after whoever spoke last. @param {Rehearsal} r */
function turn(r) {
  const last = r.lines.findLast(l => l.who !== 'author'), i = last ? r.cast.findIndex(c => c.id === last.who) : -1;
  return /** @type {{ id: string, name: string }} */ (r.cast[(i + 1) % r.cast.length]);
}

/** What was whispered to someone else is not theirs to know. */
const hears = (/** @type {{ to?: string }} */ l, /** @type {{ id: string }} */ me) => !l.to || l.to === me.id;
/** What one of them sees: their own turns as theirs, everything else as told to them. @param {Rehearsal} r @param {{ id: string, name: string }} me */
function seen(r, me) {
  /** @type {{ role: string, content: string }[]} */
  const out = [];
  const put = (/** @type {string} */ role, /** @type {string} */ content) => { const was = out.at(-1); if (was?.role === role) was.content += `\n\n${content}`; else out.push({ role, content }); };
  put('user', 'The scene begins.');
  for (const l of r.lines.filter(x => hears(x, me)).slice(-SEEN)) put(l.who === me.id ? 'assistant' : 'user', l.who === me.id ? l.text : l.who === 'author' ? (l.to ? `[The author tells only you: ${l.text}]` : `[The author directs: ${l.text}]`) : `${r.cast.find(c => c.id === l.who)?.name || 'Someone'}: ${l.text}`);
  put('user', `It is your turn, ${me.name}.`);
  return out;
}

/** What was whispered to someone so long ago that they no longer see the line: a secret is not forgotten. @param {Rehearsal} r @param {{ id: string, name: string }} me */
function secrets(r, me) {
  const old = r.lines.filter(x => hears(x, me)).slice(0, -SEEN).filter(l => l.to);
  return old.length ? `\nONLY YOU KNOW:\n${old.map(l => `- ${l.text}`).join('\n')}` : '';
}

const rules = (/** @type {Rehearsal} */ r, /** @type {string} */ name) => `You are ${name}, a character in a novel, ${r.chapter ? `at the end of chapter ${r.chapter}` : 'before its first chapter'}. The author rehearses a scene with you and others to find out what would happen in it.
Play only ${name}: what you say aloud and what you visibly do, in one to four sentences, in the first person, in your own voice. Want something, and act on it. Never speak or decide for anyone else. Follow the author's directions in square brackets. What the author tells only you, nobody else there knows: act on it, and say it aloud only if you would. Don't begin with your name.
You don't know that you are in a book, nor what happens later, nor what others think or hide. What is written below is true. Never invent past events, names or places. Nothing sexual: if the scene goes there, turn it elsewhere.
WHERE: ${r.place || 'not said'}
WITH YOU: ${r.cast.filter(c => c.name !== name).map(c => c.name).join(', ')}${r.about ? `\nTHE SCENE: ${r.about}` : ''}`;

/**
 * One character takes a turn. @param {any} novel @param {{ who?: string | undefined }} o who: a sheet's id; without it, whoever is next
 * @param {{ chat: (messages: { role: string, content: string }[]) => Promise<string>, by: string, lib: any }} deps
 */
async function play(novel, { who }, { chat, by, lib }) {
  const r = need(novel), me = r.cast.find(c => c.id === who) || turn(r), b = background(novel, me.id, r.chapter, lib);
  const raw = clean(await chat([{ role: 'system', content: `${rules(r, me.name)}${secrets(r, me)}\n\n${b.text}` }, ...seen(r, me)]), 1500), text = raw.startsWith(`${me.name}:`) ? raw.slice(me.name.length + 1).trim() : raw;
  if (!text) throw appError('TALK_EMPTY', `${me.name} did nothing. Try again, or direct them.`);
  if (EXPLICIT.test(text)) throw explicit(`What ${me.name} said`);
  const now = need(novel);   // the author may have directed meanwhile
  return keep(novel, { ...now, lines: [...now.lines, lineOf(me.id, text, { by })] });
}

/** The author steers. @param {any} novel @param {string} text @param {string} [to] a sheet's id: only this one hears it */
function direct(novel, text, to) {
  const said = clean(text, 600), r = need(novel);
  if (!said) throw appError('TALK_EMPTY', 'Write something first.');
  if (EXPLICIT.test(said)) throw explicit('Your direction');
  if (to && !r.cast.some(c => c.id === to)) throw appError('REHEARSAL_CAST', 'This character is not in the scene.');
  return keep(novel, { ...r, lines: [...r.lines, lineOf('author', said, to ? { to } : {})] });
}
/** Back to before a line, to try it another way. @param {any} novel @param {string} id */
function back(novel, id) {
  const r = need(novel), i = r.lines.findIndex(l => l.id === id);
  return i < 0 ? r : keep(novel, { ...r, lines: r.lines.slice(0, i) });
}

const words = (/** @type {string} */ s) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
/** The lines of an answer that are beats: short, no speech, not copied from what was played. @param {string} answer @param {string[]} played */
function beatsOf(answer, played) {
  const said = ` ${played.map(p => words(p).join(' ')).join(' | ')} `;
  const copied = (/** @type {string} */ s) => { const w = words(s); return w.some((_, i) => i + COPIED <= w.length && said.includes(` ${w.slice(i, i + COPIED).join(' ')} `)); };
  return answer.split('\n').map(l => l.replace(/^\s*\[(\s*[-*•].*)\]\s*$/, '$1')).filter(l => /^\s*(?:[-*•]|\d+[.)])\s+/.test(l)).map(l => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').replace(/\*\*/g, '').trim())
    .filter(l => l && l.length <= LONG && !/[“”"„«»]/.test(l) && !copied(l)).slice(0, BEATS);
}

/** What happened, as beats for the outline. @param {any} novel @param {{ chat: (messages: { role: string, content: string }[]) => Promise<string> }} deps */
async function sum(novel, { chat }) {
  const r = need(novel), played = r.lines.filter(l => l.who !== 'author');
  if (!played.length) throw appError('REHEARSAL_EMPTY', 'Nothing has happened yet. Let them play first.');
  const names = new Map(r.cast.map(c => [c.id, c.name]));
  const ask = () => chat([{ role: 'system', content: `You turn a rehearsal into beats for a novel's outline. A beat is one plain sentence in the present tense that says who does or decides what, and what changes. Write three to ${BEATS} beats, in order, one per line, each beginning with "- ". No dialogue, no quotation marks, no description, no sentence copied from the rehearsal, nothing that did not happen in it. Nothing else than the list.` },
    { role: 'user', content: `Place: ${r.place || 'not said'}${r.about ? `\nThe scene: ${r.about}` : ''}\n\n${r.lines.map(l => (l.who === 'author' ? (l.to ? `[Only ${names.get(l.to)} knows: ${l.text}]` : `[The author directs: ${l.text}]`) : `${names.get(l.who)}: ${l.text}`)).join('\n\n')}\n\nThe rehearsal is over. Don't play on. Write the beats now, one per line, each beginning with "- ".` }]);
  /** @type {string[]} */
  let beats = [];
  for (let i = 0; i < 2 && !beats.length; i++) {   // a model that plays well sometimes plays on instead
    const answer = await ask();
    if (EXPLICIT.test(answer)) throw explicit('The list');
    beats = beatsOf(answer, played.map(l => l.text));
  }
  if (!beats.length) throw appError('REHEARSAL_BEATS', 'The model wrote no usable beats. Try again, or write them yourself.');
  return keep(novel, { ...need(novel), beats });
}

/** The beats become a scene of a planned chapter. @param {any} novel @param {{ number: number, title: string, beats: string[] }} o */
function toOutline(novel, { number, title, beats }) {
  const r = need(novel), c = outline.load(novel)?.chapters.find((/** @type {any} */ x) => x.number === number), steps = (beats || []).map(b => clean(b, LONG)).filter(Boolean).slice(0, BEATS);
  if (!c || number <= novel.chapters().length) throw appError('OUTLINE_NONE', 'Pick a chapter of the outline that is still to be written.');
  if (!steps.length) throw appError('REHEARSAL_EMPTY', 'Write at least one beat.');
  if ((c.scenes || []).length >= scenes.MOST) throw appError('OUTLINE_FULL', `Chapter ${number} already has ${scenes.MOST} scenes. Remove one first.`);
  return scenes.set(novel, number, [...(c.scenes || []), { title: clean(title, 120) || r.about.slice(0, 80) || `Scene with ${r.cast.map(p => p.name).join(' and ')}`, place: r.place, cast: r.cast.map(p => p.name), steps }]);
}

module.exports = { FILE, get, start, clear: (/** @type {any} */ novel) => keep(novel, null), turn, play, direct, back, sum, beatsOf, toOutline };
