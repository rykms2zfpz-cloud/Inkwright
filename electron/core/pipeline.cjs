// "Write the next chapter" (from Webnovel Writer, generalized for any novel):
// plan → write scene by scene → style check → revise → fix the length → continuity pass → save.
// The continuity pass keeps the chapter log and the progression ledger, and turns what happened into
// roadmap proposals and "not sure" flags (Margin's way), so the author settles them afterwards.
const recall = require('./recall.cjs');
const lint = require('./lint.cjs');
const K = require('./knowledge.cjs');
const { amount, plus } = require('./amount.cjs');
const roadmap = require('./roadmap.cjs');
const checks = require('./checks.cjs');
const llm = require('../ai/llm.cjs');
const guard = require('../ai/guard.cjs');
const settings = require('./settings.cjs');
const { uuid } = require('./novel.cjs');

/** @typedef {InstanceType<typeof import('./novel.cjs').Novel>} Novel */
// setup.json, chapter-log entries, the ledger, a job and the model's JSON answers are untyped data: read defensively.
/** @typedef {any} Data */
/** @typedef {{ priority: number, recall?: 'notes' | 'log', label: string, text: string, order?: number }} Block */

/** @type {Record<string, string>} */
const ENDINGS = {
  cliffhanger: 'stop at a moment of unresolved danger or action, mid-crisis',
  question: 'end on an open question (spoken, or posed by events) the reader needs answered',
  reveal: 'end on new information that recasts what came before',
  'emotional button': "end on a small, quiet, concrete beat (an action, a line of dialogue or an image) that lands the chapter's feeling without explaining it",
};

/** @param {unknown} t */
const estTokens = t => Math.ceil(String(t || '').length / 3.6);
const countWords = lint.countWords;

// ---------- reading the novel ----------
/** @param {number} n @param {string[]} spans */
function arcFor(n, spans) {
  /** @type {[number, number, number][]} */
  const known = [];
  spans.forEach((s, i) => { const m = String(s).match(/(?:Chapters?|Ch\.?)\s*(\d+)\s*[–-]\s*~?(\d+)/i); if (m && Number(m[2]) >= Number(m[1])) known.push([i + 1, Number(m[1]), Number(m[2])]); });
  const k = known.find(x => n >= x[1] && n <= x[2]);
  if (k) return k[0];
  if (!known.length) return 1;
  const last = known[known.length - 1] ?? [1, 1, 1];
  const len = Math.max(1, last[2] - last[1] + 1);
  return Math.min(Math.max(1, spans.length), last[0] + Math.max(0, Math.floor((n - last[2] - 1) / len) + 1));
}

/** The brief, cut to what this chapter needs: the current and next arc in full, others by name. */
/** @param {string} brief @param {number} arc */
function trimBrief(brief, arc) {
  const near = new Set([arc, arc + 1]);
  let section = '';
  /** @param {string} l @param {number} n */
  const short = (l, n) => (l.length > n ? l.slice(0, n) + '…' : l);
  return brief.split('\n').map(line => {
    if (line.startsWith('## ')) { section = line; return line; }
    if (section.startsWith('## Plan') && line.startsWith('- Arc ')) {
      const n = parseInt(line.slice(6), 10) || 0;
      if (near.has(n)) return line;
      if (n === arc - 1 || n === arc + 2) return short(line, 220);
      return line.split(': ').slice(0, 2).join(': ').slice(0, 90);
    }
    if (section.startsWith('## Series blueprint') && line.startsWith('- ')) {
      const arcs = checks.arcNumbers(line);
      return !arcs.length || arcs.some(a => near.has(a)) ? short(line, 480) : short(line, 140);
    }
    return line;
  }).join('\n');
}

/** @param {unknown} t */
function cleanMd(t) { return String(t || '').replace(/^---\n[\s\S]*?\n---\n/, '').replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1').trim(); }

/** @param {Novel} novel @returns {Data[]} */
function chapterLog(novel) { return novel.load('chapter-log.json', []); }

/** The log as it may go into a prompt: nothing telling about explicit chapters. @param {Novel} novel @returns {Data[]} */
const toldLog = novel => require('./summary.cjs').forClaude(novel, chapterLog(novel) || []);

/** @param {Data[]} log */
function compressLog(log, keepFull = 5) {
  if (!log.length) return '(empty: nothing has happened yet)';
  const head = log.slice(0, -keepFull).map(e => `- Ch ${e.number} – ${e.title} (${e.pov || ''}, ${e.ending || ''}): ${(e.summary || '').split(/(?<=[.!?])\s/)[0]}`);
  const tail = log.slice(-keepFull).map(e => `- **Ch ${e.number} – ${e.title}** · ${e.words} words · ${e.pov || ''} · ${e.ending || ''}\n  Summary: ${e.summary}\n  New names: ${(e.newNames || []).map((/** @type {Data} */ n) => `${n.name} (${n.what})`).join('; ') || 'none'}\n  Plants/payoffs: ${(e.plantsPayoffs || []).join('; ') || 'none'}\n  Open threads: ${e.openThreads || 'none'}`);
  return [...head, ...tail].join('\n');
}

/** Every current number, and with the novel what the next level costs (ADR 115). @param {Data} ledger @param {Novel} [novel] */
function ledgerText(ledger, novel) {
  const cur = ledger?.current || {};
  if (!Object.keys(cur).length) return '';
  const next = novel ? require('./levels.cjs').hint(require('../builders/powers.cjs').get(novel).system, ledger) : '';
  return Object.entries(cur).map(([who, stats]) => `- ${who}: ` + Object.entries(/** @type {Record<string, unknown>} */ (stats)).map(([k, v]) => `${k} ${v}`).join(', ')).join('\n') +
    (ledger.items?.length ? '\nItems & abilities: ' + ledger.items.map((/** @type {Data} */ i) => `${i.who}: ${i.item}${i.note ? ` (${i.note})` : ''}`).join('; ') : '') + (next ? `\n${next}` : '');
}

/** @param {Data} ledger @param {string} title */
function renderLedger(ledger, title) {
  let md = `# ${title} — progression ledger\n\n_Kept by Inkwright's continuity pass after every chapter. Fix a number in Inkwright (Ledger) rather than here; this file is rewritten._\n\n## Current\n\n`;
  /** @type {Record<string, Record<string, unknown>>} */
  const cur = ledger.current || {};
  const stats = [...new Set(Object.values(cur).flatMap(s => Object.keys(s)))];
  if (stats.length) {
    md += `| Who | ${stats.join(' | ')} |\n|---|${stats.map(() => '---').join('|')}|\n`;
    for (const [who, s] of Object.entries(cur)) md += `| ${who} | ${stats.map(k => s[k] ?? '').join(' | ')} |\n`;
  } else md += '(nothing tracked yet)\n';
  if (ledger.items?.length) md += '\n## Items & abilities\n\n' + ledger.items.map((/** @type {Data} */ i) => `- ${i.who}: **${i.item}**${i.note ? ` — ${i.note}` : ''} (${i.chapter || ''})`).join('\n') + '\n';
  if (ledger.perChapter?.length) md += '\n## Per chapter\n\n| Chapter | Changes | Note |\n|---|---|---|\n' + ledger.perChapter.map((/** @type {Data} */ r) => `| ${r.chapter} | ${r.changes || 'none'} | ${r.note || ''} |`).join('\n') + '\n';
  return md;
}

/** What comes next: number, POV hint, interlude or not, which endings are allowed, which plan card. */
/** @param {Novel} novel @param {string} kind */
function nextInfo(novel, kind) {
  const ns = novel.settings;
  const setup = novel.load('setup.json', null);
  const log = toldLog(novel);
  const chapters = novel.chapters();
  const number = chapters.length + 1;
  const prev = log.length ? log[log.length - 1] : null;
  const interludes = setup?.lists?.interludes || [];
  const every = Number(ns.interludeEvery || 0);
  let interlude = kind === 'interlude';
  let reason = '';
  if (kind === 'auto' && (every > 0 || interludes.length)) {
    const since = [...log].reverse().findIndex(e => e.interlude);
    const mainsSince = since < 0 ? log.length : since;
    if (prev?.interludeNext) { interlude = true; reason = 'The previous chapter was flagged as a climax: an interlude follows.'; }
    else if (every > 0 && mainsSince >= every) { interlude = true; reason = `${mainsSince} chapters since the last interlude (every ${every}).`; }
  }
  const pov = interlude ? (ns.interludePov || interludes[0]?.fields?.pov || 'a side character') : (setup?.values?.['style.pov'] || '');
  const allowed = Object.keys(ENDINGS).filter(e => !prev || e !== prev.ending);
  const cards = (novel.load('roadmap.json', null)?.cards || []).slice().sort((/** @type {Data} */ a, /** @type {Data} */ b) => (a.order ?? 0) - (b.order ?? 0));
  // The story outline (ADR 046), when the author has it on, says what chapter `number` is; else the next plan card.
  const guide = interlude ? null : require('./outline.cjs').guide(novel, number);
  const card = interlude ? null : guide ? { id: `outline-${number}`, title: guide.chapter.title, synopsis: require('./outline.cjs').synopsis(guide.chapter), outline: true } : cards[0] || null;
  /** @type {string[]} */
  const notes = [];
  const cardNo = !guide && card ? Number(String(card.title).match(/^\s*(?:chapter|ch\.?|kapitel)\s*(\d+)\b/i)?.[1] || 0) : 0;
  if (cardNo && cardNo !== number) notes.push(`The next card left in your chapter plan is “${card.title}”, but the book has ${chapters.length} chapter${chapters.length === 1 ? '' : 's'}, so this is chapter ${number}. Cards are used up in order as chapters are written; check your plan in Roadmap, or work out a story outline.`);
  const files = new Set(novel.chapterPaths());
  const logged = log.filter((/** @type {Data} */ e) => (e.path ? !files.has(e.path) : Number(e.number) > chapters.length)).length;
  if (logged) notes.push(`The chapter log lists ${log.length} chapter${log.length === 1 ? '' : 's'}, but the book has ${chapters.length} chapter file${chapters.length === 1 ? '' : 's'}: ${logged} entr${logged === 1 ? 'y is' : 'ies are'} for chapters that are no longer in the book (deleted or moved?). The writers still read them as what happened, and the roadmap still shows what came from them.`);
  const plan = card && setup ? (setup.lists?.chapters || []).find((/** @type {Data} */ e) => e.name.toLowerCase() === card.title.toLowerCase()) : null;
  const spans = (setup?.lists?.arcs || []).map((/** @type {Data} */ a) => a.fields?.span || '');
  return { number, label: interlude ? `Interlude (after chapter ${number - 1})` : `Chapter ${number}`, interlude, reason: reason || (guide ? `Story outline, chapter ${number}: ${card?.title}.` : card ? `Next plan card: ${card.title}.` : 'No plan card left: the planner picks what happens next, inside canon.'), pov, prev, allowed, card, plan, arc: arcFor(number, spans), guide, notes, stale: logged };
}

/** @param {Data} setup @returns {string[]} */
function names(setup) { return ['characters', 'cast'].flatMap(l => (setup?.lists?.[l] || []).map((/** @type {Data} */ e) => e.name)); }
/** @param {Data} setup @returns {string[]} */
function bannedFor(setup) { return (setup?.lists?.banned || []).map((/** @type {Data} */ e) => e.name); }

/** Packs the reference material by priority into the budget. Returns {text, included, dropped}. */
/** @param {Block[]} blocks @param {number} budget */
function packReference(blocks, budget, focus = '') {
  // The brief, the Story Bible and the log always go in. When they are too long, by what this chapter is about, with the names of the rest (ADR 130)
  /** @type {string[]} */
  const chosenParts = [];
  const must = blocks.filter(b => b.priority === 0 && b.text?.trim()), size = (/** @type {Block[]} */ list) => list.reduce((n, b) => n + estTokens(b.text) + 10, 0);
  if (size(must) > budget) {
    const soft = must.filter(b => b.recall), room = Math.max(1500, budget - size(must.filter(b => !b.recall)));
    const logs = soft.filter(b => b.recall === 'log'), canon = soft.filter(b => b.recall !== 'log');
    const forLog = Math.min(size(logs), Math.floor(room * 0.35)), forCanon = room - forLog, all = size(canon);
    for (const b of soft) {
      const share = Math.floor((b.recall === 'log' ? forLog : forCanon * (estTokens(b.text) + 10) / all) - 12);
      if (estTokens(b.text) <= share) continue;
      b.text = recall.fit(b.text, { room: Math.floor(share * 3.5), focus, ...(b.recall === 'log' ? { recent: 5, names: false } : { heart: ['Voice', 'Craft'] }) }).text;
      chosenParts.push(b.label);
    }
  }
  /** @type {Block[]} */
  const chosen = [];
  /** @type {string[]} */
  const dropped = [];
  let used = 0;
  blocks.forEach((b, i) => (b.order = i));
  for (const b of blocks.filter(b => b.text && b.text.trim()).sort((a, b) => a.priority - b.priority || (a.order ?? 0) - (b.order ?? 0))) {
    const t = estTokens(b.text) + 10;
    if (used + t <= budget || b.priority === 0) { chosen.push(b); used += t; } else dropped.push(b.label);
  }
  chosen.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return { text: chosen.map(b => `===== ${b.label} =====\n${b.text.trim()}`).join('\n\n'), included: chosen.map(b => b.label), dropped, shortened: chosenParts };
}

/** @param {Novel} novel @param {Data} info @param {string} focus @param {{ secrets?: boolean }} [o] secrets: for a call that only plans; one that writes prose never gets the author's secrets (ADR 171) */
function referenceBlocks(novel, info, focus, o = {}) {
  const { known, changes: edits } = require('./canon.cjs'), read = (/** @type {string} */ rel) => cleanMd(known(novel.read(rel), o));
  const setup = novel.load('setup.json', null);
  const brief = novel.readData('brief.md');
  /** @type {Block[]} */
  const blocks = [];
  if (brief) blocks.push({ priority: 0, label: 'Writing brief (canon)', recall: 'notes', text: trimBrief(brief, info.arc) });
  const changes = brief ? edits(novel, o) : '';   // ADR 045: the author's edits after the brief
  if (changes) blocks.push({ priority: 0, label: "The author's own changes to the Story Bible (newer than the brief; these win)", text: changes });
  else {
    blocks.push({ priority: 0, label: 'Story Bible', recall: 'notes', text: read('Story Bible.md') });
    blocks.push({ priority: 3, label: 'Series Planning', text: read('Series Planning.md') });
  }
  const standing = require('./moduleFacts.cjs').changed(novel, info.number - 1, o);   // ADR 171
  if (standing) blocks.push({ priority: 0, label: 'How things stand before this chapter (newer than the Story Bible)', text: standing });
  // Story memory (ADR 039): closed arcs come as one summary each, so long serials still fit.
  blocks.push({ priority: 0, label: 'Chapter log (what has happened so far)', recall: 'log', text: require('./memory.cjs').logText(novel, toldLog(novel)) });
  const ledger = novel.load('ledger.json', null);
  if (ledger) blocks.push({ priority: 0, label: 'Progression ledger (every current number)', text: ledgerText(ledger, novel) || '(nothing tracked yet)' });
  const map = roadmap.normalize(novel.load('roadmap.json', null));
  if (map.nodes.length) blocks.push({ priority: 1, label: 'Story roadmap', text: roadmap.packet(map, novel.chapterPaths(), { story: require('./storyOrder.cjs').of(novel, map), includeProposed: false, hidden: guard.explicitPaths(novel) }) });
  // Other reference notes (a wiki, a shop list…), scored by how often the recent story mentions them.
  const f = focus.toLowerCase();
  for (const r of novel.references()) {
    if (/^(Story Bible|Style Guide|Series Planning|Negative Prompt Sheet|Progression Ledger)\.md$/i.test(r.path) || /^(Proofreading|Upload|Reference Material\/(Deleted|Before))/i.test(r.path)) continue;
    const hits = f ? f.split(r.name.toLowerCase()).length - 1 : 0;
    if (hits) blocks.push({ priority: hits >= 3 ? 4 : 6, label: r.path, text: read(r.path).slice(0, 20000) });
  }
  if (setup) {
    for (const c of setup.lists?.characters || []) if (f.includes(String(c.name.split(' ')[0]).toLowerCase())) blocks.push({ priority: 2, label: `Character › ${c.name}`, text: Object.entries(c.fields).filter(([k]) => o.secrets || k !== 'secrets').map(([k, v]) => `${k}: ${v}`).join('\n') });
  }
  return blocks;
}

/** @param {Novel} novel */
function writerRules(novel) {
  const setup = novel.load('setup.json', null);
  const title = setup?.title || novel.title();
  const style = novel.readData('brief.md') ? '' : cleanMd(novel.read('Style Guide.md')).slice(0, 24000);
  const lessons = novel.readData('lessons.md').trim();
  const banned = bannedFor(setup);
  const voice = require('./voice.cjs').active(novel);
  return `You are the writer of the web novel "${title}". You write it one chapter at a time.

Binding rules:
- The reference material is canon. If anything disagrees with it, the writing brief / Story Bible wins. The style guide and the anti-AI style sheet are binding.
- Only things in the reference material are true. If you don't know a fact, keep it vague. Never invent major canon; small, local inventions (a servant's name, a room, a dish) are fine.
- Keep the POV, tense and spelling variant of the brief exactly.
- System windows / status screens, if the novel uses them, follow the brief's format and show only what changed; at most two per chapter. Every number must match the progression ledger. Growth is slow early.
- Respect the novel's content limits.
- Surprise the author within canon.
${voice?.description ? `
The author's voice (match it):
${voice.description}
` : ''}${lessons.length > 40 ? `\nThe author's standing lessons (binding):\n${lessons}\n` : ''}${banned.length ? `\nThis novel also bans: ${banned.join('; ')}.\n` : ''}${style ? `\n===== Style Guide (binding) =====\n${style}\n` : ''}
===== Anti-AI style sheet (binding) =====
${K.antiAISheet()}`;
}

/** @param {Data} info @param {[number, number]} words @param {string} extra @param {string} prevTail */
function chapterBrief(info, words, extra, prevTail) {
  const lines = [`You are writing ${info.label} of the novel.`];
  if (info.interlude) lines.push(`This is an interlude from the point of view of ${info.pov}. Show what the main POV cannot see, and how this character (mis)reads the protagonist.`);
  else if (info.pov) lines.push(`POV, tense, spelling: ${info.pov}.`);
  lines.push(`Length: ${words[0].toLocaleString('en')}–${words[1].toLocaleString('en')} words.`);
  lines.push('Allowed ending types (never the same as the previous chapter): ' + info.allowed.map((/** @type {string} */ e) => `${e} (${ENDINGS[e]})`).join('; ') + '.');
  if (info.guide) {
    lines.push(`The author's story outline (the guideline, so the book doesn't drift):\n\n${require('./outline.cjs').guideText(info.guide)}`);
    lines.push(`Make everything THIS CHAPTER AS PLANNED says must happen, happen in this chapter: find the way and the order that feel natural from where the previous chapter really ended (the chapter log and its last lines win over the plan). ${info.guide.chapter.scenes?.length ? 'Its scenes are worked out: write each of them, in their order, with what happens in it; details, transitions and dialogue are yours.' : 'It is a guideline, not a script: the scenes, details and dialogue are yours.'} Leave the next chapter's events for the next chapter, but make them possible.`);
  } else if (info.card) {
    lines.push(`This chapter's plan card: “${info.card.title}” — ${info.card.synopsis || ''}`);
    if (info.plan) lines.push('Planned details:\n' + Object.entries(info.plan.fields || {}).map(([k, v]) => `- ${k}: ${v}`).join('\n'));
  }
  if (info.prev) lines.push(`Previous chapter: Ch ${info.prev.number} – ${info.prev.title}, ended with a ${info.prev.ending}. Open threads to pick up: ${info.prev.openThreads || 'see the log'}.`);
  if (prevTail) lines.push(`The last lines of the previous chapter, for continuity:\n"""\n${prevTail}\n"""`);
  if (extra.trim()) lines.push(`Author's note for this chapter: ${extra.trim()}`);
  return lines.join('\n\n');
}

/** @param {number} target */
const PLAN_TASK = target => `Before writing, make your private working plan for this chapter (the author won't see it). Pick what happens: surprising, but inside canon.
Return JSON only:
- "title": short chapter title, without the number
- "ending_type": one of the allowed ending types
- "scenes": 2 to 5 scenes, each {"summary": what happens, concretely, "words": target words, "break_before": true if it starts after a time/place jump (scene break), false if it continues directly}
- "system_windows": 0 to 2 planned windows, each a short description including exact numbers consistent with the ledger (empty if the novel has none)
- "canon_risks": anything you'd need to invent that the reference doesn't cover (may be empty)
Scene word targets must add up to about ${target} words.
The reference may hold secrets of the author ("Secret:"). Plan with them, but in "title", "scenes" and "system_windows" write only what can be seen, heard or felt on the page: never the secret itself, unless the plan reveals it in this chapter.`;

const PLAN_SCHEMA = { type: 'object', properties: {
  title: { type: 'string' }, ending_type: { type: 'string' },
  scenes: { type: 'array', minItems: 2, maxItems: 6, items: { type: 'object', properties: { summary: { type: 'string' }, words: { type: 'integer' }, break_before: { type: 'boolean' } }, required: ['summary', 'words', 'break_before'] } },
  system_windows: { type: 'array', items: { type: 'string' } }, canon_risks: { type: 'array', items: { type: 'string' } } },
required: ['title', 'ending_type', 'scenes', 'system_windows', 'canon_risks'] };

/** @param {number} i @param {number} n @param {string} title @param {{ summary: string, words: number }} s @param {string} ending @param {string} windows @param {string} start */
function sceneTask(i, n, title, s, ending, windows, start) {
  return `Write scene ${i} of ${n} of "${title}".\n\nPlan for this scene: ${s.summary}\n${ending}\n${windows}\nTarget length: about ${s.words} words. Write only the prose of this scene: no chapter heading, no scene-break markers, no notes or commentary. ${start}`;
}

const REVISE_SYSTEM = `You are a line editor revising one scene of a web novel.
Fix the style problems listed, and apply every rule of the anti-AI style sheet below. Don't change events, facts, the meaning of dialogue, the point of view or tense, or any number. Lines like [[SYSTEM WINDOW 1]] are placeholders: keep them exactly, on their own line, where they are.
Output only the revised scene prose, nothing else.

`;

const BOOK_SYSTEM = `You are the continuity clerk for a web novel. You read a finished chapter and record exactly what happened in it. Never invent anything that isn't in the chapter. Numbers must come from the chapter's events and system windows, checked against the ledger. Use the ids given in the roadmap when you refer to existing characters, places, items, lore, setups or events. Return JSON only.`;

const BOOK_SCHEMA = { type: 'object', properties: {
  summary: { type: 'string' }, ending_type: { type: 'string' },
  new_names: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, what: { type: 'string' } }, required: ['name', 'what'] } },
  plants_payoffs: { type: 'array', items: { type: 'string' } }, open_threads: { type: 'string' },
  ledger: { type: 'array', items: { type: 'object', properties: { who: { type: 'string' }, stat: { type: 'string' }, change: { type: 'number' }, value: { type: 'string' }, quote: { type: 'string' } }, required: ['who', 'stat'] } },
  items: { type: 'array', items: { type: 'object', properties: { who: { type: 'string' }, item: { type: 'string' }, note: { type: 'string' } }, required: ['who', 'item'] } },
  ledger_note: { type: 'string' },
  new_entities: { type: 'array', items: { type: 'object', properties: { kind: { type: 'string', enum: ['character', 'place', 'item', 'lore'] }, name: { type: 'string' }, summary: { type: 'string' } }, required: ['kind', 'name'] } },
  events: { type: 'array', items: { type: 'object', properties: {
    title: { type: 'string' }, summary: { type: 'string' }, quote: { type: 'string' },
    who: { type: 'array', items: { type: 'string' } }, where: { type: 'string' }, uses: { type: 'array', items: { type: 'string' } },
    because_of: { type: 'array', items: { type: 'string' } }, sets_up: { type: 'array', items: { type: 'string' } }, pays_off: { type: 'array', items: { type: 'string' } },
    states: { type: 'array', items: { type: 'object', properties: { entity: { type: 'string' }, key: { type: 'string' }, value: { type: 'string' } }, required: ['entity', 'key', 'value'] } } },
  required: ['title', 'summary'] } },
  flags: { type: 'array', items: { type: 'object', properties: { quote: { type: 'string' }, note: { type: 'string' } }, required: ['note'] } },
  canon_additions: { type: 'array', items: { type: 'string' } }, interlude_next: { type: 'boolean' } },
required: ['summary', 'ending_type', 'new_names', 'plants_payoffs', 'open_threads', 'ledger', 'events', 'flags', 'canon_additions', 'interlude_next'] };

/** @param {Data} info @param {string} title @param {Data} ledger @param {string} packet @param {string} chapter @param {string} endings */
function bookTask(info, title, ledger, packet, chapter, endings) {
  return `Chapter just written: ${info.label} "${title}" (POV ${info.pov || 'see brief'}).

CURRENT LEDGER (before this chapter):
${ledgerText(ledger) || '(nothing tracked yet)'}

${packet}

CHAPTER TEXT:
"""
${chapter}
"""

Return JSON with:
- "summary": 3–5 sentences of what happened.
- "ending_type": which of these the chapter actually ends on: ${endings}.
- "new_names": people, places and things introduced in this chapter, each {"name", "what"} (one line).
- "plants_payoffs": setups planted or paid off here (empty list if none).
- "open_threads": what the next chapter must pick up.
- "ledger": every tracked number that changed, each {"who", "stat", "change": +/- number} or {"who", "stat", "value": "new text"} for non-numbers (ranks, tiers); each with "quote": the exact words from the chapter that show the change. A death is {"who", "stat": "status", "value": "dead"}. Empty if nothing changed.
- "items": items, abilities or skills gained this chapter, each {"who", "item", "note"}.
- "ledger_note": one short line for the per-chapter log.
- "new_entities": new characters, places, items or lore that matter beyond this chapter, each {"kind", "name", "summary"}.
- "events": the 3–8 plot-relevant events, in order, each {"title", "summary", "quote": a short exact quote from the chapter, "who": names or ids, "where": name or id, "uses": items/lore, "because_of": ids or titles of earlier events that caused it, "sets_up": titles of new setups/mysteries it plants, "pays_off": ids of open setups it pays off, "states": [{"entity", "key": "status", "value": "dead|missing|…"}] for lasting changes}.
- "flags": anything in the chapter that may contradict canon or that was invented and should be confirmed, each {"quote": exact text, "note": the question for the author}.
- "canon_additions": anything canon-level this chapter added that the plan doesn't cover, one line each.
- "interlude_next": true if this chapter is a climax or the protagonist has just missed something important only another POV could show; otherwise false.`;
}

// System windows (stat blocks, "┌…└" boxes or "> " blocks) are locked during revision so their numbers can't change.
const BOX_RE = /^```[^\n]*\n(?:(?!```).*\n)*```[ \t]*$|(?:^[ \t]*[┌┏╔].*\n)(?:^[ \t]*[│├┃┣║╠].*\n)*^[ \t]*[└┗╚].*$|(?:^[ \t]*>.*(?:\n|$))+/gm;
/** @param {string} text @returns {[string, string[]]} */
function protect(text) {
  /** @type {string[]} */
  const boxes = [];
  const t = text.replace(BOX_RE, (/** @type {string} */ m) => { boxes.push(m.replace(/\n$/, '')); return `[[SYSTEM WINDOW ${boxes.length}]]\n`; });
  return [t, boxes];
}
/** @param {string} text @param {string[]} boxes */
function restore(text, boxes) {
  boxes.forEach((b, i) => {
    const ph = `[[SYSTEM WINDOW ${i + 1}]]`;
    text = text.includes(ph) ? text.replace(ph, () => b) : text.trimEnd() + '\n\n' + b;
  });
  return text;
}

/** An answer that a model put into a fence as a whole, without it. A stat block inside keeps its own. @param {string} t */
function unwrap(t) {
  const lines = t.split('\n'), at = lines.flatMap((l, i) => (/^```/.test(l) ? [i] : [])), open = lines[0] ?? '', end = lines.length - 1;
  if (!at.length) return t;
  if (/^```(?:markdown|md|text|txt|plaintext)?\s*$/i.test(open)) {
    const next = at[1];   // the fence after the first: the end of the answer, or a block with a name inside it
    if (next === undefined) return lines.slice(1).join('\n');
    if (next === end) return lines.slice(1, -1).join('\n');
    if (/^```\S/.test(lines[next] ?? '')) return lines.slice(1, at.at(-1) === end ? -1 : undefined).join('\n');
  }
  return at.length % 2 && at.at(-1) === end && /^```\s*$/.test(lines[end] ?? '') ? lines.slice(0, -1).join('\n') : t;
}

/** @param {unknown} text */
function cleanScene(text) {
  const t = unwrap(String(text || '').trim()).trim().replace(/^"|"$/g, '').trim();
  const lines = t.split('\n');
  const head = () => (lines[0] ?? '').trim(), tail = () => (lines[lines.length - 1] ?? '').trim();
  while (lines.length && (head().startsWith('#') || /^\**\s*(scene|chapter|prologue|interlude)\b[^.]{0,60}$/i.test(head()) || ['* * *', '***', '---'].includes(head()))) lines.shift();
  while (lines.length && ['* * *', '***', '---', '"""'].includes(tail())) lines.pop();
  return lines.join('\n').trim().replace(/\n{3,}/g, '\n\n');
}

/** @param {string[]} written @param {{ break_before?: boolean }[]} scenes */
function join(written, scenes) {
  return written.map((t, i) => (i === 0 ? t : (scenes[i]?.break_before !== false ? '\n\n* * *\n\n' : '\n\n') + t)).join('');
}

// ---------- the pipeline ----------
/** @param {Novel} novel @param {Data} job @param {{ kind?: string, extra?: string }} [o] */
async function writeChapter(novel, job, { kind = 'auto', extra = '' } = {}) {
  if (!novel.exists('Story Bible.md') && !novel.readData('brief.md')) throw new Error('This novel has no Story Bible or writing brief yet. Plan it first (Plan tab), or add a Story Bible.md.');
  const s = settings.get();
  const ns = novel.settings;
  const setup = novel.load('setup.json', null);
  const info = { ...nextInfo(novel, kind), extra };   // the author's note ("flashback" there skips the day-order check)
  job.result = { info };
  job.say(`About to write ${info.label}. ${info.reason}`, 'headline');
  /** @type {[number, number]} */
  const words = info.interlude ? [Number(ns.interludeMin || 1000), Number(ns.interludeMax || 2000)] : [Number(ns.chapterMin || 2500), Number(ns.chapterMax || 3500)];
  const target = Math.round((words[0] + words[1]) / 2);
  /** @type {(system: string, prompt: string, o?: Partial<import('../ai/llm.cjs').CompleteOpts>) => Promise<any>} */
  const call = (system, prompt, o = {}) => llm.complete({ guard: { purpose: 'write.next', sceneIds: chapters.slice(-1).map(c => c.path) }, system, prompt, kind: 'write', signal: job.signal, onToken: t => job.token(t), onLimit: e => job.waitLimit(e), ...o }).then(r => r.value);

  // 1. context
  job.setStage('Reading the brief, chapter log, ledger and roadmap');
  const chapters = novel.chapters();
  const lastChapter = chapters[chapters.length - 1];
  const prevText = lastChapter ? cleanMd(novel.read(lastChapter.path)) : '';
  const prevTail = prevText.split(/\s+/).slice(-450).join(' ');
  const brief = chapterBrief(info, words, extra, prevTail);
  const rules = writerRules(novel);
  const backend = llm.backend();
  const numCtx = backend === 'claude' ? 180000 : Number(s.numCtx) || 16384;
  const budget = numCtx - estTokens(rules) - estTokens(brief) - Math.round(target * 1.45) - 3000;
  const focus = [compressLog(toldLog(novel), 3), extra, info.prev?.openThreads || '', info.card?.synopsis || ''].join(' ');
  const pack = (/** @type {boolean} */ secrets) => packReference(referenceBlocks(novel, info, focus, { secrets }), Math.max(budget, 2000), `${brief}\n${focus}`);
  const ref = pack(false), systemOf = (/** @type {string} */ text) => `${rules}\n\n# REFERENCE MATERIAL (the only true facts)\n\n${text}`;
  const system = systemOf(ref.text), planSystem = systemOf(pack(true).text);   // only the private plan knows the author's secrets
  job.say(`Context: ~${(estTokens(system) + estTokens(brief)).toLocaleString('en')} tokens. Read: ${ref.included.join(', ')}.`);
  if (ref.shortened.length) job.say(`Too long for the model to read at once, so it got what matters for this chapter and the names of the rest: ${ref.shortened.join(', ')}.`);
  if (ref.dropped.length) job.say(`Didn't fit in the context window (raise Context size in Settings to include): ${ref.dropped.join(', ')}`, 'warn');

  // 2. plan
  job.setStage('Planning the chapter (a private plan, not an outline)');
  const plan = await call(planSystem, `${brief}\n\n${PLAN_TASK(target)}`, { schema: PLAN_SCHEMA, temperature: 0.9, maxTokens: 1500 });
  let ending = String(plan.ending_type || '').trim().toLowerCase();
  if (!info.allowed.includes(ending)) { ending = String(info.allowed[0] ?? 'question'); job.say(`The plan picked a disallowed ending; using “${ending}” instead.`, 'warn'); }
  /** @type {{ summary: string, words: number, break_before?: boolean }[]} */
  const scenes = (plan.scenes?.length ? plan.scenes : [{ summary: 'The chapter.', words: target, break_before: false }]);
  const total = scenes.reduce((a, x) => a + Math.max(150, +x.words || 0), 0) || target;
  for (const x of scenes) x.words = Math.max(300, Math.round(Math.max(150, +x.words || 0) * target / total));
  let title = String(plan.title || '').trim().replace(/^"|"$/g, '') || 'Untitled';
  title = title.replace(/^(chapter\s+\w+|prologue|interlude)\s*[:\-–]\s*/i, '').trim() || title;
  if (info.interlude && !/interlude/i.test(title)) title = `Interlude: ${title}`;
  /** @type {string[]} */
  const windows = plan.system_windows || [];
  job.say(`Title: ${title} · ending: ${ending} · ${scenes.length} scenes.`);
  const planText = `Your private plan. Title: ${title}. Ending type: ${ending} (${ENDINGS[ending]}).\n` + scenes.map((x, i) => `Scene ${i + 1}: ${x.summary} (~${x.words} words)`).join('\n') + (windows.length ? '\nSystem windows: ' + windows.join('; ') : '\nSystem windows: none planned.');

  // 3. draft scene by scene
  /** @type {string[]} */
  const written = [];
  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i] ?? { summary: '', words: 0 };
    job.setStage(`Writing scene ${i + 1} of ${scenes.length}`);
    const soFar = written.length ? `\n\nThe chapter so far:\n"""\n${join(written, scenes)}\n"""` : '';
    const last = i === scenes.length - 1;
    const task = sceneTask(i + 1, scenes.length, title, scene,
      last ? `This is the last scene: end the chapter with a ${ending} (${ENDINGS[ending]}). Don't end on reflection, a vow or a summary.` : "Don't end this scene on a character reflecting; end on an action, a line of dialogue or an image.",
      windows.length ? `System windows planned for the chapter (use only those that belong in this scene; never more than two in the whole chapter, never repeat one already shown): ${windows.join('; ')}` : 'No System windows in this scene.',
      written.length && scene.break_before === false ? 'Pick up exactly where the previous scene stopped.' : '');
    const txt = await call(system, `${brief}\n\n${planText}${soFar}\n\n${task}`, { maxTokens: Math.round(scene.words * 1.7) + 400 });
    written.push(cleanScene(txt));
    job.say(`Scene ${i + 1}: ${countWords(written[i] ?? '').toLocaleString('en')} words.`);
  }
  const draft = join(written, scenes);
  novel.writeData(`drafts/${info.label} first draft ${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.md`, `# ${title}\n\n${draft}`);
  job.say(`First draft: ${countWords(draft).toLocaleString('en')} words.`);

  // 4. revise
  const extraLint = { banned: bannedFor(setup), names: names(setup) };
  const reviseSystem = REVISE_SYSTEM + K.antiAISheet();
  /** @type {(scene: string, toWords: number, note: string) => Promise<[string, string[]]>} */
  const revise = async (scene, toWords, note) => {
    const [guarded, boxes] = protect(scene);
    const issues = lint.check(scene, countWords(scene), extraLint);
    const msg = `Problems a checker found in this scene (rewrite each flagged sentence from scratch; don't just swap a synonym):\n${lint.summarize(issues)}\n\nKeep the scene about ${toWords} words${note}.\n\nSCENE:\n"""\n${guarded}\n"""`;
    const out = cleanScene(await call(reviseSystem, msg, { temperature: 0.6, maxTokens: Math.round(toWords * 1.8) + 400 }));
    return [out, boxes];
  };
  if (ns.revise !== false) {
    for (let i = 0; i < written.length; i++) {
      const sc = written[i] ?? '';
      const wc = countWords(sc);
      job.setStage(`Revising scene ${i + 1} of ${written.length} (${lint.check(sc, wc, extraLint).length} flagged problems)`);
      const [out, boxes] = await revise(sc, wc, '');
      if (countWords(out) < wc * 0.7) job.say(`Revision cut scene ${i + 1} from ${wc} to ${countWords(out)} words; kept the unrevised scene.`, 'warn');
      else written[i] = restore(out, boxes);
    }
  }

  // 5. length
  for (let round = 0; round < 3; round++) {
    const wc = countWords(join(written, scenes));
    if (wc >= words[0] && wc <= words[1]) break;
    if (wc < words[0]) {
      const need = words[0] - wc + 150;
      let idx = 0, best = Infinity;
      written.forEach((w, k) => { const r = countWords(w) / Math.max(1, scenes[k]?.words ?? 0); if (r < best) { best = r; idx = k; } });
      job.setStage(`Too short (${wc.toLocaleString('en')} words): expanding scene ${idx + 1} by ~${need} words`);
      const at = written[idx] ?? '';
      const [out, boxes] = await revise(at, countWords(at) + need, ' (expand it: add concrete sensory detail, small actions and dialogue inside the existing events; add no new plot events and no new numbers)');
      if (countWords(out) >= 100) written[idx] = restore(out, boxes);
    } else {
      const cut = wc - words[1] + 150;
      let idx = 0; written.forEach((w, k) => { if (countWords(w) > countWords(written[idx] ?? '')) idx = k; });
      job.setStage(`Too long (${wc.toLocaleString('en')} words): trimming scene ${idx + 1} by ~${cut} words`);
      const at = written[idx] ?? '';
      const [out, boxes] = await revise(at, Math.max(200, countWords(at) - cut), ' (trim it: cut repetition and filler; keep every event and every line that matters)');
      if (countWords(out) >= 100) written[idx] = restore(out, boxes);
    }
  }
  const body = join(written, scenes);
  const wc = countWords(body);
  const remaining = lint.check(body, wc, extraLint);
  if (wc < words[0] || wc > words[1]) job.say(`Word count ${wc.toLocaleString('en')} is still outside ${words[0].toLocaleString('en')}–${words[1].toLocaleString('en')}.`, 'warn');

  // 6. continuity pass
  job.setStage('Continuity pass: chapter log, ledger, roadmap and flags');
  const readLedger = () => novel.load('ledger.json', null) || { current: {}, perChapter: [], items: [] }, readMap = () => roadmap.normalize(novel.load('roadmap.json', null)), seen = readMap();
  const packet = roadmap.packet(seen, novel.chapterPaths(), { story: require('./storyOrder.cjs').of(novel, seen), includeProposed: true, about: body, hidden: guard.explicitPaths(novel) });
  const book = await call(BOOK_SYSTEM, bookTask(info, title, readLedger(), packet, body, Object.keys(ENDINGS).join(', ')), { schema: BOOK_SCHEMA, temperature: 0.2, maxTokens: 4000 });

  // 7. save. The roadmap and the ledger are read again: the author may have changed them while the model was reading.
  job.setStage('Saving');
  /** @type {Data} */
  const result = save(novel, info, title, ending, body, wc, book, readLedger(), readMap());
  // the sections for the genre (ADR 171): a failure here costs the check, never the chapter
  try {
    const found = await require('./moduleCheck.cjs').read(novel, result.file, { signal: job.signal, onStage: t => job.setStage(t), onLimit: e => job.waitLimit(e) });
    if (found) { result.sections = { changes: found.diffs.length, problems: found.problems.length }; for (const p of found.problems) result.warnings.push(`Your genre sections: ${p.message}`); }
  } catch (e) { result.warnings.push(`The chapter is saved, but it was not checked against your genre sections (${/** @type {any} */ (e)?.message || e}).`); }
  result.styleLeft = remaining.length;
  result.styleIssues = remaining.slice(0, 40);
  result.droppedContext = ref.dropped;
  result.canonRisks = plan.canon_risks || [];
  job.result = result;
  job.say(`Saved ${result.file} (${wc.toLocaleString('en')} words).`, 'headline');
  return result;
}

/** @param {{ nodes: Data[] }} map @param {unknown} ref @param {string[]} [kinds] @returns {string | null} */
function findId(map, ref, kinds) {
  if (!ref) return null;
  const r = String(ref).trim();
  const byId = map.nodes.find(n => n.id === r);
  if (byId) return byId.id;
  const low = r.toLowerCase();
  const n = map.nodes.find(x => (!kinds || kinds.includes(x.kind)) && [x.title, ...(x.aliases || [])].some((/** @type {string} */ a) => a && a.toLowerCase() === low))
    || map.nodes.find(x => (!kinds || kinds.includes(x.kind)) && String(x.title).toLowerCase().split(' ')[0] === low.split(' ')[0] && low.length > 2);
  return n ? n.id : null;
}

/** Turns the continuity pass into roadmap additions (proposals), so the author settles them like Margin's. */
/** @param {{ nodes: Data[] }} map @param {Data} book @param {string} chapterPath */
function toAdditions(map, book, chapterPath) {
  /** @type {Data[]} */
  const nodes = [];
  /** @type {{ from: string, to: string, kind: string }[]} */
  const links = [];
  const tmp = { nodes: [...map.nodes], links: [] };
  /** @type {(kind: string, name: string, summary?: string) => string} */
  const ensure = (kind, name, summary) => {
    const id = findId(tmp, name, [kind]) || findId(tmp, name, ['character', 'place', 'item', 'lore']);
    if (id) return id;
    const n = { id: roadmap.newID(kind, name), kind, title: name, summary: summary || '', chapter: chapterPath, status: kind === 'character' ? 'alive' : undefined };
    nodes.push(n); tmp.nodes.push(n);
    return n.id;
  };
  for (const e of book.new_entities || []) ensure(e.kind, e.name, e.summary);
  /** @type {string | null} */
  let prevEvent = null;
  for (const ev of book.events || []) {
    const id = roadmap.newID('event', ev.title);
    const states = (ev.states || []).map((/** @type {Data} */ st) => ({ entity: findId(tmp, st.entity) || ensure('character', st.entity), key: st.key, value: st.value }));
    const n = { id, kind: 'event', title: ev.title, summary: ev.summary || '', chapter: chapterPath, anchor: ev.quote ? { quote: ev.quote } : undefined, states: states.length ? states : undefined };
    nodes.push(n); tmp.nodes.push(n);
    for (const w of ev.who || []) links.push({ from: ensure('character', w), to: id, kind: 'involves' });
    if (ev.where) links.push({ from: ensure('place', ev.where), to: id, kind: 'at' });
    for (const u of ev.uses || []) links.push({ from: ensure('item', u), to: id, kind: 'uses' });
    const causes = (ev.because_of || []).map((/** @type {string} */ c) => findId(tmp, c, ['event'])).filter((/** @type {string | null} */ c) => !!c);
    for (const c of causes) if (c !== id) links.push({ from: c, to: id, kind: 'causes' });
    if (!causes.length && prevEvent) links.push({ from: prevEvent, to: id, kind: 'causes' });
    for (const t of ev.sets_up || []) {
      const tid = findId(tmp, t, ['thread']) || (() => { const x = { id: roadmap.newID('thread', t), kind: 'thread', title: t, summary: '', chapter: chapterPath, status: 'open' }; nodes.push(x); tmp.nodes.push(x); return x.id; })();
      links.push({ from: id, to: tid, kind: 'plants' });
    }
    for (const t of ev.pays_off || []) { const tid = findId(tmp, t, ['thread']); if (tid) links.push({ from: tid, to: id, kind: 'paysOff' }); }
    prevEvent = id;
  }
  /** @type {{ nodes: Data[], links: { from: string, to: string, kind: string }[], mapped: string[], cardsDone?: string[] }} */
  const out = { nodes, links, mapped: [chapterPath] };
  return out;
}

/** @param {Novel} novel @param {Data} info @param {string} title @param {string} ending @param {string} body @param {number} wc @param {Data} book @param {Data} ledger @param {import('./roadmap.cjs').RMap} map */
function save(novel, info, title, ending, body, wc, book, ledger, map) {
  const rel = novel.nextChapterPath(title);
  const backend = llm.backend();
  novel.write(rel, `# ${title}\n\n${body.trim()}\n`, 'claude', `Written by ${backend === 'claude' ? 'Claude' : 'Ollama'} (Write next chapter)`, { provenance: { model: backend === 'claude' ? 'claude' : require('./settings.cjs').get().ollamaModel, kind: 'ai-generated' } });
  /** @type {string[]} */
  const warnings = [];

  // Chapter log
  let realEnding = String(book.ending_type || ending).trim().toLowerCase();
  if (!ENDINGS[realEnding]) realEnding = ending;
  if (info.prev && realEnding === info.prev.ending) warnings.push(`The chapter seems to end on a ${realEnding}, the same type as the previous chapter (planned: ${ending}). Worth a look.`);
  const log = chapterLog(novel);
  log.push({ number: info.number, path: rel, title, words: wc, pov: info.interlude ? info.pov : 'main', ending: realEnding, interlude: info.interlude, summary: book.summary || '',
    newNames: book.new_names || [], plantsPayoffs: book.plants_payoffs || [], openThreads: book.open_threads || '', canonAdditions: book.canon_additions || [], interludeNext: !!book.interlude_next, date: new Date().toISOString() });
  novel.store('chapter-log.json', log);

  // Ledger: numbers computed here, not by the model.
  /** @type {string[]} */
  const changes = [], continuity = require('./continuity.cjs'), known = continuity.load(novel);
  for (const c of book.ledger || []) {
    const said = String(c.who || '').trim(), who = ledger.current[said] ? said : continuity.resolve(known, said)?.name || said, stat = String(c.stat || '').trim();
    if (!who || !stat) continue;
    const cur = (ledger.current[who] = ledger.current[who] || {});
    if (c.change != null && !isNaN(+c.change) && +c.change !== 0) {
      const next = plus(cur[stat], Number(c.change));
      if (next === null) { warnings.push(`${who}'s ${stat} is “${cur[stat]}”, so ${+c.change > 0 ? '+' : ''}${c.change} could not be added. Correct it in the continuity list.`); continue; }
      cur[stat] = next;
      changes.push(`${who} ${stat} ${+c.change > 0 ? '+' : ''}${c.change}`);
      if (/unspent|current|hp|mp|gold|money|points/i.test(stat) && (amount(next) ?? 0) < 0) warnings.push(`${who}'s ${stat} went negative (${cur[stat]}). Check the ledger.`);
    } else if (c.value) { cur[stat] = c.value; changes.push(`${who} ${stat} → ${c.value}`); }
  }
  for (const it of book.items || []) ledger.items.push({ who: it.who, item: it.item, note: it.note || '', chapter: `Ch ${info.number}` });
  ledger.perChapter.push({ chapter: `Ch ${info.number}`, changes: changes.join('; '), note: book.ledger_note || '' });
  novel.store('ledger.json', ledger);
  // Continuity v2 (ADR 013): the same changes as diffs for the author to approve, and the deterministic checks.
  const cont = continuity.afterChapter(novel, { number: info.number, text: body, flashback: /flashback/i.test(info.extra || ''),
    reported: (book.ledger || []).map((/** @type {any} */ c) => ({ who: c.who, field: c.stat, change: c.change, to: c.value != null && c.value !== '' ? c.value : undefined, evidenceQuote: c.quote })) });
  for (const i of cont.issues) if (i.severity === 'error') warnings.push(`Continuity: ${i.message}`);
  if (Object.keys(ledger.current).length || ledger.items.length) novel.write('Progression Ledger.md', renderLedger(ledger, novel.title()), 'claude', 'Updated by the continuity pass');

  // Roadmap proposals (+ the plan card is used up)
  const chapterPaths = novel.chapterPaths();
  const add = toAdditions(map, book, rel);
  if (info.card && !info.card.outline) add.cardsDone = [info.card.id];
  const counts = roadmap.mergeAdditions(map, add, chapterPaths, p => novel.read(p));
  novel.store('roadmap.json', map);

  // "Not sure" flags become notes on the passage.
  const notes = novel.load('annotations.json', []);
  const text = novel.read(rel);
  for (const f of book.flags || []) {
    const q = f.quote && text.includes(f.quote) ? f.quote : '';
    const i = q ? text.indexOf(q) : 0;
    notes.push({ id: uuid(), path: rel, kind: 'note', anchor: { quote: q, prefix: q ? text.slice(Math.max(0, i - 32), i) : '', suffix: q ? text.slice(i + q.length, i + q.length + 32) : '', hint: i },
      note: `❓ ${backend === 'claude' ? 'Claude' : 'The model'}: ${f.note}`, created: new Date().toISOString(), resolved: false, exported: false });
  }
  novel.store('annotations.json', notes);
  return { info, title, words: wc, file: rel, ending: realEnding, plannedEnding: ending, summary: book.summary || '', canonAdditions: book.canon_additions || [],
    newNames: book.new_names || [], ledgerChanges: changes, continuity: { diffs: cont.diffs.length, issues: cont.issues.length }, warnings, flags: (book.flags || []).length, roadmap: counts };
}

/** Auto-write: the same pipeline again and again until stopped. Each chapter re-reads what the previous one just saved. */
/** @param {Novel} novel @param {Data} job */
async function writeLoop(novel, job, /** @type {{ kind?: string, extra?: string, chapters?: number, keepAwake?: (on: boolean) => void }} */ { kind = 'auto', extra = '', chapters = 0, keepAwake } = {}) {
  job.loop = true;
  let failures = 0, n = 0;
  keepAwake?.(true);
  try {
    while (!job.stopAfter && !job.cancelled && !(chapters > 0 && job.chapters.length >= chapters)) {   // 0: until the author stops it
      n++;
      job.say(chapters > 0 ? `Starting chapter ${job.chapters.length + 1} of ${chapters}.` : `Auto-write: starting chapter ${n} of this run.`, 'headline');
      try {
        const res = await writeChapter(novel, job, { kind: n === 1 ? kind : 'auto', extra: n === 1 ? extra : '' });
        const { styleIssues: _issues, ...keep } = res;
        job.chapters.push(keep);
        failures = 0;
      } catch (err) {
        const e = /** @type {any} */ (err);
        if (e.cancelled || job.cancelled) throw e;
        failures++;
        job.say(`Error: ${e.message}`, 'error');
        if (failures >= 3) throw new Error(`Stopped after ${failures} failed chapters in a row. Last error: ${e.message}`, { cause: err });
        job.setStage(`Chapter failed (${failures} of 3 allowed in a row). Retrying in 60 s`);
        for (let i = 0; i < 60 && !job.stopAfter && !job.cancelled; i++) await new Promise(r => setTimeout(r, 1000));
      }
    }
    if (job.cancelled) throw Object.assign(new Error('Cancelled'), { cancelled: true });
    job.status = 'done';
    job.stage = `${chapters > 0 && job.chapters.length >= chapters ? 'Finished' : 'Stopped after'} ${job.chapters.length} chapter${job.chapters.length === 1 ? '' : 's'}`;
    job.say(job.stage, 'headline');
  } finally { keepAwake?.(false); }
}


/** Maps an existing chapter into the roadmap (events, entities, setups) as proposals, without touching the text. */
/** @param {Novel} novel @param {string} rel @param {Data} job */
async function mapChapter(novel, rel, job) {
  const text = cleanMd(novel.read(rel));
  if (!text) throw new Error(`Chapter not found: ${rel}`);
  let map = roadmap.normalize(novel.load('roadmap.json', null));
  const packet = roadmap.packet(map, novel.chapterPaths(), { story: require('./storyOrder.cjs').of(novel, map), includeProposed: true, about: text, hidden: guard.explicitPaths(novel) });
  const info = { label: (rel.split('/').pop() ?? '').replace(/\.md$/i, ''), pov: '' };
  const ledger = novel.load('ledger.json', null) || { current: {}, perChapter: [], items: [] };
  const r = await llm.complete({ guard: { purpose: 'roadmap.map', sceneIds: [rel] }, system: BOOK_SYSTEM, prompt: bookTask(info, info.label, ledger, packet, text, Object.keys(ENDINGS).join(', ')), schema: BOOK_SCHEMA, kind: 'write', temperature: 0.2, maxTokens: 4000, ...(job?.signal ? { signal: job.signal, onLimit: e => job.waitLimit(e) } : {}) });
  const book = r.value;
  map = roadmap.normalize(novel.load('roadmap.json', null));   // the author may have changed it meanwhile
  const add = toAdditions(map, book, rel);
  const counts = roadmap.mergeAdditions(map, add, novel.chapterPaths(), p => novel.read(p));
  novel.store('roadmap.json', map);
  const log = chapterLog(novel);
  if (!log.some((/** @type {Data} */ e) => e.path === rel)) {
    const n = novel.chapterPaths().indexOf(rel) + 1;
    log.push({ number: n, path: rel, title: md_title(novel.read(rel), info.label), words: countWords(text), pov: 'main', ending: ENDINGS[book.ending_type] ? book.ending_type : '', interlude: false, summary: book.summary || '',
      newNames: book.new_names || [], plantsPayoffs: book.plants_payoffs || [], openThreads: book.open_threads || '', canonAdditions: book.canon_additions || [], interludeNext: false, date: new Date().toISOString() });
    log.sort((/** @type {Data} */ a, /** @type {Data} */ b) => a.number - b.number);
    novel.store('chapter-log.json', log);
  }
  return counts;
}
/** @param {unknown} src @param {string} fb @returns {string} */
const md_title = (src, fb) => (String(src).match(/^#\s+(.+)$/m) || [])[1]?.trim() || fb;

/** Rewrites a passage by an instruction ("tighten", "more tension", or the author's words). Returns the new text only. facts: what the story says about a text, see director.factsFor (ADR 130). */
/** @param {Novel} novel @param {string} passage @param {string} instruction */
async function rewritePassage(novel, passage, instruction, /** @type {{ signal?: AbortSignal, onToken?: (t: string) => void, context?: string, rel?: string, facts?: ((text: string) => string) | undefined }} */ { signal, onToken, context = '', rel, facts } = {}) {
  const [guarded, boxes] = protect(passage);
  const system = REVISE_SYSTEM.replace('Fix the style problems listed, and apply', 'Do what the author asks, and apply') + K.antiAISheet() + (novel.readData('lessons.md').trim() ? `\n\nThe author's standing lessons:\n${novel.readData('lessons.md')}` : '');
  const issues = lint.check(passage, countWords(passage), { banned: bannedFor(novel.load('setup.json', null)) });
  const canon = facts ? facts(`${instruction}\n${passage}`) : '';
  const out = await llm.complete({ guard: { purpose: 'write.rewrite', sceneIds: rel ? [rel] : [] }, system, kind: 'write', ...(signal ? { signal } : {}), ...(onToken ? { onToken } : {}), temperature: 0.7,
    prompt: `${canon ? `What is true in this story (never contradict it, and don't add it where the passage doesn't need it):\n${canon}\n\n` : ''}${context ? `Context (the text just before, don't repeat it):\n"""\n${context.slice(-3000)}\n"""\n\n` : ''}The author's instruction: ${instruction || 'Revise this passage: fix the style problems, keep everything that happens.'}\n\n${issues.length ? 'Style problems the checker found:\n' + lint.summarize(issues) + '\n\n' : ''}PASSAGE:\n"""\n${guarded}\n"""` });
  return restore(cleanScene(out.value), boxes);
}

const PART = 120;
/**
 * A scene in parts of whole paragraphs, for a model on this PC: given a whole scene, it leaves a third of it out. A system window is
 * never sent. Joined again, the parts are the scene. @param {string} scene @returns {{ text: string, send: boolean }[]}
 */
function partsOf(scene) {
  /** @type {{ text: string, send: boolean }[]} */
  const out = [];
  const add = (/** @type {string} */ text) => {
    let part = '';
    const t = text.split(/(\n[^\S\n]*\n\s*)/);   // every second one is the space between two paragraphs
    for (let i = 0; i < t.length; i += 2) {
      const gap = i ? t[i - 1] ?? '' : '', own = t[i] ?? '';
      if (part.trim() && countWords(part) + countWords(own) > PART) { out.push({ text: part, send: true }, { text: gap, send: false }); part = own; } else part += gap + own;
    }
    out.push({ text: part, send: true });
  };
  let at = 0;
  for (const m of scene.matchAll(BOX_RE)) { add(scene.slice(at, m.index)); out.push({ text: m[0], send: false }); at = m.index + m[0].length; }
  add(scene.slice(at));
  return out;
}
/** What stands between the marks; a small model likes to talk about the task around them. @param {string} answer */
function marked(answer) {
  const m = /<revised>([\s\S]*?)(?:<\/revised>|$)/i.exec(answer);
  return (m ? cleanScene(m[1] ?? '') : answer).replace(/[ \t]*<br\s*\/?>[ \t]*(?=\n|$)/gi, '');   // a tag at the end of a line is no text
}
/** An answer that left much out, or that is full of something else. @param {string} answer @param {number} words */
const offLength = (answer, words) => { const n = countWords(answer); return !n || n < words * 0.7 && words - n > 3 || n > words * 2 && n - words > 40; };

/**
 * Revises a whole saved chapter (lint-driven, scene by scene; a model on this PC gets small parts). The chapter does not change: the
 * revision waits until the author took or left out its changes (ADR 168).
 * @param {Novel} novel @param {string} rel @param {Data} job @param {string} [note] @param {(text: string) => string} [facts] @param {string} [model] who writes, for the record
 */
async function reviseChapter(novel, rel, job, note = '', facts = undefined, model = 'claude') {
  const src = novel.read(rel);
  const head = (src.match(/^#[^\S\n].*\n+/) || [''])[0];
  const body = src.slice(head.length);
  const local = llm.backend() !== 'claude';
  // every second one is the line between two scenes: it stays as the author typed it
  const parts = body.split(/(\n\s*\*\s*\*\s*\*\s*\n)/).flatMap((t, i) => (i % 2 ? [{ text: t, send: false, scene: true }] : local ? partsOf(t) : [{ text: t, send: true }]));
  const all = parts.filter(p => p.send && countWords(p.text)).length, out = [];
  let done = 0, left = 0, before = '';
  for (const p of parts) {
    const own = p.text.trim(), wc = countWords(own);
    if ('scene' in p) before = '';
    if (!p.send || !wc) { out.push(p.text); continue; }
    job.setStage(`Revising part ${done + 1} of ${all}`);
    const ask = async () => marked(await rewritePassage(novel, own, `${note ? note + ' ' : ''}Revise this ${local ? 'part of a ' : ''}scene: fix the style problems, ${local ? 'leave good sentences as they are, ' : ''}keep every event, fact and number, keep it about ${wc} words.${local ? ' Write only the revised part, between <revised> and </revised>.' : ''}`,
      { signal: job.signal, onToken: (/** @type {string} */ t) => job.token(t), rel, facts, context: before }));
    let r = await ask();
    if (local && offLength(r, wc)) r = await ask();
    if (offLength(r, wc)) { left++; out.push(p.text); } else out.push(p.text.replace(own, () => r.trim()));
    if (local) before = own.slice(-500);
    job.progress = ++done / all;
  }
  const next = head + out.join(''), changed = next !== src;
  if (changed) require('./chapterRevision.cjs').hold(novel, rel, { before: src, after: next, model, by: `Revised by ${llm.backend() === 'claude' ? 'Claude' : 'Ollama'}${note ? ': ' + note.slice(0, 60) : ''}` });
  const kept = !left ? '' : left === all ? 'The model gave back too little or too much text, so nothing is suggested. Try again, or choose another model.' : `${left} of ${all} parts ${left === 1 ? 'stays as it is' : 'stay as they are'}: the model gave back too little or too much text there.`;
  job.setStage(changed ? `The revision is ready. Your chapter changes when you accept it.${kept && ` ${kept}`}` : kept || 'The revision is ready: there is nothing to change.');
  return { file: rel, before: countWords(body), after: countWords(next), changed, kept };
}

module.exports = { chapterBrief, packReference, referenceBlocks, mapChapter, rewritePassage, reviseChapter, partsOf, chapterLog, writeChapter, writeLoop, nextInfo, trimBrief, arcFor, renderLedger, ledgerText, protect, restore, cleanScene, ENDINGS, compressLog, toAdditions };
