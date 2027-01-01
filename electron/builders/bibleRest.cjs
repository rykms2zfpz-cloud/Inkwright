// A module that is switched off rests (ADR 171): its sections stay in Story Bible.md, under headings that end in "(resting
// since chapter N)", so no AI reads them and nothing the author wrote is lost. Lines about a person move under such a
// heading at the end of that person's block. Switched on again, everything stands where it stood.
const modules = require('../core/bibleModules.cjs');
const { RESTING } = require('../core/canon.cjs');
const { sha } = require('../storage/atomic.cjs');
const { FILE, KIND, parts } = require('./storyBible.cjs');
const { headings, sectionOf, blockOf, mainOf, label, answer, question, plain } = parts;

/** @typedef {import('../core/bibleModules.cjs').Module} Module */

/** The people of section 3, last one first, so that a change does not move the ones that follow. @param {string[]} lines */
function people(lines) {
  const s = sectionOf(lines, 3);
  return s ? headings(lines).filter(h => h.depth === 3 && h.at > s.from && h.at < s.to).reverse().flatMap(h => blockOf(lines, 3, [h.text], h.at) || []) : [];
}

/** @param {string} text @param {Module} m @param {number} chapter @returns {string} */
function rest(text, m, chapter) {
  const lines = text.split('\n'), mark = chapter > 0 ? `(resting since chapter ${chapter})` : '(resting)';
  for (const s of m.sections) {
    const at = blockOf(lines, s.section, [s.title]);
    if (at && !RESTING.test(lines[at.from] || '')) lines[at.from] = `${lines[at.from]?.trimEnd()} ${mark}`;
  }
  const mine = new Set(m.person.filter(f => !f.stateOnly).map(f => label(answer(f, '…'))));
  const isMine = (/** @type {string} */ l) => { const q = question(l); return mine.has(label(q ? answer(q, '…') : l)); };
  for (const at of people(lines)) {
    if (RESTING.test(lines[at.from] || '')) continue;
    const { to } = mainOf(lines, at);
    /** @type {string[]} */
    const taken = /** @type {string[]} */ ([]), left = /** @type {string[]} */ ([]);
    let taking = false;
    for (const l of lines.slice(at.from + 1, to)) {
      taking = isMine(l) || (taking && /^\s+\S/.test(l));   // an answer keeps what is indented under it
      (taking ? taken : left).push(l);
    }
    if (taken.length) lines.splice(at.from + 1, at.to - at.from - 1, ...left, ...lines.slice(to, at.to), '', `#### ${m.title} ${mark}`, ...taken);
  }
  return lines.join('\n');
}

/** @param {string} text @param {Module} m @returns {string} */
function wake(text, m) {
  const lines = text.split('\n');
  for (const s of m.sections) {
    const at = blockOf(lines, s.section, [s.title]);
    if (at) lines[at.from] = (lines[at.from] || '').replace(RESTING, '');
  }
  for (const at of people(lines)) {
    const h = headings(lines).find(x => x.depth === 4 && x.at > at.from && x.at < at.to && RESTING.test(x.text) && plain(x.text) === plain(m.title));
    if (!h) continue;
    let end = Math.min(at.to, headings(lines).find(x => x.at > h.at)?.at ?? lines.length);
    while (end > h.at + 1 && !(lines[end - 1] || '').trim()) end--;
    const from = h.at - ((lines[h.at - 1] || '').trim() ? 0 : 1), back = lines.slice(h.at + 1, end);
    lines.splice(from, end - from);
    lines.splice(mainOf(lines, { from: at.from, to: at.to - (end - from) }).to, 0, ...back);
  }
  return lines.join('\n');
}

/**
 * The author's switch: on, off, or everything instead of the basics. What is in the Story Bible already rests or wakes up.
 * @param {any} novel @param {import('../core/bibleModules.cjs').Lib} lib @param {string} id @param {{ on?: boolean, full?: boolean }} o
 */
function change(novel, lib, id, o) {
  const m = modules.withOwn(novel, lib).byId.get(id), was = modules.used(novel).find(x => x.id === id)?.status, chapter = novel.chapters().length;
  let rests = false;
  if (m && novel.exists(FILE) && ((o.on === false && was === 'active') || (o.on === true && was === 'resting'))) {
    const raw = novel.read(FILE), text = String(raw).replace(/\r\n/g, '\n'), next = o.on ? wake(text, m) : rest(text, m, chapter);
    if (next !== text) novel.write(FILE, next, KIND, `${o.on ? 'Woken up' : 'Put to rest'}: ${m.title}`, { baseHash: sha(raw) });
    rests = !o.on && next !== text;
  }
  modules.set(novel, lib, id, { ...o, rests });
}

module.exports = { change, rest, wake };
