// Every name is a door (ADR 152): which thing of the story a name means, and where a click on it leads.

/** @typedef {{ name: string, names: string[], kind: string, sheet: string, place?: string, text: string, picture?: string }} Named a name the story knows (find.names) */
/** @typedef {{ open: string } | { ask: { page: string, [k: string]: any } }} Where `open`: a file for Write; `ask`: what another page shows */

const low = (/** @type {unknown} */ s) => String(s || '').trim().toLowerCase().replace(/[’‘]/g, "'");

/** The thing a name stands for: by its name first, then by another name of it. @param {Named[]} known @param {string} name @returns {Named | null} */
export function named(known, name) {
  const want = low(name);
  if (!want) return null;
  return known.find(k => low(k.name) === want) || known.find(k => k.names.some(n => low(n) === want)) || null;
}

/** Where a click leads: a character's sheet, a place in the Universe, else the Story graph. @param {Named} k @returns {Where} */
export function doorOf(k) {
  if (k.sheet) return { ask: { page: 'cast', id: k.sheet, tab: 'identity', chapter: null } };
  if (k.place) return { ask: { page: 'world', id: k.place } };
  return { ask: { page: 'graph', name: k.name, chapter: null } };
}

const WORD = /[\p{Lu}\p{Lt}][\p{L}\p{N}_]*/gu, letter = (/** @type {string | undefined} */ c) => !!c && /[\p{L}\p{N}_]/u.test(c);

/** The names by the first word in them that has a capital letter, the longest first. @type {WeakMap<Named[], Map<string, { name: string, before: number, of: Named }[]>>} */
const indexes = new WeakMap();
/** @param {Named[]} known */
function indexOf(known) {
  let index = indexes.get(known);
  if (index) return index;
  index = new Map();
  for (const of of known) for (const name of of.names) {
    const m = [...String(name || '').matchAll(WORD)][0];
    if (!m) continue;
    const list = index.get(m[0]) || [];
    list.push({ name, before: m.index || 0, of });
    index.set(m[0], list);
  }
  for (const list of index.values()) list.sort((a, b) => b.name.length - a.name.length);
  indexes.set(known, index);
  return index;
}

/**
 * A text cut at the names in it, written as the author writes them ("will" is not Will). Each is a door only the first
 * time, so that a paragraph does not turn into a field of links.
 * @param {string} text @param {Named[]} known @returns {(string | { text: string, of: Named })[]}
 */
export function cut(text, known) {
  const out = /** @type {(string | { text: string, of: Named })[]} */ ([]), seen = new Set(), index = indexOf(known);
  let from = 0;
  for (const m of text.matchAll(WORD)) {
    const at = m.index || 0, hit = (index.get(m[0]) || []).find(({ name, before }) => { const a = at - before; return a >= from && text.startsWith(name, a) && !letter(text[a - 1]) && !letter(text[a + name.length]); });
    if (at < from || !hit || seen.has(hit.of)) continue;
    seen.add(hit.of);
    const a = at - hit.before;
    if (a > from) out.push(text.slice(from, a));
    from = a + hit.name.length;
    out.push({ text: text.slice(a, from), of: hit.of });
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}
