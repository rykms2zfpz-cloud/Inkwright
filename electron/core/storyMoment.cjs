// A story moment the author marks while writing (ADR 166): one event on the roadmap, in the author's own words. No AI.
// The Images page offers every accepted event as a picture, so nothing new is stored.
const roadmap = require('./roadmap.cjs');
const { storyNames } = require('./storyNames.cjs');
const { index, eachName } = require('./whereabouts.cjs');

const low = (/** @type {unknown} */ s) => String(s || '').trim().toLowerCase();
/** The first sentence as the title, cut at a word when it is long. @param {string} text */
function titleOf(text) {
  const first = (/^.+?[.!?…]+(?=\s|$)/su.exec(text)?.[0] || text).replace(/[.…]+$/, '').trim();
  return first.length <= 90 ? first : `${first.slice(0, 90).replace(/\s+\S*$/, '')}…`;
}

/**
 * @param {any} novel @param {string} chapter the chapter's file @param {string} words what happens, in the author's words
 * @param {string} [quote] the selected passage, so that the roadmap can go back to it
 * @returns {{ title: string, people: string[], place: string }}
 */
function mark(novel, chapter, words, quote = '') {
  const text = String(words || '').replace(/\s+/g, ' ').trim();
  if (!text) throw new Error('Write in one sentence what happens.');
  if (!novel.chapters().some((/** @type {any} */ c) => c.path === chapter)) throw new Error('This chapter is no longer there.');
  const map = roadmap.normalize(novel.load('roadmap.json', null)), known = storyNames(novel).filter(k => k.kind === 'character' || k.kind === 'place');
  const title = titleOf(text), id = roadmap.newID('event', title), nodes = [...map.nodes], links = [...map.links];
  const kindOf = new Map(known.map(k => [k.name, k])), found = new Set();
  eachName(text, index(known), name => found.add(name));   // only who the author names here: a passage also speaks of people who are not there
  const people = [...found].filter(x => kindOf.get(x)?.kind === 'character'), place = [...found].find(x => kindOf.get(x)?.kind === 'place') || '';
  const nodeFor = (/** @type {string} */ name) => {
    const k = /** @type {any} */ (kindOf.get(name)), names = new Set(k.names.map(low));
    const have = nodes.find(n => n.kind === k.kind && !n.proposed && [n.title, ...(n.aliases || [])].some(x => names.has(low(x))));
    if (have) return have.id;
    const made = { id: roadmap.newID(k.kind, name), kind: k.kind, title: name, summary: '' };
    nodes.push(made);
    return made.id;
  };
  for (const name of people) links.push({ id: roadmap.linkID(), from: nodeFor(name), to: id, kind: 'involves' });
  if (place) links.push({ id: roadmap.linkID(), from: nodeFor(place), to: id, kind: 'at' });
  // a passage over several paragraphs is found again by its first one; words that are not in the file would only bring a warning
  const line = String(quote || '').split('\n').map(x => x.trim()).find(Boolean)?.slice(0, 300) || '', at = line && String(novel.read(chapter)).includes(line) ? line : '';
  nodes.push({ id, kind: 'event', title, summary: text.replace(/[.…]+$/, '') === title ? '' : text, chapter, ...(at ? { anchor: { quote: at } } : {}) });
  novel.store('roadmap.json', { ...map, nodes, links });
  return { title, people, place };
}

module.exports = { mark, titleOf };
