// How a story feels to read (F6, ADR 174): one or two named feels, and five simple bars. A feel says where the bars stand; the
// author can move each one (`mood` in the Blueprint). What it comes to is told to the planner and to every writer in plain words.

/** From the left end (-2) to the right end (2); the middle says nothing. */
const BARS = /** @type {{ id: string, low: string, high: string, says: Record<string, string> }[]} */ ([
  { id: 'pace', low: 'Slow', high: 'Fast', says: { '-2': 'Very slow, with much time for everyday life.', '-1': 'Rather slow, with quiet chapters.', 1: 'Rather fast.', 2: 'Very fast: something happens in every chapter.' } },
  { id: 'light', low: 'Dark', high: 'Light', says: { '-2': 'Very dark.', '-1': 'Rather dark.', 1: 'More light than dark.', 2: 'Light and mostly happy.' } },
  { id: 'danger', low: 'Safe', high: 'Dangerous', says: { '-2': 'Safe: nobody the reader loves will die.', '-1': 'Mostly safe.', 1: 'Real danger.', 2: 'Very dangerous: anybody may die.' } },
  { id: 'humour', low: 'Serious', high: 'Funny', says: { '-2': 'Serious, with hardly a joke.', '-1': 'Mostly serious.', 1: 'Often funny.', 2: 'Funny first of all.' } },
]);
/** What stands in front. */
const FIRST = /** @type {{ id: string, title: string, says: string }[]} */ ([
  { id: 'character', title: 'The characters', says: 'The characters come first.' },
  { id: 'plot', title: 'The plot', says: 'The plot comes first.' },
  { id: 'power', title: 'Getting stronger', says: 'Getting stronger comes first.' },
]);
const KEYS = BARS.map(b => b.id);

/** @typedef {{ pace?: number, light?: number, danger?: number, humour?: number, first?: string, says?: string[] }} Mood */

/** `pace -2, light 2, first character, says cozy slice-of-life` as a mood; what it does not know goes into `bad`. @param {string} text @param {string[]} [bad] @returns {Mood} */
function read(text, bad = []) {
  /** @type {any} */ const out = {};
  for (const part of text.split(',').map(x => x.trim()).filter(Boolean)) {
    const [key = '', ...rest] = part.split(/\s+/), n = Number(rest[0]);
    if (key === 'says') out.says = rest;
    else if (key === 'first' && FIRST.some(f => f.id === rest[0])) out.first = rest[0];
    else if (KEYS.includes(key) && Number.isInteger(n) && Math.abs(n) <= 2) out[key] = n;
    else bad.push(part);
  }
  return out;
}

/** The feels on the page that the library knows; `mine`: without suggestions nobody has looked at. @param {any} bp @param {any[]} cards @param {boolean} [mine] */
const kept = (bp, cards, mine = false) => ((bp?.cards || []).find((/** @type {any} */ p) => p?.deck === 'feel')?.items || []).filter((/** @type {any} */ c) => !mine || !c.auto).map((/** @type {any} */ c) => cards.find(x => x.id === c.id)).filter(Boolean);

/** Where the bars stand: what the author moved, else the middle of the kept feels. @param {any} bp @param {any[]} cards the cards of the feel question @returns {Mood} */
function moodOf(bp, cards) {
  const feels = kept(bp, cards).map((/** @type {any} */ c) => c.mood || {}), own = bp?.mood || {};
  /** @type {any} */ const out = {};
  for (const k of KEYS) {
    const all = feels.map((/** @type {any} */ f) => f[k]).filter((/** @type {any} */ n) => typeof n === 'number');
    const v = typeof own[k] === 'number' ? own[k] : all.length ? Math.round(all.reduce((/** @type {number} */ a, /** @type {number} */ b) => a + b, 0) / all.length) || 0 : undefined;
    if (v !== undefined) out[k] = v;
  }
  const first = own.first || feels.find((/** @type {any} */ f) => f.first)?.first;
  return { ...out, ...(first ? { first } : {}) };
}

/** The mood in plain sentences for a plan or a writer; '' when nothing was said. @param {any} bp @param {any[]} cards */
function sentence(bp, cards) {
  const m = /** @type {any} */ (moodOf(bp, cards));
  return [FIRST.find(f => f.id === m.first)?.says, ...BARS.map(b => b.says[String(m[b.id])])].filter(Boolean).join(' ');
}

/** What the feel means for later suggestions, with its reason. @param {any} bp @param {any[]} cards @returns {{ tags: string[], text: string }[]} */
function speaks(bp, cards) {
  const own = bp?.mood || {}, out = kept(bp, cards, true).filter((/** @type {any} */ c) => c.mood?.says).map((/** @type {any} */ c) => ({ tags: c.mood.says, text: `because it should feel like “${c.title}”` }));
  if (own.light === -2) out.push({ tags: ['dark'], text: 'because the story is very dark' });
  if (own.humour === 2) out.push({ tags: ['comedy'], text: 'because the story is funny first of all' });
  return out;
}

module.exports = { BARS, FIRST, read, moodOf, sentence, speaks };
