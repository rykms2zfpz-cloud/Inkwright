// Talk to a character as they are in chapter N (ADR 144). What they know is put together here: their sheet, their codex
// entry and numbers as of that chapter, and the summaries of the chapters they were in up to it. Later chapters, and those
// they were not in, are not in the prompt at all, so they can't slip out. A model on this PC plays them. Nothing they say
// reaches the novel unless the author pins it.
//
// Kept per character and chapter in `.margin/inkwright/character-talk.json`, by the chapter's file, so a talk stays with its
// chapter when others are renamed or deleted. Talks from before 1.20 are kept by number and are read as what they were.
const { appError } = require('../storage/atomic.cjs');
const { EXPLICIT } = require('../ai/explicitWords.cjs');
const { ranges } = require('./names.cjs');
const { byFile } = require('./talkKeys.cjs');

const FILE = 'inkwright/character-talk.json';
const HISTORY = 16;       // messages the model sees
const KEEP = 200;         // messages kept per talk
const FULL = 10;          // the newest chapters with their whole summary; older ones with the first sentence
const LIVED = 12000;      // characters of what they lived through
const LINES = 6;          // of their own lines, for the voice

const clean = (/** @type {any} */ s, n = 4000) => String(s ?? '').trim().slice(0, n);
/** @param {any} novel @param {string} id @param {number} chapter */
const key = (novel, id, chapter) => `${id}@${(chapter && novel.chapterPaths()[chapter - 1]) || chapter}`;

/** @param {any} novel */
const loadAll = novel => byFile(/** @type {Record<string, any[]>} */ (novel.load(FILE, null)?.talks || {}), novel.chapterPaths());
/** @param {any} novel @param {string} id @param {number} chapter @returns {any[]} */
const thread = (novel, id, chapter) => loadAll(novel)[key(novel, id, chapter)] || [];
/** @param {any} novel @param {string} id @param {number} chapter @param {any[]} list */
function keep(novel, id, chapter, list) {
  const all = loadAll(novel);
  if (list.length) all[key(novel, id, chapter)] = list.slice(-KEEP); else delete all[key(novel, id, chapter)];
  novel.store(FILE, { version: 1, talks: all });
  return list.slice(-KEEP);
}
/** @param {any} novel @param {string} id @param {number} chapter */
const clear = (novel, id, chapter) => keep(novel, id, chapter, []);

/** @type {WeakMap<any, Map<string, { file: string, lines: string[] | null }>>} */
const seen = new WeakMap();
/**
 * The short paragraphs of a chapter in which they are named and somebody speaks (how they talk); null when they are not in it.
 * Read again only when the file changed: a long novel has hundreds of them before chapter N.
 * @param {any} novel @param {string} rel @param {string[]} names
 */
function inChapter(novel, rel, names) {
  let file = '';
  try { const s = require('fs').statSync(novel.abs(rel)); file = `${s.size}:${s.mtimeMs}`; } catch { /* reading it says what is wrong */ }
  if (!seen.has(novel)) seen.set(novel, new Map());
  const all = /** @type {Map<string, any>} */ (seen.get(novel)), id = `${rel}\n${names.join('\n')}`, have = all.get(id);
  if (have && file && have.file === file) return have.lines;
  const text = novel.read(rel).replace(/^#.*\n+/, '');
  const lines = !ranges(text, names).length ? null
    : text.split(/\n\s*\n/).map((/** @type {string} */ p) => p.trim()).filter((/** @type {string} */ p) => p.length < 300 && /[“"„«]/.test(p) && ranges(p, names).length > 0 && !EXPLICIT.test(p)).slice(-LINES);
  all.set(id, { file, lines });
  return lines;
}

/**
 * Who they are at a chapter, as prompt text, and how much of the story that covers.
 * @param {any} novel @param {string} id @param {number} chapter @param {any} lib the template library
 * @returns {{ name: string, text: string, knows: { chapters: number, without: number[] } }} without: chapters they are in that have no summary to go by
 */
function background(novel, id, chapter, lib) {
  const sheets = require('../builders/sheets.cjs');
  const s = sheets.get(novel, id);
  if (!s) throw appError('CAST_NONE', `There is no character with the id "${id}".`);
  const names = [s.name, ...(s.aliases || [])].map(String);
  /** @type {Map<string, any>} */
  const log = new Map(require('./summary.cjs').forClaude(novel, novel.load('chapter-log.json', []) || []).map((/** @type {any} */ e) => [e.path, e]));
  /** @type {Record<string, string> | null} */
  let levels = null;
  try { levels = require('../ai/guard.cjs').load(novel).files; } catch { /* damaged list: every chapter counts as explicit */ }
  const { WITHHELD } = require('./summary.cjs');
  /** @type {{ n: number, title: string, summary: string }[]} */
  const lived = [];
  /** @type {number[]} */
  const without = [];
  /** @type {string[]} */
  let lines = [];
  for (const [i, c] of novel.chapters().entries()) {
    const n = i + 1;
    if (n > chapter) break;
    const said = inChapter(novel, c.path, names);
    if (!said) continue;
    const e = log.get(c.path);
    if (e?.summary && e.summary !== WITHHELD) lived.push({ n, title: String(e.title || c.title || ''), summary: String(e.summary) }); else without.push(n);
    // short paragraphs in which they are named and somebody speaks: how they talk
    if (levels && levels[c.path] !== 'sexual') lines = [...lines, ...said].slice(-LINES);
  }
  let room = LIVED;
  const story = lived.map((e, i) => `- Chapter ${e.n}, ${e.title}: ${i < lived.length - FULL ? e.summary.split(/(?<=[.!?])\s/)[0] : e.summary}`).reverse()
    .filter(l => (room -= l.length) > 0).reverse();   // the oldest go first when it is too much
  const others = new Map(sheets.list(novel).map(o => [o.id, o.name]));
  const relations = (s.relations || []).filter((/** @type {any} */ r) => (r.fromChapter || 0) <= chapter && others.has(r.to))
    .map((/** @type {any} */ r) => `${others.get(r.to)}: ${lib.relations.get(r.type)?.name || r.type}${r.strength ? `, feeling ${r.strength > 0 ? '+' : ''}${r.strength} from -5 (hate) to 5 (love)` : ''}`);
  const entry = (novel.load(sheets.CODEX, []) || []).find((/** @type {any} */ e) => e.sheetId === s.id || String(e.name).toLowerCase() === String(s.name).toLowerCase());
  const codex = entry ? require('./codex.cjs').textFor(entry, chapter) : '';
  let numbers = '';
  try { numbers = String(sheets.resolve(novel, id, chapter, lib).block || '').replace(/^```stat-status\n|\n```$/g, ''); } catch { /* a sheet with a fault in it can still talk */ }
  // "Change:" says where the author wants to take them; they don't know that
  const portrayal = require('../builders/psych.cjs').card(s, lib).replace(/ Change: .*?(?= Avoid: |$)/s, '');
  const part = (/** @type {string} */ title, /** @type {string} */ body) => (body.trim() ? `${title}\n${body.trim()}` : '');
  const text = [
    part('WHO YOU ARE:', [`Name: ${names.join(', also called ')}`, s.role && `Role: ${s.role}`, s.age != null && `Age: ${s.age}`, sheets.appearance(s, lib), codex, portrayal].filter(Boolean).join('\n').slice(0, 5000)),
    part('WHAT YOU ARE TO OTHERS:', relations.join('\n')),
    part('YOUR NUMBERS NOW (only if this world has them):', numbers.slice(0, 1500)),
    part(`WHAT YOU LIVED THROUGH, up to chapter ${chapter} (the author's summaries of the chapters you are in; you know only what you saw, heard or were told):`, story.join('\n')),
    part('HOW YOU SOUND (from the book):', lines.join('\n')),
  ].filter(Boolean).join('\n\n');
  return { name: s.name, text, knows: { chapters: lived.length, without } };
}

/** @param {string} name @param {number} chapter */
const rules = (name, chapter) => `You are ${name}, a character in a novel, ${chapter ? `at the end of chapter ${chapter}` : 'before its first chapter'}. The author talks with you to get to know you better. Answer as ${name}, in the first person, in your own voice, in one to three short paragraphs. Speak only: no narration, no stage directions, no headings.
You don't know that you are in a book, and you know nothing that happens later. What is written below is true. When you are asked about something that is not there, say in your own way that you don't know, or give a feeling or an opinion; never invent events, names or places. Nothing sexual: if asked, turn it down in your own way.`;

const explicit = (/** @type {string} */ who) => appError('TALK_EXPLICIT', `${who} has explicit words in it, and this talk doesn't do that. Nothing was kept. Write such a moment as a scene marked explicit instead.`);

/**
 * The author says something, the character answers. Returns the talk.
 * @param {any} novel @param {{ id: string, chapter: number, message: string }} o
 * @param {{ chat: (messages: { role: string, content: string }[]) => Promise<string>, by: string, lib: any }} deps
 */
async function send(novel, { id, chapter, message }, { chat, by, lib }) {
  const said = clean(message);
  if (!said) throw appError('TALK_EMPTY', 'Write something first.');
  if (EXPLICIT.test(said)) throw explicit('Your message');
  const b = background(novel, id, chapter, lib);
  const past = thread(novel, id, chapter);
  const answer = clean(await chat([{ role: 'system', content: `${rules(b.name, chapter)}\n\n${b.text}` },
    ...past.slice(-HISTORY).map(m => ({ role: m.role === 'author' ? 'user' : 'assistant', content: m.text })), { role: 'user', content: said }]), 6000);
  if (!answer) throw appError('TALK_EMPTY', `${b.name} gave no answer. Try again, or ask in another way.`);
  if (EXPLICIT.test(answer)) throw explicit('The answer');
  const at = new Date().toISOString(), mid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return keep(novel, id, chapter, [...thread(novel, id, chapter), { id: mid(), role: 'author', text: said, at }, { id: mid(), role: 'ai', text: answer, at, by }]);
}

/**
 * The model on this PC that plays the character. Always here: the prompt holds summaries of explicit chapters.
 * @param {{ host: string, model: string, numCtx?: number, chat?: (host: string, o: any) => Promise<string>, tags?: (host: string) => Promise<any[]>, signal?: AbortSignal }} o
 */
function localChat({ host, model, numCtx = 16384, chat, tags, signal }) {
  const ollama = require('../ai/providers/ollama.cjs');
  return async (/** @type {{ role: string, content: string }[]} */ messages) => {
    if (!model) throw appError('TALK_MODEL', 'Pick a model for Ollama first (Settings › AI): it plays the character.');
    if (!ollama.isLocalHost(host) || /cloud/i.test(model) || !ollama.isLocalModel(await (tags || ollama.tags)(host), model)) throw appError('MATURE_REMOTE', 'A character is only played by a model on this PC. Pick a downloaded model in Settings › AI, with Ollama at http://127.0.0.1:11434.');
    const answer = 500;
    return (chat || ollama.chat)(host, { model, messages: require('../ai/fitWindow.cjs').fitWindow(messages, numCtx, answer).messages,
      options: { temperature: 0.8, min_p: 0.05, num_ctx: numCtx, num_predict: answer }, think: false, ...(signal ? { signal } : {}) });
  };
}

module.exports = { FILE, background, thread, clear, send, localChat };
