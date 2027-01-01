// Story graph and Obsidian notes (ADR 031). Everything the novel knows about its world, as one graph: chapters, the
// Story Bible cast, roadmap entries (characters, places, items, lore, events, threads), the author's codex entries,
// and how they connect: roadmap links, the chapter each event is in, and which names each chapter mentions.
// `exportNotes` writes the same graph as Markdown notes with [[wikilinks]] into the visible "Story Notes" folder, so
// the novel folder opens as an Obsidian vault and its graph view shows the story. Only the part between the
// Inkwright markers is rewritten; anything the author writes below the end marker is kept.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cx = require('./codex.cjs');
const { safeName, VAULT_DIR } = require('./novel.cjs');

const MANIFEST = 'inkwright/vault.json';
const START = '<!-- inkwright:start · made by Inkwright from your story; write your own notes below the end line -->';
const END = '<!-- inkwright:end -->';
const KIND_DIRS = /** @type {Record<string, string>} */ ({ character: 'Characters', place: 'Places', item: 'Items', lore: 'Lore', event: 'Events', thread: 'Threads', faction: 'Factions' });
const LINK_WORDS = /** @type {Record<string, string>} */ ({ involves: 'involves', at: 'takes place at', plants: 'plants', paysOff: 'pays off', causes: 'leads to', before: 'comes before', in: 'in chapter', mentions: 'mentions' });
const SHOWN = ['age', 'look', 'role', 'voice', 'personality'];

const key = (/** @type {string} */ s) => String(s || '').normalize('NFKC').trim().toLowerCase();
const slug = (/** @type {string} */ s) => key(s).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'x';
const sha = (/** @type {string} */ s) => crypto.createHash('sha256').update(s).digest('hex');

/**
 * @typedef {{ id: string, kind: string, title: string, aliases: string[], summary: string, fields: Record<string, string>, file?: string, image?: string, chapter?: string, words?: number }} GNode
 * @typedef {{ from: string, to: string, kind: string, weight: number, type?: string, word?: string, back?: string, fromChapter?: number, untilChapter?: number }} GLink
 */

/** The whole story as nodes and links. Reads only. @param {any} novel @returns {{ nodes: GNode[], links: GLink[] }} */
function graph(novel) {
  const setup = novel.load('setup.json', null) || {};
  const map = novel.load('roadmap.json', null) || {};
  /** @type {Map<string, GNode>} */ const nodes = new Map();
  /** @type {Map<string, string>} */ const byName = new Map();   // lower-case name or alias → node id
  /** @type {GLink[]} */ const links = [];
  const add = (/** @type {GNode} */ n) => {
    nodes.set(n.id, n);
    for (const a of [n.title, ...n.aliases]) if (key(a) && !byName.has(key(a))) byName.set(key(a), n.id);
    return n;
  };
  const link = (/** @type {string} */ from, /** @type {string} */ to, /** @type {string} */ kind, weight = 1) => {
    if (from && to && from !== to && nodes.has(from) && nodes.has(to) && !links.some(l => l.from === from && l.to === to && l.kind === kind)) links.push({ from, to, kind, weight });
  };

  const chapters = novel.chapters();
  for (const c of chapters) add({ id: `chapter:${c.path}`, kind: 'chapter', title: c.name, aliases: [], summary: '', fields: {}, file: c.path });

  // Story Bible people (with their fields)
  for (const list of ['characters', 'cast', 'antagonists']) {
    for (const e of setup.lists?.[list] || []) {
      if (!e?.name || byName.has(key(e.name))) continue;
      const fields = Object.fromEntries(Object.entries(e.fields || {}).filter(([k, v]) => SHOWN.includes(k) && String(v).trim()).map(([k, v]) => [k, String(v)]));
      add({ id: `character:${slug(e.name)}`, kind: 'character', title: e.name, aliases: [], summary: String(e.fields?.summary || e.fields?.notes || ''), fields });
    }
  }
  // Roadmap entries (accepted only); a character already in the Bible gets the roadmap's summary and aliases
  /** @type {Map<string, string>} */ const roadmapId = new Map();
  for (const n of map.nodes || []) {
    if (!n?.title || n.proposed || !KIND_DIRS[n.kind]) continue;
    const have = byName.get(key(n.title));
    const existing = have && nodes.get(have);
    if (existing && existing.kind === n.kind) {
      existing.summary = existing.summary || String(n.summary || '');
      existing.aliases = [...new Set([...existing.aliases, ...(n.aliases || [])])];
      for (const a of n.aliases || []) if (!byName.has(key(a))) byName.set(key(a), existing.id);
      roadmapId.set(n.id, existing.id);
      continue;
    }
    const g = add({ id: `${n.kind}:${slug(n.title)}${nodes.has(`${n.kind}:${slug(n.title)}`) ? `-${slug(n.id)}` : ''}`, kind: n.kind, title: n.title, aliases: n.aliases || [], summary: String(n.summary || ''), fields: {}, chapter: n.chapter || undefined });
    roadmapId.set(n.id, g.id);
  }
  // The author's own codex entries (ADR 014)
  for (const e of novel.load(cx.STORE, []) || []) {
    if (!e?.name || e.seeded) continue;
    const have = byName.get(key(e.name));
    if (have) { const g = /** @type {GNode} */ (nodes.get(have)); g.summary = g.summary || String(e.text || ''); continue; }
    const kind = KIND_DIRS[e.kind] ? e.kind : 'lore';
    add({ id: `${kind}:${slug(e.name)}`, kind, title: e.name, aliases: e.aliases || [], summary: String(e.text || ''), fields: {} });
  }
  addPeople(novel, { nodes, byName, links, add });
  // Reference pictures of characters
  for (const g of nodes.values()) {
    if (g.kind !== 'character') continue;
    const ref = `Art/Characters/${safeName(g.title)}/ref.png`;
    if (novel.exists(ref)) g.image = ref;
  }

  // Links: roadmap, event → chapter, chapter → names it mentions
  for (const l of map.links || []) if (!l.proposed) link(roadmapId.get(l.from) || '', roadmapId.get(l.to) || '', l.kind || 'link');
  for (const g of nodes.values()) if (g.chapter) link(g.id, `chapter:${g.chapter}`, 'in');
  const named = [...nodes.values()].filter(g => ['character', 'place', 'item', 'lore', 'faction'].includes(g.kind));
  const ac = cx.automaton(named.flatMap(g => [g.title, ...g.aliases].filter(a => String(a).trim().length > 1).map(a => /** @type {[string, string]} */ ([a, g.id]))));
  const who = named.map(g => [g.id, g.title, ...g.aliases].join('|')).join('\n');
  /** How long a chapter is and how often it names each of them. @param {string} text */
  const count = text => {
    /** @type {[string, number][]} */
    const found = [];
    // the fast scan finds who is there; the count is redone without overlaps ("Mara Venn" is one mention, not also "Mara")
    for (const id of cx.scan(ac, text).keys()) {
      const g = /** @type {GNode} */ (nodes.get(id));
      const names = [g.title, ...g.aliases].filter(a => String(a).trim().length > 1).sort((a, b) => b.length - a.length).map(a => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      const n = (text.match(new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.join('|')})(?![\\p{L}\\p{N}])`, 'giu')) || []).length;
      if (n) found.push([id, n]);
    }
    return { words: (text.match(/\S+/g) || []).length, found };
  };
  for (const c of chapters) {
    let r;
    try { r = novel.once(c.path, 'graph', who, count); } catch { continue; }   // a chapter that can't be read right now adds no links
    /** @type {GNode} */ (nodes.get(`chapter:${c.path}`)).words = r.words;
    for (const [id, n] of r.found) link(`chapter:${c.path}`, id, 'mentions', n);
  }
  return { nodes: [...nodes.values()], links };
}

/**
 * The character sheets, the factions, and how they stand with each other and from which chapter on (ADR 083). A name
 * that is on the map already stays one point. Drafts are left out. @param {any} novel
 * @param {{ nodes: Map<string, GNode>, byName: Map<string, string>, links: GLink[], add: (n: GNode) => GNode }} g
 */
function addPeople(novel, { nodes, byName, links, add }) {
  const cast = require('../builders/sheets.cjs').list(novel).filter((/** @type {any} */ s) => !s.draft && s.name), factions = require('../world/factions.cjs').list(novel);
  if (!cast.length && !factions.length) return;
  const lib = library();
  /** @param {any} x @param {string} kind @param {string[]} aliases @param {string} summary @param {Record<string, string>} fields */
  const point = (x, kind, aliases, summary, fields) => {
    const have = nodes.get([x.name, ...aliases].map(a => byName.get(key(a)) || '').find(Boolean) || '');
    if (have && (have.kind === kind || (kind === 'faction' && have.kind === 'lore'))) {
      have.kind = kind; have.summary ||= summary; have.fields = { ...have.fields, ...fields };
      have.aliases = [...new Set([...have.aliases, ...aliases])].filter(a => key(a) !== key(have.title));
      for (const a of [x.name, ...aliases]) if (key(a) && !byName.has(key(a))) byName.set(key(a), have.id);
      return have.id;
    }
    const id = `${kind}:${slug(x.name)}`;
    return add({ id: nodes.has(id) ? `${id}-${x.id}` : id, kind, title: x.name, aliases, summary, fields }).id;
  };
  const people = new Map(cast.map((/** @type {any} */ s) => [s.id, point(s, 'character', s.aliases || [], '', s.role ? { role: String(s.role) } : {})]));
  const groups = new Map(factions.map(f => [f.id, point(f, 'faction', [], f.notes, Object.fromEntries([['kind', lib.polities.get(f.kind)?.name || lib.organizations.get(f.kind)?.name || ''], ['seat', f.seat]].filter(([, v]) => v)))]));
  const tie = (/** @type {string | undefined} */ from, /** @type {string | undefined} */ to, /** @type {any} */ r, /** @type {string} */ type, kind = 'relation') => {
    if (!from || !to || from === to) return;
    const t = lib.relations.get(type), name = (t?.name || type).toLowerCase(), back = lib.relations.get(t?.opposite)?.name.toLowerCase();
    links.push({ from, to, kind, weight: 1, type, word: r.role || name, ...(back && MIRROR.includes(type) ? { back } : {}), ...(r.fromChapter ? { fromChapter: r.fromChapter } : {}), ...(r.untilChapter ? { untilChapter: r.untilChapter } : {}) });
  };
  for (const s of cast) for (const r of s.relations || []) tie(people.get(s.id), people.get(r.to), r, r.type);
  for (const f of factions) {
    for (const m of f.members) tie(people.get(m.who), groups.get(f.id), m, 'member', 'member');
    for (const r of f.relations) tie(groups.get(f.id), groups.get(r.to), r, r.type);
  }
}
/** Relations whose other side has another name (mentor and student), so a line can be read from both ends. */
const MIRROR = ['vassal', 'overlord', 'parent', 'child', 'mentor', 'student', 'master', 'servant', 'creator', 'creation'];
/** @type {any} */
let lib;
const library = () => (lib ??= require('../builders/templates.cjs').loadAll());

/** What a line says, from one of its ends. @param {GLink} l @param {boolean} out @param {string} other the other end, as text */
function sentence(l, out, other) {
  const when = l.fromChapter && l.untilChapter ? ` (chapters ${l.fromChapter} to ${l.untilChapter})` : l.fromChapter ? ` (from chapter ${l.fromChapter})` : l.untilChapter ? ` (until chapter ${l.untilChapter})` : '';
  if (l.kind === 'member') return out ? `${l.word === 'member of' ? 'member of' : `${l.word}:`} ${other}${when}` : `${other}: ${l.word === 'member of' ? 'member' : l.word}${when}`;
  if (l.kind === 'relation') return `${out ? l.word : l.back || l.word}: ${other}${when}`;
  const word = LINK_WORDS[l.kind] || l.kind;
  return out ? `${word} ${other}` : `${other} ${word} this`;
}

/** Where a node's note lives (chapters are the chapter files themselves). @param {GNode} g */
function notePath(g) {
  if (g.kind === 'chapter') return /** @type {string} */ (g.file);
  return `${VAULT_DIR}/${KIND_DIRS[g.kind]}/${safeName(g.title)}.md`;
}
/** An Obsidian wikilink to a node. @param {GNode} g */
function wiki(g) { return `[[${notePath(g).replace(/\.md$/i, '')}|${g.title.replace(/[[\]|]/g, '')}]]`; }
/** YAML string. @param {string} s */
const y = s => JSON.stringify(String(s));

/** The generated part of one note. @param {GNode} g @param {{ nodes: GNode[], links: GLink[] }} gr */
function noteBody(g, gr) {
  const by = new Map(gr.nodes.map(n => [n.id, n]));
  const out = [START, `# ${g.title}`, ''];
  if (g.image) out.push(`![[${g.image}|260]]`, '');
  const facts = Object.entries(g.fields).map(([k, v]) => `**${k.charAt(0).toUpperCase()}${k.slice(1)}:** ${v.replace(/\s+/g, ' ')}`);
  if (g.aliases.length) facts.unshift(`**Also called:** ${g.aliases.join(', ')}`);
  if (facts.length) out.push(...facts.map(f => `- ${f}`), '');
  if (g.summary.trim()) out.push(g.summary.trim(), '');
  const chapters = gr.links.filter(l => l.kind === 'mentions' && l.to === g.id).map(l => ({ c: /** @type {GNode} */ (by.get(l.from)), n: l.weight }));
  if (chapters.length) out.push('## Appears in', ...chapters.map(({ c, n }) => `- ${wiki(c)} (${n} ${n === 1 ? 'mention' : 'mentions'})`), '');
  const rel = gr.links.filter(l => l.kind !== 'mentions' && (l.from === g.id || l.to === g.id));
  if (rel.length) {
    out.push('## Connections');
    for (const l of rel) {
      const other = /** @type {GNode} */ (by.get(l.from === g.id ? l.to : l.from));
      out.push(`- ${sentence(l, l.from === g.id, wiki(other))}`);
    }
    out.push('');
  }
  out.push(END);
  const front = ['---', `type: ${g.kind}`, g.aliases.length ? `aliases: [${g.aliases.map(y).join(', ')}]` : '', `tags: [${y(`inkwright/${g.kind}`)}]`, '---'].filter(Boolean);
  return `${front.join('\n')}\n${out.join('\n')}\n`;
}

/** The index note: every part of the story, grouped. @param {string} title @param {{ nodes: GNode[] }} gr */
function indexBody(title, gr) {
  const out = ['---', 'tags: ["inkwright/index"]', '---', START, `# ${title}`, '', 'Everything Inkwright knows about this story. Open the graph view (Ctrl+G) to see how it connects.', ''];
  for (const [kind, label] of [['chapter', 'Chapters'], ...Object.entries(KIND_DIRS)]) {
    const list = gr.nodes.filter(n => n.kind === kind);
    if (list.length) out.push(`## ${label}`, ...list.map(n => `- ${wiki(n)}`), '');
  }
  out.push(END);
  return `${out.join('\n')}\n`;
}

/** Whether a note still has both marker lines, so its generated part can be told from the author's. @param {string} text */
const ours = text => text.includes(START) && text.indexOf(END) > text.indexOf(START);
/** Whether the author never wrote in a note. The end line is checked too: older versions noted the hash with the author's words in it. @param {string} text @param {string} hash of the generated note */
const untouched = (text, hash) => ours(text) && !text.slice(text.indexOf(END) + END.length).trim() && sha(text) === hash;

/** Replaces the generated part of a note and keeps the author's own text after it. @param {string} old @param {string} fresh */
function merge(old, fresh) {
  const i = old.indexOf(END);
  if (i < 0 || !old.includes(START)) return fresh;   // not one of ours any more (or never was): the caller decides
  const own = old.slice(i + END.length).replace(/^\r?\n/, '');
  return own.trim() ? `${fresh.replace(/\n$/, '')}\n${own}` : fresh;
}

// Obsidian graph colours per kind (only written when the folder has no Obsidian settings yet)
const COLORS = /** @type {Record<string, number>} */ ({ chapter: 0x9b4724, character: 0x3a6ea5, place: 0x5b8c4a, event: 0xb8902f, thread: 0x8a4fa3, item: 0x2f8f8a, lore: 0x6b6f78, faction: 0xb04a5a });
function obsidianGraph() {
  return { colorGroups: Object.entries(COLORS).map(([kind, rgb]) => ({ query: kind === 'chapter' ? '-path:"Story Notes" -tag:#inkwright' : `tag:#inkwright/${kind}`, color: { a: 1, rgb } })),
    showTags: false, showAttachments: false, hideUnresolved: true, showOrphans: true, showArrow: false, nodeSizeMultiplier: 1.2, lineSizeMultiplier: 1 };
}

/**
 * Writes the graph as notes in "Story Notes/". Notes Inkwright made before and that are now gone from the story are
 * deleted only if the author never wrote in them; otherwise they stay. Returns what changed.
 * @param {any} novel
 */
function exportNotes(novel) {
  const gr = graph(novel);
  const before = novel.load(MANIFEST, { files: {} }) || { files: {} };
  /** @type {Record<string, string>} */ const files = {};
  let written = 0;
  const put = (/** @type {string} */ rel, /** @type {string} */ fresh) => {
    const old = novel.exists(rel) ? novel.read(rel) : null;
    if (old != null && !ours(old)) return;   // the author's own file, or a note without its marker lines: never touched
    const text = old == null ? fresh : merge(old, fresh);
    if (text !== old) { novel.writeRaw(rel, text); written++; }
    files[rel] = sha(fresh);
  };
  put(`${VAULT_DIR}/${safeName(novel.title())}.md`, indexBody(novel.title(), gr));
  for (const g of gr.nodes) if (g.kind !== 'chapter') put(notePath(g), noteBody(g, gr));
  let removed = 0, kept = 0;
  for (const [rel, hash] of Object.entries(before.files || {})) {
    if (files[rel] || !novel.exists(rel)) continue;
    if (untouched(novel.read(rel), hash)) { fs.rmSync(novel.abs(rel)); removed++; } else kept++;
  }
  const cfg = path.join(novel.root, '.obsidian');
  if (!fs.existsSync(cfg)) { fs.mkdirSync(cfg); fs.writeFileSync(path.join(cfg, 'graph.json'), JSON.stringify(obsidianGraph(), null, 2)); }
  novel.store(MANIFEST, { version: 1, exported: new Date(), files });
  return { notes: Object.keys(files).length, written, removed, kept, folder: VAULT_DIR };
}

module.exports = { graph, exportNotes, noteBody, merge, ours, untouched, notePath, MANIFEST, START, END };
