// "Export to Story Bible" (Builders M14b, ADR 076): what the author decided in the Cast and the Power system goes into
// `Story Bible.md`, under the numbered headings of today's template (the author's choice, 22 Dec). Each character, and
// the power system, races and skills, is one block under a `###` heading. A block is merged line by line (ADR 043)
// against its last export, so the author's own lines stay; every changed line can be refused in the review.
// No AI. Nothing is written before the author confirms.
const { sha } = require('../storage/atomic.cjs');
const { merge3 } = require('../core/merge3.cjs');
const { isSexual } = require('../ai/minorGate.cjs');
const sheets = require('./sheets.cjs');
const powers = require('./powers.cjs');
const skills = require('./skills.cjs');
const { bibleSeeds } = require('./psych.cjs');
const { GAP, RESTING, marksOf, facts: factsOf } = require('../core/canon.cjs');
const sections = require('./bibleSections.cjs');

const FILE = 'Story Bible.md';
const BASE = 'inkwright/builder-base/story-bible.json';
/** The template's sections the builders write to; the pattern finds them in a Story Bible without numbers. */
const SECTIONS = /** @type {Record<number, { heading: string, like: RegExp }>} */ ({
  2: { heading: '## 2. World rules', like: /^world( rules)?$|^worldbuilding$/i },
  3: { heading: '## 3. Characters — main cast', like: /^(main )?(characters?|cast)$|^characters?\b.*\bmain\b/i },
  7: { heading: '## 7. Factions & organisations', like: /^factions?\b/i },
  8: { heading: '## 8. Timeline', like: /^timeline$/i },
  17: { heading: '## 17. Genre and trope notes', like: /^genre\b.*\bnotes$/i },   // not in the template: only a module adds it (ADR 171)
});

/** The kind of its steps in History: not 'edit', which counts as words written today. */
const KIND = 'builders';

const err = (/** @type {string} */ m, code = 'BIBLE') => Object.assign(new Error(m), { code });
const one = (/** @type {any} */ t) => String(t ?? '').replace(/\s+/g, ' ').trim();
const stop = (/** @type {string} */ t) => (t && !/[.!?…:]$/.test(t) ? `${t}.` : t);
/** Sentences joined into one line; empty ones are left out. @param {any[]} parts */
const say = (...parts) => parts.map(p => stop(one(p || ''))).filter(Boolean).join(' ');
const item = (/** @type {string} */ label, /** @type {string} */ text) => (text ? [`- **${one(label)}:** ${text}`] : []);
const list = (/** @type {any[]} */ xs) => xs.map(x => one(x || '')).filter(Boolean).join(', ');

/** Gaps (ADR 077): what the builders can't know, under the labels of the template, so an answer reads like any other line. */
const TO_FILL = /** @type {Record<string, [string, string]>} */ ({
  want: ['Want (conscious goal)', 'what are they after, and know it?'],
  need: ['Need', 'what do they really have to learn or get?'],
  wound: ['Wound / lie they believe', 'what happened to them, and what false idea did it leave?'],
  power: ['What makes it yours', 'what does this system have that no other story has?'],
});
const gapLine = (/** @type {string} */ k) => `- **To fill:** ${(TO_FILL[k] || []).join(': ')}`;

/** @typedef {{ key: string, section: number, title: string, lines: string[] }} Block */

/** @param {any} system @returns {string[]} */
function powerLines(system) {
  const name = new Map(system.affinities.map((/** @type {any} */ a) => [a.id, a.name || a.id]));
  return [
    ...item('Name', one(system.name)), ...item('In short', say(system.summary)),
    ...system.energy.flatMap((/** @type {any} */ e) => item(`Energy, ${e.name || e.id}`, say(e.description, e.sources.length && `Comes from: ${list(e.sources)}`, e.storage && `Stored: ${e.storage}`, e.regeneration && `Comes back: ${e.regeneration}`))),
    ...system.ranks.flatMap((/** @type {any} */ r, /** @type {number} */ i) => item(`Rank ${i + 1}, ${r.name || r.id}`, say(r.description, r.threshold && `Reached by: ${r.threshold}`, r.powerScale && `Power: ${r.powerScale}`) || '—')),
    ...system.affinities.flatMap((/** @type {any} */ a) => item(`Affinity, ${a.name || a.id}`, say(a.description, a.opposes.length && `Opposed to: ${list(a.opposes.map((/** @type {string} */ x) => name.get(x)))}`,
      ...a.combines.map((/** @type {any} */ c) => c.result && `With ${name.get(c.with)}: ${c.result}`)) || '—')),
    ...system.rules.flatMap((/** @type {any} */ r) => item(r.kind === 'soft' ? 'Usually' : 'Always', say(r.text))),
    ...system.costs.flatMap((/** @type {string} */ c) => item('Cost', say(c))),
    ...item('Getting stronger', say(system.growth.method)), ...item('What holds people back', list(system.growth.bottlenecks)), ...item('What speeds it up', list(system.growth.accelerators)),
    ...(system.from.length ? [gapLine('power')] : []),
  ];
}

const during = (/** @type {any} */ k) => (k.fromChapter && k.untilChapter ? `chapters ${k.fromChapter} to ${k.untilChapter}` : k.fromChapter ? `from chapter ${k.fromChapter}` : k.untilChapter ? `until chapter ${k.untilChapter}` : '');

/** @param {any} s the sheet @param {any} lib @param {any} known the novel's skill library @param {Map<string, string>} names @returns {string[]} */
function characterLines(s, lib, known, names) {
  const trait = (/** @type {string} */ id) => lib.traits.get(id)?.name || id;
  const skill = (/** @type {any} */ k) => { const extra = list([k.status !== 'known' && k.status, during(k)]); return `${known.skills.find((/** @type {any} */ x) => x.id === k.skill)?.name || k.skill}${extra ? ` (${extra})` : ''}`; };
  const rank = s.rank && (known.ranks.find((/** @type {any} */ r) => r.id === s.rank)?.name || (known.ranks.length ? '' : s.rank));
  const affinities = list(s.affinities.map((/** @type {string} */ id) => known.affinities.find((/** @type {any} */ a) => a.id === id)?.name || (known.affinities.length ? '' : id)));   // one the author removed is left out
  const race = list(s.ancestry.map((/** @type {any} */ a) => `${lib.races.get(a.race)?.name || a.race}${s.ancestry.length > 1 ? ` ${Math.round(a.share * 100)}%` : ''}`));
  return [
    ...item('Role in story', one(s.role)), ...item('Age / birthday', s.age != null ? String(s.age) : ''),
    ...item('Race', list([race, ...s.overlays.map((/** @type {string} */ o) => lib.overlays.get(o)?.name || o)])),
    ...item('Appearance', one(sheets.appearance(s, lib))),
    ...item('Traits', list(s.traits.map(trait))), ...item('Handicaps', list(s.handicaps.map(trait))),
    ...item('Skills / power level', say(rank && `Rank: ${rank}`, affinities && `Affinities: ${affinities}`,
      s.skills.length && `Skills: ${list(s.skills.map(skill))}`)),
    ...item('Relationships', list(s.relations.filter((/** @type {any} */ r) => names.has(r.to)).map((/** @type {any} */ r) => `${names.get(r.to)} (${list([lib.relations.get(r.type)?.name || r.type, r.fromChapter && `from chapter ${r.fromChapter}`])})`))),
    ...['want', 'need', 'wound'].filter(k => !(/** @type {Record<string, string>} */ (bibleSeeds(s, lib))[k])).map(gapLine),   // not what the Psychology tab already says
  ];
}

const sheetsOf = (/** @type {any} */ novel) => sheets.list(novel).filter(s => Array.isArray(s.skills) && Array.isArray(s.ancestry) && Array.isArray(s.relations) && Array.isArray(s.overlays));
/** Everyone the Story Bible or the cast knows, and who of them is the hero. @param {any} novel @param {string} text the Story Bible @param {any[]} [all] the sheets */
function peopleOf(novel, text, all = sheetsOf(novel)) {
  /** @type {import('./bibleSections.cjs').Person[]} */
  const people = [...all.filter(s => !s.draft).map(s => ({ id: s.id, name: one(s.name), role: one(s.role) })), ...unlisted(text, all.map(s => one(s.name)))];
  return { people, hero: sections.heroOf(novel, people) };
}

/**
 * What the builders know now, as blocks. Lines with sexual wording are left out and counted, because the Story Bible is
 * read by Claude. Drafts (imported, not yet checked by the author) are not exported.
 * `text`: the Story Bible as it is, for people who have no sheet. `noHero`: a module asks about the hero, and nobody says who that is.
 * @param {any} novel @param {any} lib @param {string} [text] @returns {{ blocks: Block[], left: string[], drafts: string[], problem: string | null, noHero: boolean }}
 */
function render(novel, lib, text = '') {
  const { system, problem } = powers.get(novel), known = skills.library(novel, lib);
  const all = sheetsOf(novel);
  const cast = all.filter(s => !s.draft), names = new Map(cast.map(s => [s.id, one(s.name)]));
  const used = (/** @type {(s: any) => string[]} */ f) => [...new Set(cast.flatMap(f))];
  /** @type {Block[]} */
  const blocks = [];
  const add = (/** @type {string} */ key, /** @type {number} */ section, /** @type {string} */ title, /** @type {string[]} */ lines) => { if (lines.length) blocks.push({ key, section, title: one(title), lines }); };
  if (system) add('powers', 2, 'Power system', powerLines(system));
  add('races', 2, 'Races and peoples', [
    ...used(s => s.ancestry.map((/** @type {any} */ a) => a.race)).map(id => lib.races.get(id)).filter(Boolean)
      .flatMap(r => item(r.name, say(r.description, r.lifespan?.typical && `Lives to about ${r.lifespan.typical} years`, r.society))),
    ...used(s => s.overlays).map(id => lib.overlays.get(id)).filter(Boolean).flatMap(o => item(o.name, say(o.description)))]);
  add('skills', 2, 'Skills and techniques', used(s => s.skills.map((/** @type {any} */ k) => k.skill)).map(id => known.skills.find((/** @type {any} */ k) => k.id === id)).filter(Boolean)
    .flatMap(k => item(k.name, say(k.effect, k.limits?.length && `Limits: ${k.limits.map(one).join('; ')}`, `Used by: ${list(cast.filter(s => s.skills.some((/** @type {any} */ x) => x.skill === k.id)).map(s => s.name))}`))));
  const extra = sections.on(novel), { people, hero } = extra.length ? peopleOf(novel, text, all) : { people: [], hero: null };
  const asked = (/** @type {{ id?: string, name: string } | undefined} */ p) => sections.personLines(extra, hero && p === hero);
  for (const s of cast) add(`character:${s.id}`, 3, s.name, [...characterLines(s, lib, known, names), ...asked(people.find(p => p.id === s.id))]);
  for (const p of people) if (!p.id) add(`person:${plain(p.name)}`, 3, p.name, asked(p));
  const { factions } = require('../world/factions.cjs').read(novel), called = new Map(factions.map(f => [f.id, one(f.name)]));
  for (const f of factions) {
    add(`faction:${f.id}`, 7, f.name, [
      ...item('Kind', lib.polities.get(f.kind)?.name || lib.organizations.get(f.kind)?.name || '—'), ...item('Seat', one(f.seat)),
      ...item('Members', list(f.members.filter((/** @type {any} */ m) => names.has(m.who)).map((/** @type {any} */ m) => { const more = list([m.role, during(m)]); return `${names.get(m.who)}${more ? ` (${more})` : ''}`; }))),
      ...item('Relations', list(f.relations.filter((/** @type {any} */ r) => called.has(r.to)).map((/** @type {any} */ r) => `${called.get(r.to)} (${list([lib.relations.get(r.type)?.name || r.type, during(r)])})`))),
      ...item('Notes', say(f.notes))]);
  }
  const path = require('../world/path.cjs').read(novel), places = new Map(require('../world/store.cjs').list(novel).nodes.map(n => [n.id, one(n.name)]));
  add('path', 8, `Path of ${names.get(path.who) || 'the main character'}`, path.stops.filter((/** @type {any} */ s) => places.has(s.place)).flatMap((/** @type {any} */ s, /** @type {number} */ i) =>
    item(s.from ? (s.to && s.to > s.from ? `Chapters ${s.from} to ${s.to}` : `Chapter ${s.from}`) : `Stop ${i + 1}`, say(places.get(s.place), s.goal))));
  blocks.push(...sections.blocks(extra));
  /** @type {string[]} */
  const left = [];
  const clean = blocks.filter(b => !isSexual(b.title)).map(b => {
    const lines = b.lines.filter(l => !isSexual(l));
    if (lines.length < b.lines.length) left.push(b.title);
    return { ...b, lines };
  }).filter(b => b.lines.length);
  return { blocks: clean, left, drafts: all.filter(s => s.draft).map(s => one(s.name)), problem: problem || known.problem, noHero: !hero && people.length > 0 && sections.needsHero(extra) };
}

const textOf = (/** @type {Block} */ b) => [`### ${b.title}`, ...b.lines].join('\n');
const plain = (/** @type {string} */ h) => h.replace(RESTING, '').replace(/^#+\s*/, '').replace(/[*_]/g, '').replace(/\s*\(\d{1,4}\)\s*$/, '').trim().toLowerCase();

/** The headings of the file, with their line; text inside code fences has none. @param {string[]} lines */
function headings(lines) {
  let fenced = false;
  return lines.flatMap((l, at) => {
    if (/^\s*```/.test(l)) fenced = !fenced;
    const m = fenced ? null : l.match(/^(#{1,6})\s+\S/);
    return m ? [{ at, depth: (m[1] || '').length, text: l }] : [];
  });
}

/** Where a section starts and ends (its heading line, and the line after its last one), or null. @param {string[]} lines @param {number} n */
function sectionOf(lines, n) {
  const hs = headings(lines).filter(h => h.depth <= 2);
  const h = hs.find(x => x.depth === 2 && x.text.startsWith(`## ${n}. `)) || hs.find(x => x.depth === 2 && SECTIONS[n]?.like.test(plain(x.text)));
  return h ? { from: h.at, to: hs.find(x => x.at > h.at)?.at ?? lines.length } : null;
}

/** The lines of a block (without the blank ones at its end), or null. @param {string[]} lines @param {number} n @param {string[]} titles the first that is found counts @param {number} [line] only the heading in this line */
function blockOf(lines, n, titles, line) {
  const hs = headings(lines), s = sectionOf(lines, n);
  if (!s) return null;
  for (const t of titles) {
    const h = hs.find(x => x.depth === 3 && x.at > s.from && x.at < s.to && plain(x.text) === plain(t) && (line === undefined || x.at === line));
    if (!h) continue;
    let to = Math.min(s.to, hs.find(x => x.at > h.at && x.depth <= 3)?.at ?? lines.length);
    while (to > h.at + 1 && (!(lines[to - 1] || '').trim() || /^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(lines[to - 1] || ''))) to--;
    return { from: h.at, to };
  }
  return null;
}

/** A person's block without what rests at its end (bibleRest.cjs), so that new lines are not put to sleep. @param {string[]} lines @param {{ from: number, to: number }} at */
function mainOf(lines, at) {
  let to = headings(lines).find(h => h.depth > 3 && h.at > at.from && h.at < at.to && RESTING.test(h.text))?.at ?? at.to;
  while (to > at.from + 1 && !(lines[to - 1] || '').trim()) to--;
  return { from: at.from, to };
}

/** The people of section 3 who have no character sheet (the plan or the author wrote them); what rests is left out. @param {string} text @param {string[]} sheetNames */
function unlisted(text, sheetNames) {
  const lines = text.split('\n'), s = sectionOf(lines, 3), marks = marksOf(lines), known = new Set(sheetNames.map(plain));
  return headings(lines).filter(h => h.depth === 3 && s && h.at > s.from && h.at < s.to && marks[h.at] !== 'resting' && !/[<>]/.test(h.text) && !known.has(plain(h.text))).map(h => {
    const end = headings(lines).find(x => x.at > h.at && x.depth <= 3)?.at ?? lines.length;
    return { name: plainTitle(h.text), role: lines.slice(h.at + 1, end).map(l => l.match(/^\s*[-*+]\s+\*\*role[^*]*\*\*:?\s*(.*)$/i)?.[1]).find(Boolean) || '' };
  });
}

/**
 * "- **Age / birthday:** 34" → "age"; a heading is "#"; a secret takes its own label along: "- **Secret:** Bad end: …" → "secret bad end".
 * @param {string} line
 */
const label = line => {
  if (/^#+\s/.test(line)) return '#';
  const [, bold = '', rest = ''] = line.match(/^\s*[-*+]\s+\*\*(.+?)\*\*(.*)$/) || [], k = bold.replace(/:$/, '').split(/[/(&]/)[0]?.trim().toLowerCase() || '';
  return k === 'secret' ? `secret ${rest.match(/^:?\s*([^:]{1,60}):\s/)?.[1]?.trim().toLowerCase() || ''}`.trim() : k;
};

/** A marked gap, taken apart: "To fill: Secret: Bad end: how …?" @param {string} raw @returns {{ secret: boolean, label: string, text: string } | null} */
function question(raw) {
  const all = raw.match(GAP)?.[1];
  if (all === undefined) return null;
  const secret = /^secret:\s+/i.test(all), body = all.replace(/^secret:\s+/i, ''), [, name = '', rest = ''] = body.match(/^([^:]{1,60}):\s+(.*)$/) || [];
  return { secret, label: name, text: rest || body };
}
/** The line an answer becomes. @param {{ secret: boolean, label: string }} q @param {string} v */
const answer = (q, v) => (q.secret ? `- **Secret:** ${q.label ? `${q.label}: ` : ''}${v}` : q.label ? `- **${q.label}:** ${v}` : `- ${v}`);

/**
 * A block with this heading is there, but never came from an export (the plan or the author wrote it): lines under a label
 * it does not have are added; where both have one, it is the author's to choose. @param {string[]} mine @param {string[]} next
 */
function adopt(mine, next) {
  const count = (/** @type {string[]} */ xs, /** @type {string} */ l) => xs.filter(x => label(x) === l).length;
  /** @type {string[]} */
  const add = [];
  const swap = [...mine];
  for (const l of next.slice(1)) {
    if (mine.includes(l)) continue;
    const k = label(l), at = mine.findIndex(x => label(x) === k);
    if (!k || at < 0 || count(mine, k) > 1 || count(next, k) > 1) { add.push(l); continue; }
    if (one(mine[at]).replace(/\*|:/g, '') !== one(l).replace(/\*|:/g, '')) swap[at] = l;
  }
  return { safe: [...mine, ...add], full: [...swap, ...add] };
}

/**
 * Lines both sides changed. The author's own lines stay; one under the same label as a new line is theirs to choose, and
 * so is a line they had taken out. @param {string[]} base @param {string[]} mine @param {string[]} next
 */
function mixed(base, mine, next) {
  const partner = (/** @type {string} */ l, /** @type {string[]} */ xs) => { const k = label(l), same = k ? xs.filter(x => label(x) === k) : []; return same.length === 1 ? same[0] : undefined; };
  const used = new Set();
  /** @type {string[]} */
  const safe = [], full = [];
  for (const l of mine) {
    if (next.includes(l)) { used.add(l); safe.push(l); full.push(l); continue; }
    const to = partner(l, next), own = !base.includes(l);
    if (to !== undefined) { used.add(to); full.push(to); safe.push(own ? l : to); } else if (own) { safe.push(l); full.push(l); }
  }
  for (const l of next) if (!used.has(l) && !base.includes(l)) { full.push(l); if (partner(l, base) === undefined) safe.push(l); }
  return { safe, full };
}

/** @typedef {{ at: number, del: string[], add: string[] }} Hunk */
/** The changes that turn `a` into `b`. @param {string[]} a @param {string[]} b @returns {Hunk[]} */
function hunks(a, b) {
  const w = b.length + 1, t = new Uint32Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) t[i * w + j] = a[i] === b[j] ? (t[(i + 1) * w + j + 1] ?? 0) + 1 : Math.max(t[(i + 1) * w + j] ?? 0, t[i * w + j + 1] ?? 0);
  /** @type {Hunk[]} */
  const out = [];
  /** @type {Hunk | null} */
  let open = null;
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (i < a.length && j < b.length && a[i] === b[j]) { open = null; i++; j++; continue; }
    if (!open) { open = { at: i, del: [], add: [] }; out.push(open); }
    if (j >= b.length || (i < a.length && (t[(i + 1) * w + j] ?? 0) >= (t[i * w + j + 1] ?? 0))) open.del.push(a[i++] ?? ''); else open.add.push(b[j++] ?? '');
  }
  // lines replaced one for one are separate choices
  return out.flatMap(h => (h.del.length > 1 && h.del.length === h.add.length ? h.del.map((d, n) => ({ at: h.at + n, del: [d], add: [h.add[n] ?? ''] })) : [h]));
}

/** What a line says under this label, or ''. @param {string} line @param {{ secret: boolean, label: string }} f */
const valueOf = (line, f) => (label(line) === label(answer(f, '…')) ? line.replace(f.secret ? /^\s*[-*+]\s+\*\*.+?\*\*:?\s*[^:]{1,60}:\s*/ : /^\s*[-*+]\s+\*\*.+?\*\*:?\s*/, '').trim() : '');

/** A gap is not asked for when the block already has a line with its label. @param {string[]} next @param {string[]} mine */
const open = (next, mine) => next.filter(l => { const q = question(l); return !q || !mine.some(x => label(x) === label(answer(q, '…'))); });

/** @param {any} novel @returns {Record<string, { section: number, text: string }>} the blocks as they were last exported */
function loadBase(novel) { const b = novel.load(BASE, null)?.blocks; return b && typeof b === 'object' ? b : {}; }

/** @typedef {(novel: any, doc: string) => string} Blank what a new document starts as (planner.blank) */
/** The file, or what a new one starts as: the plan's rendering, or the empty template. @param {any} novel @param {Blank} blank */
function current(novel, blank) {
  if (novel.exists(FILE)) return { text: String(novel.read(FILE)).replace(/\r\n/g, '\n'), exists: true };
  return { text: blank(novel, 'Story Bible'), exists: false };
}

/**
 * What an export would do, block by block. `state`: new; changed; same; deleted (the author took the block out of the
 * file); gone (the builders no longer have it). A change marked `clash` would replace a line of the author's, so it starts
 * unticked. `stamp` ties the review to the file and the data it was made from.
 * @param {any} novel @param {any} lib @param {Blank} blank
 */
function preview(novel, lib, blank) {
  const { text, exists } = current(novel, blank), base = loadBase(novel), lines = text.split('\n'), now = render(novel, lib, text);
  const blocks = now.blocks.map(b => {
    const all = textOf(b).split('\n'), last = base[b.key];
    const found = blockOf(lines, b.section, [...(last ? [last.text.split('\n')[0] || ''] : []), b.title]), at = found && mainOf(lines, found);
    const head = { key: b.key, title: b.title, section: b.section };
    if (!at) return { ...head, state: last ? 'deleted' : 'new', changes: [{ at: 0, del: /** @type {string[]} */ ([]), add: all, clash: false }] };
    const mine = lines.slice(at.from, at.to), next = open(all, mine);
    let { safe, full } = adopt(mine, next);
    if (last) {
      const r = merge3(last.text, mine.join('\n'), next.join('\n'), { lines: true });
      const parts = r.chunks.map(c => (c.kind === 'same' ? { safe: c.text, full: c.text } : mixed(c.baseParas, c.mineParas, c.theirsParas)));
      safe = parts.flatMap(x => x.safe); full = parts.flatMap(x => x.full);
    }
    const sure = new Set(hunks(mine, safe).map(h => JSON.stringify(h)));
    const changes = hunks(mine, full).map(h => ({ ...h, clash: !sure.has(JSON.stringify(h)) }));
    return { ...head, state: changes.length ? 'changed' : 'same', changes };
  });
  const keys = new Set(now.blocks.map(b => b.key));
  for (const [key, b] of Object.entries(base)) {
    const at = keys.has(key) || /^(module|person):/.test(key) ? null : blockOf(lines, b.section, [b.text.split('\n')[0] || '']);
    if (at) blocks.push({ key, title: plainTitle(b.text), section: b.section, state: 'gone', changes: [{ at: 0, del: lines.slice(at.from, at.to), add: [], clash: true }] });
  }
  return { exists, blocks, left: now.left, drafts: now.drafts, problem: now.problem, noHero: now.noHero, stamp: sha(JSON.stringify([text, now.blocks, base])) };
}
const plainTitle = (/** @type {string} */ t) => (t.split('\n')[0] || '').replace(/^#+\s*/, '');

/** Puts a new block at the end of its section, which is made when the file lacks it. @param {string[]} lines @param {number} n @param {string[]} block */
function insert(lines, n, block) {
  let s = sectionOf(lines, n);
  if (!s) {
    // before the first section with a higher number, else at the end
    const next = headings(lines).find(h => h.depth === 2 && Number(h.text.match(/^## (\d+)\. /)?.[1] || 0) > n)?.at ?? lines.length;
    lines.splice(next, 0, ...((lines[next - 1] || '').trim() ? [''] : []), SECTIONS[n]?.heading || '', '');
    s = sectionOf(lines, n);
  }
  let at = s?.to ?? lines.length;
  while (at > (s?.from ?? 0) + 1 && !(lines[at - 1] || '').trim()) at--;
  lines.splice(at, 0, '', ...block, ...(at >= lines.length ? [''] : []));
}

/**
 * Writes the ticked changes. A block with no tick at all is offered again next time; in a block with some, the refused
 * lines count as the author's from now on. The builders' full version goes to History when a line of theirs was refused.
 * @param {any} novel @param {any} lib @param {{ stamp: string, take: Record<string, number[]> }} o the ticked change numbers per block @param {Blank} blank
 */
function apply(novel, lib, { stamp, take }, blank) {
  const p = preview(novel, lib, blank);
  if (p.stamp !== stamp) throw err('The Story Bible or your sheets changed since this list was made. Here is the new list: check it and export again.', 'BIBLE_STALE');
  const { text, exists } = current(novel, blank), base = loadBase(novel);
  const next = new Map(render(novel, lib, text).blocks.map(b => [b.key, { section: b.section, text: textOf(b) }]));
  const build = (/** @type {(key: string, n: number) => boolean} */ on) => {
    const lines = text.split('\n');
    for (const b of p.blocks) {
      const picked = b.changes.filter((_, n) => on(b.key, n));
      if (!picked.length) continue;
      if (b.state === 'new' || b.state === 'deleted') { insert(lines, b.section, picked[0]?.add || []); continue; }
      const at = blockOf(lines, b.section, [...(base[b.key] ? [base[b.key]?.text.split('\n')[0] || ''] : []), b.title]);
      if (!at) continue;
      if (b.state === 'gone') { lines.splice(at.from, at.to - at.from + ((lines[at.to] ?? 'x').trim() ? 0 : 1)); continue; }
      for (const c of [...picked].reverse()) lines.splice(at.from + c.at, c.del.length, ...c.add);
    }
    return lines.join('\n');
  };
  const ticked = (/** @type {string} */ key) => (Array.isArray(take?.[key]) ? take[key] || [] : []);
  const out = build((key, n) => ticked(key).includes(n));
  const touched = p.blocks.filter(b => ticked(b.key).some(n => b.changes[n]));
  if (!touched.length) throw err('Nothing is ticked, so nothing was exported.');
  const refused = touched.some(b => b.changes.some((c, n) => c.del.length && !ticked(b.key).includes(n)));
  if (!exists) novel.writeData(`planning-base/${FILE}`, text);   // a plan started later merges into this file instead of replacing it
  if (refused) novel.record(FILE, build(key => touched.some(b => b.key === key)), KIND, 'The builders’ version (you kept some of your own lines)', [0, 0]);
  require('../core/bibleModules.cjs').seen(novel);
  const written = novel.write(FILE, out, KIND, 'Exported from Cast and Power system', exists ? { baseHash: sha(novel.read(FILE)) } : {});
  for (const b of p.blocks) {
    const n = next.get(b.key);
    if (b.state === 'gone') { if (touched.includes(b)) delete base[b.key]; } else if (n && (b.state === 'same' || touched.includes(b))) base[b.key] = n;
  }
  novel.store(BASE, { schemaVersion: 1, blocks: base });
  return { written, blocks: touched.length, gaps: gaps(novel).length };
}

/** @typedef {{ line: number, raw: string, section: string, title: string, label: string, text: string, secret?: boolean, more?: boolean }} Gap `more`: there can be several, such as one line per bad end */
/**
 * What the Story Bible still lacks: the marked gaps, and, while there is no plan (the planning session asks for them
 * itself), the template's empty lines of sections 1 and 2. @param {any} novel @returns {Gap[]}
 */
function gaps(novel) {
  if (!novel.exists(FILE)) return [];
  const lines = String(novel.read(FILE)).replace(/\r\n/g, '\n').split('\n'), hs = headings(lines), planned = !!novel.load('setup.json', null);
  const power = !!blockOf(lines, 2, ['Power system']);
  const marks = marksOf(lines), several = sections.repeated(novel);
  return lines.flatMap((raw, line) => {
    if (marks[line] === 'resting') return [];   // not part of the story now (ADR 171)
    const above = hs.filter(h => h.at < line), h2 = above.findLast(h => h.depth <= 2), h3 = above.findLast(h => h.depth === 3 && h.at > (h2?.at ?? -1));
    const section = (h2?.text || '').replace(/^#+\s*(\d+\.\s*)?/, ''), title = h3 ? plainTitle(h3.text) : section;
    const q = question(raw);
    if (q) return [{ line, raw, section, title, label: q.label, text: q.text, ...(q.secret ? { secret: true } : {}), ...(several.has(`${title}|${q.label}`.toLowerCase()) ? { more: true } : {}) }];
    const e = planned ? null : raw.match(/^- \*\*([^*]+)\*\*\s*(?:\((.*)\))?:\s*$/);
    if (!e || !/^## [12]\. /.test(h2?.text || '') || (power && /^(power|progression)/i.test(e[1] || ''))) return [];
    return [{ line, raw, section, title, label: e[1] || '', text: e[2] || '' }];
  });
}

/** The question and context for "Brainstorm" on one gap: the block it stands in. @param {any} novel @param {Gap} gap */
function gapCard(novel, gap) {
  const lines = String(novel.read(FILE)).replace(/\r\n/g, '\n').split('\n'), up = headings(lines).findLast(h => h.at < gap.line)?.at ?? 0;
  const end = headings(lines).find(h => h.at > gap.line)?.at ?? lines.length;
  const about = lines.slice(up + 1, end).filter(l => l.trim() && !GAP.test(l) && !isSexual(l) && !/:\s*$/.test(l)).map(l => l.replace(/^\s*[-*+]\s+|\*\*/g, '')).join('\n');
  return { topic: `gap-${gap.title}-${gap.label}`.slice(0, 120), question: `${gap.title}: ${[gap.label, gap.text].filter(Boolean).join(': ')}`, problem: about.slice(0, 1200) };
}

/** Puts the author's answer where the gap was; `again` leaves the question under it, for the next one. @param {any} novel @param {Gap} gap @param {string} value @param {boolean} [again] */
function fill(novel, gap, value, again) {
  const v = one(value);
  if (!v) throw err('Write an answer first.');
  const text = String(novel.read(FILE)).replace(/\r\n/g, '\n'), lines = text.split('\n');
  if (lines[gap.line] !== gap.raw) throw err('The Story Bible changed since this list was made. The list is new now: please try again.', 'BIBLE_STALE');
  lines.splice(gap.line, 1, answer(question(gap.raw) || { secret: false, label: gap.label }, v), ...(again && GAP.test(gap.raw) ? [gap.raw] : []));
  novel.write(FILE, lines.join('\n'), 'edit', `Filled in: ${gap.title}, ${gap.label || 'a gap'}`.slice(0, 120), { baseHash: sha(novel.read(FILE)) });
  return gaps(novel);
}

/** The Story Bible as facts for a brainstorm in a novel without a plan; lines with sexual wording stay out. @param {any} novel */
const facts = novel => factsOf(novel.exists(FILE) ? novel.read(FILE) : '', { secrets: true }).filter(f => !isSexual(f.line) && !/:$/.test(f.line)).map(f => (f.where ? `${f.where}: ${f.line}` : f.line)).join('\n');

/** The lines of the last export, for canon.cjs. @param {any} novel */
const exported = novel => Object.values(loadBase(novel)).map(b => b.text).join('\n');
/** Which blocks were ever exported. @param {any} novel */
const exportedKeys = novel => new Set(Object.keys(loadBase(novel)));
/** The plan has just replaced the whole file: every block counts as new again. @param {any} novel */
function forget(novel) { if (Object.keys(loadBase(novel)).length) novel.store(BASE, { schemaVersion: 1, blocks: {} }); }

/** How the file is read, for bibleRest.cjs. */
const parts = { headings, sectionOf, blockOf, mainOf, label, answer, question, valueOf, plain };

module.exports = { FILE, BASE, KIND, parts, peopleOf, render, preview, apply, gaps, gapCard, fill, facts, exported, exportedKeys, forget };
