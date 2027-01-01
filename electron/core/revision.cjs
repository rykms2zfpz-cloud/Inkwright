// Revision passes (to-do C6; ADR 117): the book read through with one question at a time, chapters ticked off. What a pass
// points at comes from the checks the app already has, or is counted here. No model reads anything, so it costs nothing,
// works offline, and explicit chapters are treated like all others.
const crypto = require('crypto');
const style = require('./style.cjs');

const FILE = 'inkwright/revision.json';
const NEAR = 50;            // chapters on each side in which a habit is counted
const TALK = 7;             // lines of talk in a row without a sign of who speaks
const EXCERPT = 150;        // words of an opening or an ending

/** From the big things to the small ones: there is no point in polishing a scene that goes. */
const PASSES = Object.freeze([
  { id: 'threads', label: 'Threads', question: 'Does everything I set up lead somewhere?', tip: 'What a chapter plants and picks up, from your roadmap. A thread that never comes back can be paid off, mentioned once more, or cut.' },
  { id: 'openings', label: 'Openings', question: 'Would I read on after this first page?', tip: 'Someone wants something, something is wrong, or something is odd. Two chapters in a row should not start the same way.' },
  { id: 'endings', label: 'Endings', question: 'Does the last line make me want the next chapter?', tip: 'A decision, a threat, a question or a turn. Going to sleep is where readers put a book down.' },
  { id: 'pace', label: 'Pace', question: 'Where would I start to skim?', tip: 'Very long sentences and paragraphs, and chapters much longer or shorter than the others.' },
  { id: 'dialogue', label: 'Dialogue', question: 'Do I always know who speaks, and do they sound like themselves?', tip: 'Read the lines aloud without the names. If two people sound the same, one of them needs a habit.' },
  { id: 'showing', label: 'Showing', question: 'Am I in the scene, or am I told about it?', tip: 'Words that put a narrator between the reader and the moment: she saw, he felt, suddenly, began to.' },
  { id: 'repeats', label: 'Repeats', question: 'Which words and phrases do I lean on?', tip: 'Echoes close together, and your own habits: phrases that come back again and again in the chapters around this one.' },
  { id: 'names', label: 'Names', question: 'Is everyone called what they are called?', tip: 'Names that are almost right, spellings that differ from your plan, and words you banned.' },
  { id: 'polish', label: 'Last polish', question: 'Is it clean?', tip: 'Doubled words, spaces and dashes, worn-out phrases. Do this one last.' },
]);
/** @type {Record<string, string[]>} */
const STYLE = {
  pace: ['long-sentence', 'wall-paragraph'], dialogue: ['adverb-tags', 'action-tags', 'fancy-tags'], showing: ['filter-words', 'started-to', 'suddenly', 'weak-intensifiers', 'passive'],
  repeats: ['echo', 'sentence-starts'], polish: ['repeated-word', 'double-space', 'spaced-hyphen', 'three-dots', 'cliches', 'stock-phrases', 'redundancies', 'redundant-pairs', 'needless-variants'],
};

/** @typedef {{ message: string, quote: string, line: string, nth: number, check?: string, mark?: string, before?: string, after?: string }} Finding */

const err = (/** @type {string} */ m, /** @type {string} */ code) => Object.assign(new Error(m), { code });
const sha = (/** @type {string} */ t) => crypto.createHash('sha1').update(t).digest('hex').slice(0, 12);
const words = (/** @type {string} */ t) => (t.match(/\S+/g) || []).length;
/** Does a paragraph start with somebody speaking? English, German and French marks. */
const SPEECH = /^[“"„»«‘'](?=\S)/;

/** The story's own paragraphs with their place in the file: no headings, boxes, stat blocks or scene breaks. @param {string} text */
function paragraphs(text) {
  // Front matter stands only at the very start; any other --- is a scene break.
  const out = [], hidden = [...text.matchAll(/(?<![\s\S])---\r?\n(?![ \t]*\r?\n)[\s\S]*?\n---(?:\r?\n|$)|^```[\s\S]*?^```/gm)].map(m => [m.index, m.index + m[0].length]);
  for (const m of text.matchAll(/^.+$/gm)) {
    const t = m[0].trim();
    if (!t || /^(#|>|[┌│└├╔║╚╠╭╰┃┏┗┣|])/.test(t) || /^([*\-_⁂]\s*){1,5}$/.test(t) || hidden.some(([a = 0, b = 0]) => m.index >= a && m.index < b)) continue;
    out.push({ text: t, at: m.index });
  }
  return out;
}

/** @param {string} text @param {number} a @param {number} b */
function beside(text, a, b) {
  const l = text.slice(Math.max(0, a - 45), a).split('\n').at(-1) || '', r = text.slice(b, b + 45).split('\n')[0] || '';
  return { before: l.length === 45 ? `…${l.replace(/^\S*\s/, '')}` : l, after: r.length === 45 ? `${r.replace(/\s\S*$/, '')}…` : r };
}
/** The line a place in the text belongs to, and which one it is when the same line stands there more than once. @param {string} text @param {number} index */
function lineAt(text, index) {
  const a = text.lastIndexOf('\n', index - 1) + 1, e = text.indexOf('\n', index), line = text.slice(a, e < 0 ? undefined : e);
  return { line, nth: text.slice(0, a).split('\n').filter(l => l === line).length };
}
/** A finding: the words themselves, and for a short one what stands beside them in the same line. @param {string} text @param {number} index @param {number} length @param {string} message @param {string} [check] @returns {Finding} */
const at = (text, index, length, message, check) => ({ message, quote: text.slice(index, index + length).replace(/\s+/g, ' ').slice(0, 160), ...(length < 60 ? beside(text, index, index + length) : {}), ...lineAt(text, index), ...(check ? { check, mark: text.slice(index, index + length) } : {}) });

const WAKES = /\b(woke|wakes|awoke|awake|waking|alarm)\b|\bopen(ed|s) (his|her|their|my) eyes\b/i;
const WEATHER = /\b(rain|sun|sunlight|sunrise|wind|snow|storm|clouds?|sky|morning|dawn|dusk|night|moon(light)?)\b/i;
const SLEEP = /\b(fell asleep|drifted off|went to (bed|sleep)|sleep (took|claimed|came)|(darkness|blackness) (took|claimed|swallowed)|passed out|closed (his|her|their|my) eyes)\b/i;

/** How a chapter starts. @param {ReturnType<typeof paragraphs>} ps */
function opening(ps) {
  const first = ps[0]?.text || '', s = first.split(/(?<=[.!?…])\s/)[0] || '';
  return !first ? null : { kind: SPEECH.test(first) ? 'speech' : WAKES.test(s) ? 'waking' : WEATHER.test(s) ? 'weather' : 'other', word: (first.match(/\p{L}+/u) || [''])[0].toLowerCase() };
}
/** How a chapter ends. @param {ReturnType<typeof paragraphs>} ps */
function ending(ps) {
  const last = ps.at(-1)?.text || '';
  return !last ? null : { kind: SLEEP.test(last) ? 'sleep' : /\?["”’]?$/.test(last) ? 'question' : SPEECH.test(last) ? 'speech' : words(last) <= 12 ? 'short' : 'other' };
}
/** @type {Record<string, string>} */
const ENDS = { question: 'a question', speech: 'somebody speaking', short: 'one short line' };

/** @param {string} text @param {(back: number) => string} before the text of the chapter that many places earlier @param {(back: number) => string} label */
function openings(text, before, label) {
  /** @type {Finding[]} */ const out = [];
  const ps = paragraphs(text), me = opening(ps), p = ps[0];
  if (!me || !p) return out;
  const say = (/** @type {string} */ m) => out.push(at(text, p.at, p.text.length, m));
  if (me.kind === 'waking') say('Starts with someone waking up. Readers have seen that opening very often.');
  if (me.kind === 'weather') say('Starts with the weather or the time of day. Is that what this chapter is about?');
  const was = opening(paragraphs(before(1)));
  if (was && was.kind === me.kind && me.kind !== 'other') say(`Starts the same way as ${label(1)}${me.kind === 'speech' ? ': with somebody speaking' : ''}.`);
  else if (was?.word && was.word === me.word && !/^(the|a|an)$/.test(me.word)) say(`The first word is the same as in ${label(1)}.`);
  return out;
}
/** @param {string} text @param {(back: number) => string} before @param {(back: number) => string} label */
function endings(text, before, label) {
  /** @type {Finding[]} */ const out = [];
  const ps = paragraphs(text), me = ending(ps), p = ps.at(-1);
  if (!me || !p) return out;
  const say = (/** @type {string} */ m) => out.push(at(text, p.at, p.text.length, m));
  if (me.kind === 'sleep') say('Ends with somebody falling asleep or passing out. That is a good place to stop reading.');
  if (words(p.text) > 60) say(`The last paragraph has ${words(p.text)} words. A short last line often pulls harder.`);
  if (ENDS[me.kind] && [1, 2].every(b => ending(paragraphs(before(b)))?.kind === me.kind)) say(`Ends with ${ENDS[me.kind]}, like ${label(2)} and ${label(1)}.`);
  return out;
}

/** Lines of talk in a row without anything outside the quotation marks. @param {string} text */
function talk(text) {
  /** @type {Finding[]} */ const out = [];
  /** @type {{ text: string, at: number }[]} */ let run = [];
  const end = () => { const f = run[0]; if (f && run.length >= TALK) out.push(at(text, f.at, f.text.length, `${run.length} lines of talk in a row with nothing beside them. Is it still clear who speaks?`)); run = []; };
  for (const p of paragraphs(text)) { if (SPEECH.test(p.text) && /["”“«»‘’']$/.test(p.text) && !/[”"«»]\s+\p{L}/u.test(p.text.slice(1))) run.push(p); else end(); }
  end();
  return out;
}

/** The author's habits: phrases of three words and adverbs that keep coming back. Names are left out. @param {string[]} texts @returns {{ phrase: string, count: number, chapters: number }[]} */
function habits(texts) {
  /** @type {Map<string, { count: number, chapters: number, last: number }>} */ const seen = new Map();
  /** @type {Map<string, number>} */ const names = new Map();
  const add = (/** @type {string} */ k, /** @type {number} */ i) => { const h = seen.get(k); if (!h) seen.set(k, { count: 1, chapters: 1, last: i }); else { h.count++; if (h.last !== i) { h.chapters++; h.last = i; } } };
  texts.forEach((t, i) => {
    for (const p of paragraphs(t)) for (const part of p.text.split(/[.!?…,;:—–"“”„«»()[\]*]+/)) {
      const raw = part.match(/[\p{L}’']+/gu) || [], w = raw.map(x => x.toLowerCase().replace(/’/g, "'"));
      raw.forEach((x, k) => { if (k && /^\p{Lu}/u.test(x) && x.length > 1) names.set(w[k] || '', (names.get(w[k] || '') || 0) + 1); });
      for (let k = 0; k < w.length; k++) {
        const one = w[k] || '';
        if (one.length > 5 && one.endsWith('ly') && !/^(famil|repl|suppl|appl|assembl|ear|on)ly?$/.test(one)) add(one, i);
        if (k + 2 < w.length && w.slice(k, k + 3).some(x => x.length > 3 && !style.STOP.has(x))) add(w.slice(k, k + 3).join(' '), i);
      }
    }
  });
  const total = texts.reduce((n, t) => n + words(t), 0), least = Math.max(5, Math.round(total / 8000));
  return [...seen].filter(([k, h]) => h.count >= (k.includes(' ') ? least : least * 2) && h.chapters >= Math.min(3, texts.length) && !k.split(' ').some(w => names.has(w)))
    .map(([phrase, h]) => ({ phrase, count: h.count, chapters: h.chapters })).sort((a, b) => b.count - a.count).slice(0, 60);
}
/** @type {{ key: string, list: ReturnType<typeof habits> } | null} */ let kept = null;

/** @param {any} novel */
const store = novel => ({ version: 1, pass: 'threads', done: /** @type {Record<string, Record<string, string>>} */ ({}), own: /** @type {{ id: string, question: string }[]} */ ([]), ...novel.load(FILE, null) });
/** @param {any} s */
const passes = s => [...PASSES, ...s.own.map((/** @type {any} */ o) => ({ id: o.id, label: 'My question', question: o.question, tip: 'Your own question. Read the chapter with it in mind.', own: true }))];

/** The question each open novel looks at. Not in the file: going to another question is no change, and would stand in the way of Undo. The file keeps the one ticked last. @type {Map<string, string>} */
const chosen = new Map();

/** Everything the page shows beside the chapter itself. @param {any} novel @param {string} [want] the pass to go to */
function state(novel, want) {
  const s = store(novel), list = passes(s), pass = list.find(p => p.id === (want || chosen.get(novel.root) || s.pass)) || list[0], all = novel.chapters(), here = new Set(all.map((/** @type {any} */ c) => c.path));
  if (want) chosen.set(novel.root, pass.id);
  const done = s.done[pass.id] || {};
  return { pass: pass.id, passes: list.map(p => ({ ...p, done: Object.keys(s.done[p.id] || {}).filter(c => here.has(c)).length, total: all.length })),
    chapters: all.map((/** @type {any} */ c, /** @type {number} */ i) => ({ path: c.path, name: c.name, number: i + 1, state: !done[c.path] ? 'open' : done[c.path] === sha(novel.read(c.path)) ? 'done' : 'changed' })) };
}

/** What a pass points at in one chapter. @param {any} novel @param {string} passId @param {string} rel @param {() => any} [templates] */
function look(novel, passId, rel, templates) {
  const paths = novel.chapterPaths(), i = paths.indexOf(rel);
  if (i < 0) throw err('That chapter is no longer there.', 'CHAPTER_GONE');
  const text = novel.read(rel), ps = paragraphs(text), before = (/** @type {number} */ b) => (i - b >= 0 ? novel.read(paths[i - b]) : ''), label = (/** @type {number} */ b) => `chapter ${i + 1 - b}`;
  /** @type {Finding[]} */ let found = [];
  /** @type {{ label: string, text: string } | null} */ let excerpt = null;
  if (STYLE[passId]) found = style.run(novel, text, { only: STYLE[passId], templates }).map((/** @type {any} */ f) => at(text, f.index, f.length, f.message, f.check));
  if (passId === 'openings') { found = openings(text, before, label); excerpt = { label: 'How it starts', text: cut(ps, false) }; }
  if (passId === 'endings') { found = endings(text, before, label); excerpt = { label: 'How it ends', text: cut(ps, true) }; }
  if (passId === 'dialogue') found.unshift(...talk(text));
  if (passId === 'pace') {
    const all = paths.map((/** @type {string} */ p) => novel.facts(p).allWords).sort((/** @type {number} */ a, /** @type {number} */ b) => a - b), mid = all[Math.floor(all.length / 2)] || 0, mine = novel.facts(rel).allWords;
    if (all.length > 4 && (mine > mid * 1.8 || mine < mid * 0.5)) found.unshift({ message: `${mine.toLocaleString('en-US')} words. Your chapters usually have about ${mid.toLocaleString('en-US')}.`, quote: '', line: '', nth: 0 });
  }
  if (passId === 'repeats') {
    const near = paths.slice(Math.max(0, i - NEAR), i + NEAR + 1).map((/** @type {string} */ p) => novel.read(p)), key = sha(near.map(sha).join());
    if (kept?.key !== key) kept = { key, list: habits(near) };
    for (const h of kept.list) {
      const m = new RegExp(`(?<!\\p{L})${h.phrase.split(' ').map(w => w.replace(/'/g, "['’]")).join('\\s+')}(?!\\p{L})`, 'iu').exec(text);
      if (m) found.push(at(text, m.index, m[0].length, `A habit: ${h.count} times in ${h.chapters} chapters around here.`));
    }
  }
  if (passId === 'names') {
    const checks = require('./checks.cjs'), c = checks.canonFrom(novel.load('setup.json', null), require('./roadmap.cjs').normalize(novel.load('roadmap.json', null)));
    found = checks.canonHits(text, c).map((/** @type {any} */ h) => at(text, h.index, h.length, h.message));
  }
  if (passId === 'threads') found = threads(novel, i + 1);
  return { path: rel, number: i + 1, words: words(text), excerpt, promises: require('./plotlines.cjs').openAt(novel, i + 1), findings: found.slice(0, 60), more: Math.max(0, found.length - 60) };
}

/** @param {ReturnType<typeof paragraphs>} ps @param {boolean} last */
function cut(ps, last) {
  const out = []; let n = 0;
  for (const p of last ? [...ps].reverse() : ps) { out.push(p.text); n += words(p.text); if (n >= EXCERPT) break; }
  return (last ? out.reverse() : out).join('\n\n');
}

/** What a chapter does with the setups of the roadmap (ADR 116). @param {any} novel @param {number} number @returns {Finding[]} */
function threads(novel, number) {
  const g = require('./plotlines.cjs').load(novel), out = /** @type {Finding[]} */ ([]), say = (/** @type {string} */ message) => out.push({ message, quote: '', line: '', nth: 0 });
  for (const r of g.threads) {
    const k = r.cells.findIndex((/** @type {any} */ c) => c.number === number), c = r.cells[k], next = r.cells[k + 1];
    if (c && c.kind !== 'pay') say(`“${r.title}” ${c.kind === 'plant' ? 'is set up here' : 'comes up here'}. ${next ? `Next time: chapter ${next.number}${next.kind === 'plan' ? ' (planned)' : next.kind === 'pay' ? ', where it is paid off' : ''}.` : r.status === 'open' ? 'It never comes back after this.' : `It is marked ${r.status}.`}`);
    else if (c) say(`“${r.title}” is paid off here. It was set up in chapter ${r.from}.`);
    else if (r.gap && number === Math.floor((r.gap.from + r.gap.to) / 2)) say(`“${r.title}” is quiet from chapter ${r.gap.from} to ${r.gap.to}. This is the middle: a mention here would keep it alive.`);
  }
  return out;
}

/** Ticks a chapter off, or takes the tick back. @param {any} novel @param {string} passId @param {string} rel @param {boolean} on */
function tick(novel, passId, rel, on) {
  const s = store(novel);
  if (!passes(s).some(p => p.id === passId)) throw err('That question is no longer there.', 'PASS_GONE');
  if (!novel.chapterPaths().includes(rel)) throw err('That chapter is no longer there.', 'CHAPTER_GONE');
  const done = { ...s.done[passId] };
  if (on) done[rel] = sha(novel.read(rel)); else delete done[rel];
  novel.store(FILE, { ...s, pass: passId, done: { ...s.done, [passId]: done } });
  return state(novel, passId);
}
/** Starts a pass again from the first chapter. @param {any} novel @param {string} passId */
function restart(novel, passId) { const s = store(novel), done = { ...s.done }; delete done[passId]; novel.store(FILE, { ...s, done }); return state(novel, passId); }

/** Adds a question of the author's own, or with an id takes it away again. @param {any} novel @param {{ question?: string | undefined, remove?: string | undefined }} o */
function own(novel, { question, remove }) {
  const s = store(novel);
  if (remove) { const done = { ...s.done }; delete done[remove]; novel.store(FILE, { ...s, done, own: s.own.filter((/** @type {any} */ o) => o.id !== remove) }); return state(novel, s.pass === remove ? 'threads' : undefined); }
  const q = String(question || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!q) throw err('Write the question first.', 'PASS_EMPTY');
  if (s.own.length >= 20) throw err('Twenty questions of your own is the limit. Remove one first.', 'PASS_LIMIT');
  const id = `own-${crypto.randomUUID().slice(0, 8)}`;
  novel.store(FILE, { ...s, own: [...s.own, { id, question: q }] });
  return state(novel, id);
}

module.exports = { PASSES, state, look, tick, restart, own, paragraphs, habits, openings, endings, talk, FILE };
