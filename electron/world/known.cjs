// What readers know of the world after a chapter (ADR 138): the places the path has reached and those the text has named.
// A place nobody has read about must never be in it, so in doubt it is left out.
const { ranges } = require('../core/names.cjs');
const W = require('./store.cjs');
const { read } = require('./path.cjs');

const plain = (/** @type {string} */ s) => s.replace(/[’‘]/g, "'").trim().toLowerCase();

/**
 * @param {any} novel @param {number} upTo
 * @returns {{ chapters: number, upTo: number, places: { id: string, name: string, chapter: number, how: 'visited' | 'named' }[], stops: { place: string, from: number, to?: number }[] }}
 */
function known(novel, upTo) {
  const all = novel.chapters(), last = Math.max(1, Math.min(all.length || 1, Math.floor(Number(upTo)) || 1)), { nodes } = W.list(novel);
  const stops = read(novel).stops.filter(s => s.from && s.from <= last && nodes.some(n => n.id === s.place)).map(s => ({ place: s.place, from: s.from, ...(s.to ? { to: s.to } : {}) }));
  /** @type {Map<string, { chapter: number, how: 'visited' | 'named' }>} */
  const found = new Map();
  for (const s of [...stops].sort((a, b) => a.from - b.from)) if (!found.has(s.place)) found.set(s.place, { chapter: s.from, how: 'visited' });
  const names = [...new Set(nodes.map(n => String(n.name)))].sort((a, b) => b.length - a.length);
  /** @type {Map<string, number>} */
  const first = new Map();   // a name → the first chapter with it
  /** @type {Map<string, string | undefined>} */
  const which = new Map();   // "Old Vey's" → "Old Vey"
  for (const [i, c] of all.slice(0, last).entries()) {
    const text = novel.read(c.path).replace(/<!--[\s\S]*?(-->|$)/g, ' ');   // a comment is for the author only
    for (const [a, b] of ranges(text, names)) {
      const seen = text.slice(a, b);
      if (!which.has(seen)) which.set(seen, names.find(n => plain(seen).startsWith(plain(n))));
      const name = which.get(seen);
      if (name !== undefined && !first.has(name)) first.set(name, i + 1);
    }
  }
  for (const n of nodes) {
    const c = first.get(String(n.name)), have = found.get(n.id);
    if (c && (!have || c < have.chapter)) found.set(n.id, { chapter: c, how: 'named' });
  }
  return { chapters: all.length, upTo: last, places: nodes.filter(n => found.has(n.id)).map(n => ({ id: n.id, name: n.name, .../** @type {{ chapter: number, how: 'visited' | 'named' }} */ (found.get(n.id)) })), stops };
}

module.exports = { known };
