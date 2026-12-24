// A non-explicit local summary per chapter (HANDOFF Part 4 P0 item 1, ADR 013).
//
// The local helper reads the chapter on this PC and writes 3–6 sentences of plot events and character changes with
// no sexual detail. That summary goes into the chapter log with `summarySource: 'local'`. For a chapter marked
// explicit, this is the only text about it that may appear where Claude can see it (the director's chapter log);
// until there is one, Claude gets a neutral line. A summary that shares 8 words in a row with an explicit chapter is
// withheld (the claudeGuard fingerprint test), so a helper that quotes the scene can't leak it.
const guard = require('../ai/guard.cjs');
const { appError } = require('../storage/atomic.cjs');

const SYSTEM = 'You summarize one chapter of a novel for the author\'s continuity notes. Write the plot events and the changes to characters (injuries, relationships, decisions, what they learned, where they are) in 3 to 6 plain sentences, in the past or present tense. No sexual detail at all: if something intimate happens, say only that it happened, in neutral words (for example "they spend the night together"). Do not mention what did not change. Do not quote the chapter. Output only the summary.';

// Sentences naming sexual acts or body parts are dropped even if the helper wrote them (English + German).
const EXPLICIT = /\b(sex|sexual|sexually|naked|nude|orgasm\w*|aroused|arousal|erection|breasts?|nipples?|genitals?|penis|vagina|thrust\w*|moan\w*|intercourse|make love|made love|making love|fuck\w*|schlafen miteinander|schliefen miteinander|nackt|erregt|brüste|stöhn\w*|geschlechtsverkehr)\b/iu;
const WITHHELD = 'Explicit chapter: its summary stays on this PC.';

/** Keeps 1–6 sentences without sexual detail. @param {string} text */
function clean(text) {
  const sentences = String(text || '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/).filter(s => s && !EXPLICIT.test(s));
  return dropCutEnd(sentences).slice(0, 6).join(' ').trim();
}

/** A reply cut off by the token limit ends mid-sentence: drop that end, or mark a lone fragment as cut. @param {string[]} s */
function dropCutEnd(s) {
  const last = s[s.length - 1];
  if (!last || /[.!?…"”’)]$/.test(last)) return s;
  return s.length > 1 ? s.slice(0, -1) : [`${last}…`];
}

/**
 * The helper on this PC's Ollama; a host that isn't this PC or a cloud model tag is refused, so the chapter never leaves.
 * @param {{ host: string, model: string, chat?: (host: string, o: any) => Promise<string>, signal?: AbortSignal }} o
 */
function localSummarizer({ host, model, chat = require('../ai/providers/ollama.cjs').chat, signal }) {
  return async (/** @type {string} */ text) => {
    if (!require('../ai/providers/ollama.cjs').isLocalHost(host)) throw appError('MATURE_REMOTE', 'Chapter summaries are written only on this PC (Ollama at http://127.0.0.1:11434).');
    if (!model || /(^|[:-])cloud$/i.test(model)) throw appError('MATURE_REMOTE', 'Pick a helper model downloaded to this PC for chapter summaries (Settings › AI).');
    const out = await chat(host, { model, messages: require('../ai/fitWindow.cjs').fitWindow([{ role: 'system', content: SYSTEM }, { role: 'user', content: text }], 16384, 400).messages, options: { temperature: 0.2, num_ctx: 16384, num_predict: 400 }, think: false, signal });
    return String(out || '').trim();
  };
}

/**
 * Writes the local summary of one chapter into the chapter log. Throws (and changes nothing) if the helper fails or
 * returns nothing usable.
 * @param {any} novel @param {string} rel @param {{ summarize: (text: string) => Promise<string> }} deps
 * @returns {Promise<{ summary: string, source: 'local' | 'withheld' }>}
 */
async function summarizeChapter(novel, rel, { summarize }) {
  const text = String(novel.read(rel) || '').replace(/^---\n[\s\S]*?\n---\n/, '').replace(/^#.*\n+/, '').trim();
  if (!text) throw appError('NOT_FOUND', 'This chapter is empty, so there is nothing to summarize.');
  let raw;
  try { raw = await summarize(text); } catch (e) {
    throw appError('HELPER_FAILED', `The local helper could not write a summary (${/** @type {any} */ (e)?.message || e}). Make sure Ollama is running and a helper model is picked in Settings › AI.`);
  }
  let s = clean(raw);
  if (!s) throw appError('HELPER_FAILED', 'The local helper returned no summary. Try again, or pick another helper model in Settings › AI.');
  /** @type {'local' | 'withheld'} */
  let source = 'local';
  if (guard.Firewall.forNovel(novel).match(s) != null) { s = WITHHELD; source = 'withheld'; }
  const log = novel.load('chapter-log.json', []) || [];
  const e = log.find((/** @type {any} */ x) => x.path === rel);
  if (e) Object.assign(e, { summary: s, summarySource: source, summaryDate: new Date().toISOString() });
  else log.push({ number: novel.chapterPaths().indexOf(rel) + 1, path: rel, title: (rel.split('/').pop() ?? '').replace(/\.md$/i, ''), summary: s, summarySource: source, summaryDate: new Date().toISOString() });
  novel.store('chapter-log.json', log);
  return { summary: s, source };
}

/** The chapter log as Claude may see it: explicit chapters show only their local summary, or a neutral line. Threads and plants
 *  were noted from the chapter's text and have no local version, so they stay here. @param {any} novel @param {any[]} log */
function forClaude(novel, log) {
  /** @type {Record<string, string> | null} */
  let files = {};
  try { files = guard.load(novel).files; } catch { files = null; }   // damaged flags: treat every chapter as explicit
  return log.map(e => {
    const explicit = files == null || files[e.path] === 'sexual';
    if (!explicit) return e;
    const local = e.summarySource === 'local';
    return { ...e, summary: local ? e.summary : WITHHELD, openThreads: '', plantsPayoffs: [], newNames: local ? e.newNames : [] };
  });
}

module.exports = { summarizeChapter, localSummarizer, forClaude, clean, dropCutEnd, SYSTEM, WITHHELD };
