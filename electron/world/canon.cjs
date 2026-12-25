// Places that are in the story (Builders M17 item 26, ADR 085). A place the author marks as such becomes a codex entry, so the
// writer knows it when a chapter names it, and a short Markdown page in `Reference Material/World/`, readable in Margin and
// Obsidian. What the author writes themselves, in the codex or below the page's end line, is never replaced.
const fs = require('fs');
const { sha } = require('../storage/atomic.cjs');
const { safeName } = require('../core/novel.cjs');
const { START, END, merge, ours, untouched } = require('../core/vault.cjs');
const { isSexual } = require('../ai/minorGate.cjs');
const W = require('./store.cjs');

const DIR = 'Reference Material/World', MANIFEST = 'inkwright/world-pages.json', CODEX = 'inkwright/codex.json';
const SCALE = /** @type {Record<string, string>} */ ({ universe: 'Universe', plane: 'Plane', galaxy: 'Galaxy', sector: 'Sector', system: 'Star system', body: 'Planet', region: 'Region', settlement: 'Settlement', site: 'Place' });
const one = (/** @type {any} */ t) => String(t ?? '').replace(/\s+/g, ' ').trim();

/** The generated part of a page. Lines with sexual wording stay out: Claude can read these files. @param {any} node @param {any[]} nodes @param {any} lib @param {{ path: any, factions: any[] }} story */
function page(node, nodes, lib, { path, factions }) {
  /** @type {string[]} */
  const up = [];
  for (let n = nodes.find(x => x.id === node.parent); n && up.length < 12; n = nodes.find(x => x.id === n.parent)) up.push(n.name);
  const laws = W.lawsAt(nodes, node.id, lib).laws.map(l => lib.laws.get(l.id)?.name || l.id), inside = nodes.filter(n => n.parent === node.id && n.canon).map(n => n.name);
  const stops = path.stops.filter((/** @type {any} */ s) => s.place === node.id), here = factions.filter(f => f.place === node.id);
  const item = (/** @type {string} */ k, /** @type {string} */ v) => (v ? [`- **${k}:** ${v}`] : []);
  return [START, `# ${one(node.name)}`, '',
    ...item('What it is', one(lib.celestial.get(node.template)?.name || node.kind || SCALE[node.scale] || node.scale)), ...item('Inside', up.map(one).join(', in ')), ...item('In it', inside.map(one).join(', ')),
    ...item('Laws', laws.join(', ')), ...item('Factions', here.map(f => one(f.name)).join(', ')),
    ...stops.flatMap((/** @type {any} */ s) => item(s.from ? (s.to && s.to > s.from ? `Chapters ${s.from} to ${s.to}` : `Chapter ${s.from}`) : 'On the path', one(s.goal) || 'the main character is here')),
    ...(node.notes.trim() ? ['', ...node.notes.trim().split(/\r?\n/)] : []),
    ...(node.hooks?.length ? ['', '## Ideas', ...node.hooks.map((/** @type {any} */ h) => `- **${one(h.title)}:** ${one(h.text)}`)] : []), '', END, ''].filter(l => !isSexual(l)).join('\n');
}

/** The codex entry of a place. A text the author changed there stays theirs. @param {any[]} entries @param {any} node @param {Set<string>} places every place there is */
function entry(entries, node, places) {
  const name = one(node.name), low = (/** @type {any} */ t) => one(t).toLowerCase(), text = node.notes.trim();
  let e = entries.find(x => x.worldId === node.id);
  if (!e) {
    const same = entries.filter(x => low(x.name) === low(name));
    if (same.some(x => !['place', 'lore'].includes(x.kind))) return;   // somebody or something else of that name
    e = same.find(x => !x.sheetId && (!x.worldId || !places.has(x.worldId)));   // two harbours may both be Newport: each has its own entry
    if (e) { e.worldId = node.id; if (!one(e.text)) { e.text = text; e.fromWorld = { name: e.name, text }; } return; }
    let id = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'place';
    while (entries.some(x => x.id === id)) id += '-2';
    entries.push({ id, name, kind: 'place', aliases: [], activation: 'mention', priority: 5, tokenBudget: 300, text, progressions: [], seeded: false, worldId: node.id, fromWorld: { name, text } });
    return;
  }
  if (!e.fromWorld) return;
  if (e.name === e.fromWorld.name) { e.name = name; e.fromWorld.name = name; }
  if (e.text === e.fromWorld.text) { e.text = text; e.fromWorld.text = text; }
}

/** Brings the codex and the pages up to date with the places marked as in the story. @param {any} novel @param {any} lib */
function sync(novel, lib) {
  const { nodes } = W.list(novel), canon = nodes.filter(n => n.canon), before = novel.load(MANIFEST, null)?.files || {};
  if (!canon.length && !Object.keys(before).length) return;
  const entries = novel.load(CODEX, []) || [], old = JSON.stringify(entries);
  const places = new Set(nodes.map(n => n.id));
  for (const n of canon) entry(entries, n, places);
  if (JSON.stringify(entries) !== old) novel.store(CODEX, entries);
  const story = { path: require('./path.cjs').read(novel), factions: require('./factions.cjs').list(novel) };
  /** @type {Record<string, { hash: string, id: string }>} */
  const files = {};
  for (const n of canon) {
    const base = safeName(n.name), free = (/** @type {string} */ r) => !files[r];
    const rel = [`${DIR}/${base}.md`, `${DIR}/${base} (${n.id}).md`].find(free) || `${DIR}/${n.id}.md`, was = Object.keys(before).find(r => before[r].id === n.id && r !== rel);
    const have = novel.exists(rel) ? novel.read(rel) : null, from = have ?? (was && novel.exists(was) && ours(novel.read(was)) ? novel.read(was) : null);   // a renamed place takes its page along
    if (have != null && !ours(have)) continue;   // the author's own file, or a page without its marker lines
    const fresh = page(n, nodes, lib, story), text = from == null ? fresh : merge(from, fresh);
    if (text !== have) novel.writeRaw(rel, text);
    if (was && have == null && from != null && novel.exists(was)) fs.rmSync(novel.abs(was));
    files[rel] = { hash: sha(fresh), id: n.id };
  }
  for (const [rel, f] of Object.entries(before)) if (!files[rel] && novel.exists(rel) && untouched(novel.read(rel), f.hash)) fs.rmSync(novel.abs(rel));   // no longer in the story, and the author never wrote in it
  if (JSON.stringify(files) !== JSON.stringify(before)) novel.store(MANIFEST, { schemaVersion: 1, files });
}

module.exports = { DIR, MANIFEST, sync, page };
