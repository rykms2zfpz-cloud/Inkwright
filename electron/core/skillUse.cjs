// How often each skill of the novel is named in the chapters, so forgotten ones stand out in the skill tree (ADR 160).
// Counted from the text, without a model: "named", not "used", because only the author knows the difference.
const { index, eachName } = require('./whereabouts.cjs');

const title = (/** @type {string} */ s) => s.replace(/(^|\s)(\p{Ll})/gu, (_, gap, c) => gap + c.toUpperCase());

// What stands before a word that begins a sentence. One common word there ("Dash across!") is only a skill when it is in brackets.
const FIRST = /(?:^|[.!?…:]["”’»*_)\s]*\s|\n)["“‘«„*_\s]*$/;

/** @param {string} text @param {ReturnType<typeof index>} by @returns {Record<string, number>} */
function count(text, by) {
  /** @type {Record<string, number>} */
  const sum = {};
  eachName(text, by, (id, at, word) => { if (/\s/.test(word) || !FIRST.test(text.slice(Math.max(0, at - 12), at))) sum[id] = (sum[id] || 0) + 1; });
  return sum;
}

/** @param {any} novel @param {{ id: string, name: string }[]} skills @returns {Record<string, { times: number, last: number, chapters: number }>} skill id → named how often, last in which chapter, in how many */
function skillUse(novel, skills) {
  const known = skills.filter(k => k.name).map(k => ({ name: k.id, names: [...new Set([k.name, title(k.name)])] })), by = index(known), key = known.map(k => `${k.name}=${k.names.join('|')}`).join('\n');
  /** @type {Record<string, { times: number, last: number, chapters: number }>} */
  const out = {};
  for (const [i, p] of novel.chapterPaths().entries()) {
    /** @type {Record<string, number>} */
    const here = novel.once(p, 'skillUse', key, (/** @type {string} */ t) => count(require('./md.cjs').visible(t).replace(/^#{1,6}\s.*$/gm, ''), by));
    for (const [id, n] of Object.entries(here)) out[id] = { times: (out[id]?.times || 0) + n, last: i + 1, chapters: (out[id]?.chapters || 0) + 1 };
  }
  return out;
}

module.exports = { skillUse };
