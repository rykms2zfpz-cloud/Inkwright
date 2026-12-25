// What readers know of the world after a chapter (ADR 138): the places the path has reached and those the text has named.
// A place nobody has read about must never be in it, so in doubt it is left out.
const { ranges } = require('../core/names.cjs');
const { ownNames } = require('../core/ownNames.cjs');
const { FRONT } = require('../core/md.cjs');
const W = require('./store.cjs');
const { read } = require('./path.cjs');

/** Words with a capital that are no part of a name: the first word of a sentence or of a title. */
const SMALL = new Set(('a an the in at to from near of on by past beyond behind before after until till outside inside over under through around across toward towards into onto between and but or nor for so yet as if when while '
  + 'where then once not no yes only even both what who why how this that these those every all is was were are be i he she it we they you his her its their our my your with without about against '
  + 'der die das den dem des ein eine einem einer eines im am zum zur vom beim nach von aus bei zu vor hinter über unter neben zwischen durch um gegen ohne mit für und aber oder denn als wenn wo dann nicht nur auch bis seit ich er sie es wir ihr').split(' '));
/** Is the name at a…b a piece of a longer one ("Old Vey", "the Ash Lord")? @param {string} text @param {number} a @param {number} b */
function partOfName(text, a, b) {
  const before = /([\p{L}\p{N}'’-]+)[ \t]+$/u.exec(text.slice(Math.max(0, a - 40), a))?.[1], after = /^[ \t]+(\p{Lu}[\p{L}'’-]*)/u.exec(text.slice(b, b + 40))?.[1];
  return (!!before && /^\p{Lu}/u.test(before) && !SMALL.has(before.toLowerCase())) || (!!after && !SMALL.has(after.toLowerCase()));
}
/**
 * The text as readers get it: no front matter, of a link only its words, and no comments. The editor saves a comment typed
 * into it as "&lt;!-- … --&gt;"; one that never ends takes the rest with it, because in doubt a place is left out. @param {string} text
 */
const forReaders = text => text.replace(/\r\n?/g, '\n').replace(FRONT, '').replace(/(?:<|&lt;)!--[\s\S]*?(--(?:>|&gt;)|$)/g, ' ').replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, ' ')
  .replace(/\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');

const plain = (/** @type {string} */ s) => s.replace(/[’‘]/g, "'").trim().toLowerCase();

/**
 * @param {any} novel @param {number} upTo
 * `doubt`: the author has to say yes. 'part': only found as a piece of a longer name; 'twin': another place has the same name.
 * @returns {{ chapters: number, upTo: number, places: { id: string, name: string, chapter: number, how: 'visited' | 'named', doubt?: 'part' | 'twin' }[], stops: { place: string, from: number, to?: number }[] }}
 */
function known(novel, upTo) {
  const all = novel.chapters(), last = Math.max(1, Math.min(all.length || 1, Math.floor(Number(upTo)) || 1)), { nodes } = W.list(novel);
  const stops = read(novel).stops.filter(s => s.from && s.from <= last && nodes.some(n => n.id === s.place)).map(s => ({ place: s.place, from: s.from, ...(s.to ? { to: s.to } : {}) }));
  /** @type {Map<string, { chapter: number, how: 'visited' | 'named', doubt?: 'part' | 'twin' }>} */
  const found = new Map();
  for (const s of [...stops].sort((a, b) => a.from - b.from)) if (!found.has(s.place)) found.set(s.place, { chapter: s.from, how: 'visited' });
  const places = new Set(nodes.map(n => String(n.name)));
  // the names of people and things too: "Mara Vale" says nothing about the town of Vale
  const names = [...places, ...ownNames(novel).filter(n => !places.has(n))].sort((a, b) => b.length - a.length);
  /** @type {Map<string, number>} */
  const first = new Map();   // a name → the first chapter with it
  /** @type {Map<string, number>} */
  const maybe = new Map();   // the same, but only as a piece of a longer name
  /** @type {Map<string, string | undefined>} */
  const which = new Map();   // "Old Vey's" → "Old Vey"
  for (const [i, c] of all.slice(0, last).entries()) {
    const text = forReaders(novel.read(c.path));
    for (const [a, b] of ranges(text, names)) {
      const seen = text.slice(a, b);
      if (!which.has(seen)) which.set(seen, names.find(n => plain(seen).startsWith(plain(n))));
      const name = which.get(seen);
      if (name === undefined || first.has(name) || !places.has(name)) continue;
      if (!partOfName(text, a, b)) first.set(name, i + 1); else if (!maybe.has(name)) maybe.set(name, i + 1);
    }
  }
  /** @type {Map<string, number>} */
  const same = new Map();
  for (const n of nodes) same.set(plain(String(n.name)), (same.get(plain(String(n.name))) || 0) + 1);
  for (const n of nodes) {
    const name = String(n.name), sure = first.get(name), c = sure || maybe.get(name), have = found.get(n.id), twin = (same.get(plain(name)) || 0) > 1;
    if (c && (!have || (c < have.chapter && sure && !twin))) found.set(n.id, { chapter: c, how: 'named', ...(twin ? { doubt: 'twin' } : sure ? {} : { doubt: 'part' }) });
  }
  return { chapters: all.length, upTo: last, places: nodes.filter(n => found.has(n.id)).map(n => ({ id: n.id, name: n.name, .../** @type {{ chapter: number, how: 'visited' | 'named', doubt?: 'part' | 'twin' }} */ (found.get(n.id)) })), stops };
}

module.exports = { known };
