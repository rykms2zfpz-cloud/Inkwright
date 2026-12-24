// Story memory (HANDOFF Part 3 item 11, ADR 039): the chapter summaries roll up into one summary per arc (≤600 words)
// and one for the whole book (≤1200 words). The local helper writes them on this PC, from the chapter log as Claude
// may see it (explicit chapters only through their local summary), and only when what they are made from changed.
// The director then gets closed arcs as one paragraph each instead of one line per chapter, so a 300-chapter serial
// still fits the context. Stored in .margin/inkwright/memory.json (Inkwright-only data, HANDOFF Part 0.3).
const { sha, appError } = require('../storage/atomic.cjs');
const guard = require('../ai/guard.cjs');
const summary = require('./summary.cjs');

const STORE = 'inkwright/memory.json';
const ARC_WORDS = 600, BOOK_WORDS = 1200;
const BLOCK = 10;   // chapters per arc when the plan has no arc spans
const KEEP_FULL = 5;   // the last chapters always stay in the log one by one
const WITHHELD = 'This summary quoted an explicit chapter, so it stays on this PC.';

const EXPLICIT = /\b(sex|sexual|sexually|naked|nude|orgasm\w*|aroused|arousal|erection|breasts?|nipples?|genitals?|penis|vagina|thrust\w*|moan\w*|intercourse|make love|made love|making love|fuck\w*|schlafen miteinander|schliefen miteinander|nackt|erregt|brüste|stöhn\w*|geschlechtsverkehr)\b/iu;

/** @typedef {{ number: number, path: string, title: string, summary?: string, words?: number, pov?: string, ending?: string }} Entry */
/** @typedef {{ arc: number, name: string, from: number, to: number, entries: Entry[], closed: boolean }} Arc */
/** @typedef {{ summary: string, hash: string, chapters: [number, number], name: string, date: string, withheld?: boolean }} ArcMemory */
/** @typedef {{ arcs: Record<string, ArcMemory>, book: { summary: string, hash: string, date: string, withheld?: boolean } | null }} Memory */
/** @typedef {(q: { kind: 'arc' | 'book', text: string, words: number, signal?: AbortSignal }) => Promise<string>} Summarize */

/** @param {any} novel @returns {Memory} */
function load(novel) {
  const m = novel.load(STORE, null);
  return { arcs: m?.arcs && typeof m.arcs === 'object' ? m.arcs : {}, book: m?.book || null };
}

/** The chapter log as Claude may see it (explicit chapters: local summary or a neutral line). @param {any} novel @returns {Entry[]} */
function safeLog(novel) {
  return summary.forClaude(novel, novel.load('chapter-log.json', []) || []);
}

/**
 * Where the arcs begin and end: the planned spans ("Chapters 1–25") when the plan has them, else blocks of 10 chapters.
 * @param {any} novel @param {number} last the number of the last chapter @returns {{ arc: number, name: string, from: number, to: number }[]}
 */
function spans(novel, last) {
  const setup = novel.load('setup.json', null);
  const planned = (setup?.lists?.arcs || []).map((/** @type {any} */ a, /** @type {number} */ i) => {
    const m = String(a?.fields?.span || '').match(/(?:Chapters?|Ch\.?)\s*(\d+)\s*[–-]\s*~?(\d+)/i);
    return m && +(m[2] ?? 0) >= +(m[1] ?? 0) ? { arc: i + 1, name: String(a?.name || `Arc ${i + 1}`), from: +(m[1] ?? 0), to: +(m[2] ?? 0) } : null;
  }).filter(Boolean);
  /** @type {{ arc: number, name: string, from: number, to: number }[]} */
  const out = planned.length ? /** @type {any[]} */ (planned) : [];
  if (!out.length) for (let from = 1, k = 1; from <= last; from += BLOCK, k++) out.push({ arc: k, name: `Chapters ${from}–${from + BLOCK - 1}`, from, to: from + BLOCK - 1 });
  return out;
}

/** The arcs that have chapters. An arc is closed once the log has a chapter after it. @param {any} novel @param {Entry[]} [log] @returns {Arc[]} */
function arcs(novel, log = safeLog(novel)) {
  const last = log.reduce((n, e) => Math.max(n, Number(e.number) || 0), 0);
  /** @type {Arc[]} */
  const out = [];
  for (const s of spans(novel, last)) {
    const entries = log.filter(e => e.number >= s.from && e.number <= s.to);
    if (entries.length) out.push({ ...s, entries, closed: last > s.to });
  }
  return out;
}

/** What one arc summary is made from. @param {Arc} a */
function arcInput(a) {
  return a.entries.map(e => `Chapter ${e.number} – ${e.title}: ${e.summary || '(no summary yet)'}`).join('\n');
}

/** Drops sentences with sexual detail and cuts to the word limit. @param {string} text @param {number} limit */
function clean(text, limit) {
  const kept = summary.dropCutEnd(String(text || '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/).filter(s => s && !EXPLICIT.test(s)));
  const out = [];
  let n = 0;
  for (const s of kept) {
    const w = s.split(/\s+/).length;
    if (n + w > limit) { if (!out.length) out.push(s.split(/\s+/).slice(0, limit).join(' ') + '…'); break; }
    out.push(s); n += w;
  }
  return out.join(' ').trim();
}

/**
 * How long a summary may be: about two thirds of what it is made from, at most the level's limit. Live check
 * (2026-12-14): asked for 600 words from 150, the helper padded the arc with invented names and dates.
 * @param {string} input @param {number} limit
 */
const target = (input, limit) => Math.min(limit, Math.max(60, Math.round(input.split(/\s+/).filter(Boolean).length * 0.65 / 10) * 10));

/** @param {any} novel @param {string} raw @param {number} limit @returns {{ summary: string, withheld?: boolean }} */
function checked(novel, raw, limit) {
  const s = clean(raw, limit);
  if (!s) throw appError('HELPER_FAILED', 'The local helper returned no summary. Try again, or pick another helper model in Settings › AI.');
  if (guard.Firewall.forNovel(novel).match(s) != null) return { summary: WITHHELD, withheld: true };
  return { summary: s };
}

/**
 * Writes the summaries that are missing or out of date: every closed arc, then the book (made from the arc summaries).
 * Nothing is saved when the helper fails. @param {any} novel
 * @param {{ summarize: Summarize, signal?: AbortSignal, onStage?: (m: string) => void }} deps
 * @returns {Promise<{ written: number, arcs: number }>}
 */
async function refresh(novel, { summarize, signal, onStage = () => {} }) {
  const mem = load(novel);
  const all = arcs(novel);
  /** @type {Record<string, ArcMemory>} */
  const next = { ...mem.arcs };
  let written = 0;
  /** @param {'arc' | 'book'} kind @param {string} text @param {number} words */
  const ask = async (kind, text, words) => {
    try { return await summarize({ kind, text, words, ...(signal ? { signal } : {}) }); } catch (e) {
      throw appError('HELPER_FAILED', `The local helper could not write the story summary (${/** @type {any} */ (e)?.message || e}). Make sure Ollama is running and a helper model is picked in Settings › AI.`);
    }
  };
  for (const a of all.filter(x => x.closed)) {
    const input = arcInput(a), hash = sha(input);
    if (next[a.arc]?.hash === hash) continue;
    onStage(`Summarizing arc ${a.arc} (${a.name})`);
    const words = target(input, ARC_WORDS);
    const r = checked(novel, await ask('arc', input, words), ARC_WORDS);
    next[a.arc] = { ...r, hash, chapters: [a.from, a.to], name: a.name, date: new Date().toISOString() };
    written++;
  }
  for (const k of Object.keys(next)) if (!all.some(a => a.closed && String(a.arc) === k)) delete next[k];
  let book = mem.book;
  const parts = all.filter(a => a.closed && next[a.arc]).map(a => `Arc ${a.arc} – ${a.name} (chapters ${a.from}–${a.to}): ${next[a.arc]?.summary}`);
  const open = all.find(a => !a.closed);
  if (open) parts.push(`Current arc so far – ${open.name}:\n${arcInput(open)}`);
  const bookInput = parts.join('\n\n');
  if (all.some(a => a.closed) && book?.hash !== sha(bookInput)) {
    onStage('Summarizing the whole book so far');
    book = { ...checked(novel, await ask('book', bookInput, target(bookInput, BOOK_WORDS)), BOOK_WORDS), hash: sha(bookInput), date: new Date().toISOString() };
    written++;
  } else if (!all.some(a => a.closed)) book = null;
  if (written || Object.keys(next).length !== Object.keys(mem.arcs).length || book !== mem.book) novel.store(STORE, { arcs: next, book });
  return { written, arcs: Object.keys(next).length };
}

/**
 * The chapter log for the director: closed arcs with an up-to-date summary as one paragraph each (plus the book
 * summary), the rest as before. Without story memory it is exactly `compressLog(log)`.
 * @param {any} novel @param {any[]} log the full chapter log (pipeline.chapterLog)
 */
function logText(novel, log) {
  const { compressLog } = require('./pipeline.cjs');
  const mem = load(novel);
  const safe = safeLog(novel);
  const fresh = arcs(novel, safe).filter(a => a.closed && mem.arcs[a.arc]?.hash === sha(arcInput(a)));
  if (!fresh.length) return compressLog(log);
  const tail = new Set(log.slice(-KEEP_FULL).map(e => e.number));
  const covered = new Set(fresh.flatMap(a => a.entries.map(e => e.number)).filter(n => !tail.has(n)));
  const lines = [];
  if (mem.book?.summary) lines.push(`Story so far (the whole book): ${mem.book.summary}`, '');
  for (const a of fresh) lines.push(`- Arc ${a.arc} – ${a.name} (chapters ${a.from}–${Math.min(a.to, a.entries[a.entries.length - 1]?.number ?? a.to)}): ${mem.arcs[a.arc]?.summary}`);
  const rest = log.filter(e => !covered.has(e.number));
  return [...lines, compressLog(rest, KEEP_FULL)].join('\n');
}

/**
 * The chapters before the last `recent` ones, for the outline (which lists the recent ones itself): one paragraph per
 * arc where its summary is up to date, else one line per chapter. Made from the log as Claude may see it, so it is safe
 * for every backend. '' when nothing is older. @param {any} novel @param {number} recent
 */
function older(novel, recent) {
  const safe = safeLog(novel);
  const old = new Set(safe.slice(0, -recent));
  if (!old.size) return '';
  const mem = load(novel);
  const all = arcs(novel, safe);
  const lines = [];
  const done = new Set();
  for (const e of old) {
    if (done.has(e)) continue;
    const a = all.find(x => x.entries.includes(e)), m = a && mem.arcs[a.arc];
    if (a?.closed && m?.summary && !m.withheld && m.hash === sha(arcInput(a))) {
      for (const x of a.entries) done.add(x);
      lines.push(`- Arc ${a.arc} – ${a.name} (chapters ${a.from}–${a.to}): ${m.summary}`);
    } else lines.push(`- ${e.number}. ${e.title}: ${(e.summary || '').split(/(?<=[.!?])\s/)[0]}`);
  }
  return lines.join('\n');
}

/** For the app: every arc with its summary state, and the book summary. @param {any} novel */
function view(novel) {
  const mem = load(novel);
  return {
    book: mem.book ? { summary: mem.book.summary, date: mem.book.date, withheld: !!mem.book.withheld } : null,
    arcs: arcs(novel).map(a => {
      const m = mem.arcs[a.arc];
      return { arc: a.arc, name: a.name, from: a.from, to: a.to, chapters: a.entries.length, closed: a.closed,
        summary: m?.summary || '', date: m?.date || '', stale: !!m && m.hash !== sha(arcInput(a)), withheld: !!m?.withheld };
    }),
  };
}

/**
 * The helper on this PC's Ollama writes the summaries; a remote host or cloud model is refused (the log may hold
 * local summaries of explicit chapters).
 * @param {{ host: string, model: string, chat?: (host: string, o: any) => Promise<string>, signal?: AbortSignal }} o
 * @returns {Summarize}
 */
function localSummarizer({ host, model, chat = require('../ai/providers/ollama.cjs').chat, signal }) {
  return async ({ kind, text, words }) => {
    if (!require('../ai/providers/ollama.cjs').isLocalHost(host)) throw appError('MATURE_REMOTE', 'Story summaries are written only on this PC (Ollama at http://127.0.0.1:11434).');
    if (!model || /(^|[:-])cloud$/i.test(model)) throw appError('MATURE_REMOTE', 'Pick a helper model downloaded to this PC for story summaries (Settings › AI).');
    const system = kind === 'arc'
      ? `You summarize one arc of a novel from its chapter summaries, for the author's continuity notes. In at most ${words} words of plain prose, say what happened, in order: the main events, how the characters and their relationships changed, what was revealed, and which threads are still open at the end of the arc.`
      : `You summarize a whole novel so far from its arc summaries and the chapters of the current arc, for the author's continuity notes. In at most ${words} words of plain prose, say what has happened, in order, where every main character stands now, and which threads and mysteries are still open.`;
    const rules = ' Use only what the summaries say: no new names, places, dates, objects or events, and no guesses about what things mean. Shorter is fine when little happened. No sexual detail: say only that something intimate happened. No headings or lists. Output only the summary.';
    const answer = Math.round(words * 1.8) + 50;
    const out = await chat(host, { model, messages: require('../ai/fitWindow.cjs').fitWindow([{ role: 'system', content: system + rules }, { role: 'user', content: text }], 16384, answer).messages,
      options: { temperature: 0.2, num_ctx: 16384, num_predict: answer }, think: false, ...(signal ? { signal } : {}) });
    return String(out || '').trim();
  };
}

module.exports = { spans, load, arcs, refresh, logText, older, view, localSummarizer, clean, WITHHELD, ARC_WORDS, BOOK_WORDS };
