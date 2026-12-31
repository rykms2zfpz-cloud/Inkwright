// The idea libraries of the story setup (ADR 122): resources/story-library/*.txt. Plain lines a person can read and add to:
// "# family | title | arcs", "## part", then one idea per line, "title | text | tags". Everything is checked when it loads.
// The renderer gets it as data and picks from it (src/suggest.js); no AI is needed.
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '..', '..', 'resources', 'story-library');
/** @typedef {{ id: string, title: string, text: string, tags: string[], lean?: string[], phase?: number }} Idea */
/** @typedef {{ id: string, title: string, arcs: string[], parts: Record<string, Idea[]> }} Family */
const ARC_PARTS = ['places', 'questions', 'events', 'foes', 'climaxes', 'bonds', 'gains', 'hooks'];
const CAST_PARTS = ['roles', 'looks', 'ways', 'wants', 'secrets', 'skills', 'voices', 'ties', 'paths', 'ages', 'names'];
const LADDER_PARTS = ['namings', 'feats', 'signs', 'costs', 'shares'];
const TRAITS = ['warm', 'kind', 'trust', 'bold'];
const STYLES = ['body', 'magic', 'mind', 'craft', 'beast', 'tech'];

const slug = (/** @type {string} */ t) => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const cells = (/** @type {string} */ l) => l.split('|').map(x => x.trim());
const words = (/** @type {string | undefined} */ t) => String(t || '').split(/\s+/).filter(Boolean);
const names = (/** @type {string} */ l) => l.split(',').map(x => x.trim()).filter(Boolean);

/** Lines of a file with their number; empty ones are left out. @param {string} dir @param {string} file */
const read = (dir, file) => fs.readFileSync(path.join(dir, file), 'utf8').split(/\r?\n/).map((text, i) => ({ text: text.trim(), at: `${file}:${i + 1}` })).filter(l => l.text);

/** @type {any} */ let shipped = null;
/**
 * @param {string} [dir]
 * @returns {{ families: Family[], cast: { parts: Record<string, any[]>, names: { id: string, label: string, tags: string[], first: string[], last: string[] }[] }, ladder: Record<string, any[]>, character: { ways: any[], causes: any[], turns: any[], beats: any[] } }}
 */
function load(dir = DIR) {
  if (dir === DIR && shipped) return shipped;
  /** @type {string[]} */ const bad = [];
  /** @type {Family[]} */ const families = [];
  for (const f of fs.readdirSync(dir).filter(x => /^arcs.*\.txt$/.test(x)).sort()) {
    let part = '';
    /** @type {Family | undefined} */ let fam;
    for (const { text, at } of read(dir, f)) {
      if (text.startsWith('## ')) { part = text.slice(3).trim(); if (!ARC_PARTS.includes(part)) bad.push(`${at}: there is no part "${part}"`); continue; }
      if (text.startsWith('# ')) { const [id = '', title = '', arcs = ''] = cells(text.slice(2)); fam = families.find(x => x.id === id); if (!fam) { fam = { id, title, arcs: words(arcs), parts: {} }; families.push(fam); } part = ''; continue; }   // a later file adds to a family
      if (!fam || !part) { bad.push(`${at}: this line belongs to nothing`); continue; }
      const c = cells(text), phase = part === 'events' ? Number(c.shift()) : undefined;
      if (part === 'events' && !(Number(phase) >= 1 && Number(phase) <= 5)) bad.push(`${at}: an event starts with a number from 1 to 5`);
      const [title = '', more = '', tags] = c, id = `${fam.id}.${part}.${slug(title)}`;
      if (!title || title.length > 200 || c.length > 3) bad.push(`${at}: "${text.slice(0, 60)}" is not "title | text | tags"`);
      const list = (fam.parts[part] ||= []);
      if (list.some(x => x.id === id)) bad.push(`${at}: "${title}" is there twice`);
      const all = words(tags), lean = all.filter(t => t.startsWith('~')).map(t => t.slice(1));
      list.push({ id, title, text: more, tags: all.filter(t => !t.startsWith('~')), ...(lean.length ? { lean } : {}), ...(phase ? { phase } : {}) });
    }
  }

  const cast = { parts: /** @type {Record<string, any[]>} */ ({}), names: /** @type {any[]} */ ([]) };
  let part = '';
  for (const { text, at } of read(dir, 'cast.txt')) {
    if (text.startsWith('## ')) { const [id = '', label = '', tags = ''] = cells(text.slice(3)); cast.names.push({ id, label, tags: words(tags), first: [], last: [] }); continue; }
    if (text.startsWith('# ')) { part = text.slice(2).trim(); if (!CAST_PARTS.includes(part)) bad.push(`${at}: there is no part "${part}"`); continue; }
    if (part === 'names') { const set = cast.names[cast.names.length - 1]; if (!set) bad.push(`${at}: names need a "## set" first`); else if (!set.first.length) set.first = names(text); else set.last = names(text); continue; }
    const c = cells(text), list = (cast.parts[part] ||= []);
    if (part === 'roles') {
      const [id = '', title = '', about = '', kind = '', tags = ''] = c, k = words(kind);
      if (!['ally', 'foe', 'other'].includes(k[0] || '') || !about) bad.push(`${at}: a role is "id | title | text | ally, foe or other | tags"`);
      if (list.some(x => x.id === id)) bad.push(`${at}: the role "${id}" is there twice`);
      list.push({ id, title, text: about, side: k[0], important: k.includes('important'), tags: words(tags) });
    } else if (part === 'ages') list.push({ id: c[0], title: c[1], text: '', tags: words(c[2]) });
    else {
      const id = `${part}.${slug(c[0] || '')}`;
      if (!c[0] || c.length > 3 || list.some(x => x.id === id)) bad.push(`${at}: "${text.slice(0, 60)}" is not usable, or there twice`);
      list.push({ id, title: c[0], text: c[1] || '', tags: words(c[2]) });
    }
  }
  for (const n of cast.names) if (n.first.length < 15 || n.last.length < 15) bad.push(`cast.txt: the names "${n.id}" need at least 15 first names and 15 family names`);

  /** @type {Record<string, any[]>} */ const ladder = {};
  for (const { text, at } of read(dir, 'ladder.txt')) {
    if (text.startsWith('# ')) { part = text.slice(2).trim(); if (!LADDER_PARTS.includes(part)) bad.push(`${at}: there is no part "${part}"`); ladder[part] = []; continue; }
    const c = cells(text), list = ladder[part];
    if (!list) { bad.push(`${at}: this line belongs to nothing`); continue; }
    if (part === 'namings') { const tiers = names(c[1] || ''); if (tiers.length < 6 || new Set(tiers).size !== tiers.length) bad.push(`${at}: "${c[0]}" needs at least six different names`); list.push({ id: slug(c[0] || ''), title: c[0], tiers, tags: words(c[2]) }); }
    else if (part === 'feats') { const level = Number(c[0]); if (!(level >= 1 && level <= 12) || !STYLES.includes(c[1] || '') || !c[2]) bad.push(`${at}: a feat is "1 to 12 | ${STYLES.join(', ')} | text"`); list.push({ level, style: c[1], text: c[2] }); }
    else {
      const all = words(c[2]), lean = all.filter(t => t.startsWith('~')).map(t => t.slice(1));
      list.push({ id: `${part}.${slug(c[0] || '')}`, title: c[0], text: c[1] || '', tags: all.filter(t => !t.startsWith('~')), ...(lean.length ? { lean } : {}) });
    }
  }
  if (ladder.shares?.length !== 12) bad.push('ladder.txt: there must be 12 lines on how many people get that far');

  // how people are, as four simple values, and what changes them (F3, ADR 174)
  const character = { ways: /** @type {any[]} */ ([]), causes: /** @type {any[]} */ ([]), turns: /** @type {any[]} */ ([]), beats: /** @type {any[]} */ ([]) };   // turns: what a card about the hero's end means; beats: how two people in a love story move, from meeting (1) to the end (5)
  part = '';
  for (const { text, at } of read(dir, 'character.txt')) {
    if (text.startsWith('# ')) { part = text.slice(2).trim(); if (!(part in character)) bad.push(`${at}: there is no part "${part}"`); continue; }
    if (part === 'beats') {
      const [phase = '', title = '', more = ''] = cells(text), id = `beats.${slug(title)}`;
      if (!(Number(phase) >= 1 && Number(phase) <= 5) || !title || character.beats.some(x => x.id === id)) bad.push(`${at}: a beat is "1 to 5 | title | text |", and there once`);
      character.beats.push({ id, title, text: more, tags: [], phase: Number(phase) });
      continue;
    }
    const [title = '', more = '', last = ''] = cells(text), list = character[/** @type {'ways'} */ (part)] || [], id = `${part}.${slug(title)}`;
    if (!title || cells(text).length !== 3 || list.some(x => x.id === id)) bad.push(`${at}: "${text.slice(0, 60)}" is not "title | text | …", or there twice`);
    if (part === 'causes') { list.push({ id, title, text: more, tags: words(last) }); continue; }
    const traits = Object.fromEntries(names(last).map(x => { const [k = '', v] = words(x); return [k, Number(v)]; }));
    if (!Object.keys(traits).length || Object.entries(traits).some(([k, v]) => !TRAITS.includes(k) || ![-2, -1, 1, 2].includes(v))) bad.push(`${at}: the values are ${TRAITS.join(', ')}, each from -2 to 2`);
    list.push({ id, title, text: more, tags: [], traits });
  }

  if (bad.length) throw new Error(`The idea libraries have ${bad.length} problem(s):\n- ${bad.join('\n- ')}`);
  const out = { families, cast, ladder, character };
  if (dir === DIR) shipped = out;
  return out;
}

module.exports = { DIR, ARC_PARTS, STYLES, load };
