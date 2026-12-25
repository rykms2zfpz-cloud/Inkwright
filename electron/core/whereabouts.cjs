// Who is where (ADR 156): every scene against the people, places and groups of the story. Written scenes are filled from
// their own text; what the author sets by hand wins. Planned scenes come from the outline and are changed there.
const crypto = require('crypto');
const { storyNames } = require('./storyNames.cjs');

const FILE = 'inkwright/whereabouts.json';
const KINDS = ['character', 'place', 'faction'];
const BREAK = /^\s*(\*\s*\*\s*\*|-{3,}|_{3,}|#\s*#\s*#|~{3,}|◇+|⁂)\s*$/;   // as in md.cjs
const WORD = /[\p{Lu}\p{Lt}][\p{L}\p{N}_]*/gu, letter = (/** @type {string | undefined} */ c) => !!c && /[\p{L}\p{N}_]/u.test(c);
const low = (/** @type {unknown} */ s) => String(s || '').trim().toLowerCase();
const err = (/** @type {string} */ m, /** @type {string} */ code) => Object.assign(new Error(m), { code });

/** @typedef {{ sign: string, start: string, named: Record<string, number> }} Scene `sign`: how it begins, to find it again; `start`: its first words */

/** The names by the first capital word in them, the longest first. @param {{ name: string, names: string[] }[]} known */
function index(known) {
  /** @type {Map<string, { word: string, before: number, name: string }[]>} */
  const by = new Map();
  for (const k of known) for (const word of k.names) {
    const m = [...String(word || '').matchAll(WORD)][0];
    if (m) by.set(m[0], [...(by.get(m[0]) || []), { word, before: m.index || 0, name: k.name }]);
  }
  for (const list of by.values()) list.sort((a, b) => b.word.length - a.word.length);
  return by;
}

/** Goes through every name in a text; at one place only the longest counts. @param {string} body @param {ReturnType<typeof index>} by @param {(name: string, at: number, word: string) => void} hit */
function eachName(body, by, hit) {
  let from = 0;
  for (const m of body.matchAll(WORD)) {
    const at = m.index || 0;
    if (at < from) continue;
    const found = (by.get(m[0]) || []).find(({ word, before }) => { const a = at - before; return a >= from && body.startsWith(word, a) && !letter(body[a - 1]) && !letter(body[a + word.length]); });
    if (!found) continue;
    hit(found.name, at - found.before, found.word);
    from = at - found.before + found.word.length;
  }
}

/** The scenes of a chapter, and how often each name stands in them. @param {string} text @param {ReturnType<typeof index>} by @returns {Scene[]} */
function scenesOf(text, by) {
  /** @type {string[][]} */
  const parts = [[]];
  for (const l of require('./md.cjs').visible(text).split('\n')) { if (BREAK.test(l)) parts.push([]); else if (!/^#{1,6}\s/.test(l)) /** @type {string[]} */ (parts.at(-1)).push(l); }
  return parts.map(p => p.join('\n').trim()).filter(Boolean).map(body => {
    /** @type {Record<string, number>} */
    const named = {};
    eachName(body, by, name => { named[name] = (named[name] || 0) + 1; });
    const plain = body.replace(/[*_>#`]/g, '').replace(/\s+/g, ' ').trim();
    return { sign: crypto.createHash('sha256').update(plain.slice(0, 120)).digest('hex').slice(0, 12), start: plain.slice(0, 70).replace(/\s\S*$/, plain.length > 70 ? '…' : '$&'), named };
  });
}

/** What the author set for each scene, matched by how the scene begins, else by its place while the chapter has as many scenes as then. @param {any[]} own @param {Scene[]} scenes */
function match(own, scenes) {
  const out = /** @type {any[]} */ (scenes.map(s => own.find(o => o.sign === s.sign))), used = new Set(out.filter(Boolean));
  for (const o of own) if (!used.has(o) && o.of === scenes.length && !out[o.at]) out[o.at] = o;
  return out;
}

/** @param {any} novel @returns {{ version: 1, chapters: Record<string, any[]> }} */
const load = novel => { const s = novel.load(FILE, null); return { version: 1, chapters: s?.chapters && typeof s.chapters === 'object' ? s.chapters : {} }; };

/**
 * @param {any} novel
 * @returns {{ columns: { name: string, kind: string, scenes: number }[], scenes: { id: string, chapter: number, path: string | null, title: string, n: number, start: string, planned: boolean, in: Record<string, { count: number, set?: boolean }> }[] }}
 */
function table(novel) {
  const known = storyNames(novel).filter(k => KINDS.includes(k.kind)), by = index(known), key = known.map(k => k.names.join('|')).join('\n'), own = load(novel).chapters, paths = novel.chapterPaths();
  const kinds = new Map(known.map(k => [k.name, k.kind])), rows = /** @type {any[]} */ ([]);
  for (const [i, p] of paths.entries()) {
    const scenes = /** @type {Scene[]} */ (novel.once(p, 'whereabouts', key, (/** @type {string} */ t) => scenesOf(t, by))), set = match(own[p] || [], scenes), title = String(p.split('/').pop()).replace(/\.md$/i, '');
    for (const [n, s] of scenes.entries()) {
      /** @type {Record<string, { count: number, set?: boolean }>} */
      const here = Object.fromEntries(Object.entries(s.named).map(([name, count]) => [name, { count }]));
      for (const [name, on] of Object.entries(set[n]?.who || {})) if (kinds.has(name)) here[name] = { count: s.named[name] || 0, set: !!on };
      rows.push({ id: `${p}|${n}`, chapter: i + 1, path: p, title, n: n + 1, start: s.start, planned: false, in: here });
    }
  }
  const find = (/** @type {string} */ name) => known.find(k => k.names.some(x => low(x) === low(name)))?.name;
  for (const c of require('./outline.cjs').load(novel)?.chapters || []) {
    if (c.number <= paths.length) continue;
    for (const [n, s] of (c.scenes || []).entries()) {
      const inPlace = scenesOf(String(s.place || ''), by)[0]?.named || {}, names = [...(s.cast || []).map(find), ...Object.keys(inPlace)].filter(x => !!x);
      rows.push({ id: `${c.number}|${n}`, chapter: c.number, path: null, title: c.title || `Chapter ${c.number}`, n: n + 1, start: s.title || s.summary || 'Scene', planned: true, in: Object.fromEntries(names.map(x => [x, { count: 0, set: true }])) });
    }
  }
  const there = (/** @type {{ count: number, set?: boolean }} */ c) => c.set ?? c.count > 0;
  const columns = [...kinds].map(([name, kind]) => ({ name, kind, scenes: rows.filter(r => r.in[name] && there(r.in[name])).length }));
  return { columns: columns.sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || b.scenes - a.scenes || a.name.localeCompare(b.name)), scenes: rows };
}

/** Says by hand that someone or something is in a scene, or is not. @param {any} novel @param {string} id @param {string} name @param {boolean} on */
function set(novel, id, name, on) {
  const cut = id.lastIndexOf('|'), key = id.slice(0, cut), n = Number(id.slice(cut + 1)), known = storyNames(novel).filter(k => KINDS.includes(k.kind)), who = known.find(k => k.name === name);
  if (!who) throw err('That name is no longer in your story.', 'WHO_GONE');
  if (/^\d+$/.test(key)) return planned(novel, Number(key), n, who, on);
  if (!novel.chapterPaths().includes(key)) throw err('That chapter is no longer there.', 'WHO_GONE');
  const scenes = scenesOf(novel.read(key), index(known)), s = scenes[n];
  if (!s) throw err('That scene has changed. The table is read again.', 'WHO_GONE');
  const data = load(novel), kept = match(data.chapters[key] || [], scenes), mine = { ...(kept[n]?.who || {}), [name]: !!on };
  if (!!s.named[name] === !!on) delete mine[name];   // the text says the same: nothing to remember
  const next = scenes.map((x, i) => ({ sign: x.sign, at: i, of: scenes.length, who: i === n ? mine : kept[i]?.who || {} })).filter(x => Object.keys(x.who).length);
  if (next.length) data.chapters[key] = next; else delete data.chapters[key];
  novel.store(FILE, data);
  return table(novel);
}

/** A planned scene is changed in the outline itself, so every writer follows it. @param {any} novel @param {number} number @param {number} n @param {any} who @param {boolean} on */
function planned(novel, number, n, who, on) {
  const scenes = require('./outline.cjs').load(novel)?.chapters.find((/** @type {any} */ c) => c.number === number)?.scenes, s = scenes?.[n];
  if (!s) throw err('That scene is no longer in the outline.', 'WHO_GONE');
  if (who.kind === 'faction') throw err('A planned scene has people and one place. Write a group into its text in the Story outline.', 'WHO_GROUP');
  const mine = (/** @type {string} */ x) => who.names.some((/** @type {string} */ y) => low(x) === low(y));
  const next = who.kind === 'place' ? { ...s, place: on ? who.name : '' } : { ...s, cast: on ? [...(s.cast || []).filter((/** @type {string} */ x) => !mine(x)), who.name] : (s.cast || []).filter((/** @type {string} */ x) => !mine(x)) };
  require('./outlineScenes.cjs').set(novel, number, scenes.map((/** @type {any} */ x, /** @type {number} */ i) => (i === n ? next : x)));
  return table(novel);
}

module.exports = { FILE, table, set, scenesOf, index, eachName };
