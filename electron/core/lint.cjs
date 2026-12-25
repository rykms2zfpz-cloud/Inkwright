// Mechanical anti-AI style checker (from Webnovel Writer). It can't judge prose, but it finds the countable problems
// so the revision pass gets concrete targets and the final report can say what is left.
const BANNED_WORDS = ['delve', 'delved', 'delving', 'tapestry', 'testament', 'symphony', 'kaleidoscope', 'myriad', 'plethora', 'intricate', 'intricately', 'pivotal',
  'profound', 'profoundly', 'palpable', 'unsettlingly', 'ozone', 'visceral', 'undeniable', 'undeniably', 'resonate', 'resonated', 'resonating', 'embark', 'embarked',
  'unwavering', 'ministrations', 'orbs', 'crucible', 'labyrinthine', 'unspoken'];
const MAX_ONCE_WORDS = ['whisper', 'flicker', 'glint', 'gleam', 'echo', 'linger', 'hum', 'thrum', 'pulse', 'shiver', 'tremble', 'sanctuary'];
const MAX_ONCE_BOOK = ['shimmer', 'ethereal'];
const BANNED_PHRASES = ['barely above a whisper', "didn't know she was holding", "didn't know i was holding", "didn't know he was holding", 'shivers down', 'shiver down',
  'hammered against', 'the weight of', 'palpable tension', "couldn't help but", 'a mix of', 'a mixture of', 'glinting with mischief', 'tugging at the corner',
  'jaw tightened', 'jaw clenched', 'something shifted', 'for the first time in a long time', 'maybe, just maybe', 'little did', 'the air was thick with',
  'time seemed to slow', 'a dance as old as time', 'in that moment', 'it was then that', 'devoid of emotion', 'a profound sense of', 'let out a breath',
  'the silence stretched', 'the world narrowed to', 'a sense of', 'a dance of', 'a beat', 'beacon of', 'realm of'];
const BANNED_NAMES = ['Elara', 'Elena', 'Clara', 'Lyra', 'Kael', 'Kaelen', 'Theron', 'Seraphine', 'Thorne', 'Vance', 'Voss', 'Aria', 'Nova', 'Luna', 'Sage', 'Zephyr', 'Rowan', 'Eldoria'];
const HEDGES = ['seemed to', 'almost as if', 'somehow'];
const THERAPY = ['trauma', 'boundaries', 'validate', 'validated'];

/** @param {string} s */
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const { unboxed, blankBoxes } = require('./md.cjs');
/** @param {unknown} t */
const countWords = t => (String(t).match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;

/** @param {string} text @param {number} i @param {number} [w] */
function snip(text, i, w = 70) {
  const a = Math.max(0, i - w), b = Math.min(text.length, i + w);
  return (a ? '…' : '') + text.slice(a, b).replace(/\n/g, ' ').trim() + (b < text.length ? '…' : '');
}

/** Lines that are system windows (boxes or "> " blocks) or headings aren't prose. */
/** @param {string} text */
function proseOnly(text) { return unboxed(text).split('\n').filter(l => !/^\s*#/.test(l)).join('\n'); }

/**
 * Returns [{rule, detail, excerpt, index}]. `extra` = {banned: [words/phrases from the novel's Style Guide], names: [pov names]}
 * @typedef {{ rule: string, detail: string, excerpt: string, index: number }} Issue
 * @param {string} whole
 * @param {number} [wordCount]
 * @param {{ banned?: string[], names?: string[], own?: string[] }} [extra] `own`: the novel's names, which are no mistakes (ADR 134)
 * @returns {Issue[]}
 */
function check(whole, wordCount, extra = {}) {
  const text = blankBoxes(whole);   // a system window may have dashes and class names
  /** @type {Issue[]} */
  const issues = [];
  const low = text.toLowerCase();
  const prose = proseOnly(whole);
  /** @type {(rule: string, detail: string, idx?: number) => void} */
  const add = (rule, detail, idx) => issues.push({ rule, detail, excerpt: idx != null && idx >= 0 ? snip(whole, idx) : '', index: idx ?? -1 });

  const own = require('./names.cjs'), isName = extra.own ? own.within(own.ranges(text, extra.own)) : () => false;
  /** @type {(t: string, rx: RegExp) => RegExpMatchArray[]} */
  const all = (t, rx) => [...t.matchAll(rx)].filter(m => !isName(m.index ?? 0, m[0].length));
  for (const w of BANNED_WORDS) for (const m of all(low, new RegExp(`\\b${w}\\b`, 'g'))) add('banned word', w, m.index);
  for (const w of MAX_ONCE_WORDS) { const hits = all(low, new RegExp(`\\b${w}\\w*`, 'g')); for (const m of hits.slice(1)) add('overused word (max 1 per chapter)', `${w} ×${hits.length}`, m.index); }
  for (const w of MAX_ONCE_BOOK) for (const m of all(low, new RegExp(`\\b${w}\\w*`, 'g'))) add('rare word (max 1 per book)', w, m.index);
  for (const p of BANNED_PHRASES) for (const m of all(low, new RegExp(esc(p), 'g'))) add('banned phrase', p, m.index);
  for (const n of BANNED_NAMES) for (const m of all(text, new RegExp(`\\b${n}\\b`, 'g'))) add('banned name', n, m.index);
  for (const t of THERAPY) for (const m of all(low, new RegExp(`\\b${t}\\b`, 'g'))) add('therapist vocabulary', t, m.index);
  for (const b of extra.banned || []) {
    if (!b || b.length < 3) continue;
    for (const m of whole.toLowerCase().matchAll(new RegExp(`\\b${esc(b.toLowerCase())}\\b`, 'g'))) add("banned in this novel's Style Guide", b, m.index);
  }

  const wc = wordCount || countWords(prose);
  const dashes = [...text.matchAll(/—/g)].map(m => m.index);
  const allowed = Math.max(1, Math.floor((wc / 1000) * 2));
  if (dashes.length > allowed) for (const i of dashes.slice(allowed)) add('em dash over limit', `${dashes.length} em dashes, limit ${allowed}`, i);

  const notbut = [...low.matchAll(/\bnot\b[^.!?\n]{1,60}?,\s*but\b/g), ...low.matchAll(/\b(it|that|this|he|she|i|they)\s+(wasn't|was not|isn't|is not|didn't|did not)\b[^.!?\n]{0,60}[.!?]\s+(it|that|this|he|she|i|they)\s+(was|is|did)\b/g)];
  for (const m of notbut) add('"not X, but Y" / "It wasn\'t X. It was Y."', 'state Y directly', m.index);

  const who = ['i', 'she', 'he', 'they', ...(extra.names || []).map(n => n.toLowerCase().split(' ')[0] ?? n)].map(esc).join('|');
  for (const m of low.matchAll(new RegExp(`\\b(${who}) felt (a |an )?(sad|happy|angry|afraid|scared|relieved|guilty|anxious|nervous|grateful|lonely|ashamed|proud|warm|cold|hollow|empty)\\w*`, 'g'))) add('named emotion', "show it instead of 'felt X'", m.index);
  for (const h of HEDGES) {
    const hits = [...low.matchAll(new RegExp(`\\b${h}\\b`, 'g'))];
    const lim = Math.max(1, Math.floor(wc / 300));
    if (hits.length > lim) for (const m of hits.slice(lim)) add('hedging', h, m.index);
  }
  const endings = /(y|ed|ing|ful|less|ous|ent|ant|ish|al|ic)$/;
  for (const m of prose.matchAll(/\b(\w+), (\w+),? and (\w+)\b/g)) {
    const xs = [m[1] ?? '', m[2] ?? '', m[3] ?? ''];
    if (xs.every(x => endings.test(x.toLowerCase()) || x.length <= 6) && /^\p{Ll}/u.test(xs[0] ?? '')) add('possible reflexive triplet', m[0], text.indexOf(m[0]));
  }
  for (const m of low.matchAll(/\b(what did (it|that|this) mean|could (she|i|he|they) trust)\b[^?]*\?/g)) add('rhetorical question in narration', m[0].slice(0, 40), m.index);

  const sents = prose.split(/(?<=[.!?…])["”’)]*\s+/).map(s => s.trim()).filter(Boolean);
  for (let i = 0; i + 2 < sents.length; i++) {
    const w = sents.slice(i, i + 3).map(s => (s.split(/\s+/)[0] || '').toLowerCase().replace(/^["“‘']+/, ''));
    if (w[0] && w[0] === w[1] && w[1] === w[2]) add('three sentences in a row start the same', w[0], text.indexOf((sents[i] ?? '').slice(0, 40)));
  }
  const paras = prose.split(/\n\s*\n/).map(p => p.trim()).filter(p => p && p !== '* * *');
  const pron = new Set(['she', 'he', 'i', 'they', ...(extra.names || []).map(n => n.toLowerCase().split(' ')[0] ?? n)]);
  for (let i = 0; i + 1 < paras.length; i++) {
    const pa = paras[i] ?? '', pb = paras[i + 1] ?? '';
    const a = pa.split(/\s+/)[0] || '', b = pb.split(/\s+/)[0] || '';
    if (a && a === b && pron.has(a.toLowerCase())) add('consecutive paragraphs start with the same name/pronoun', a, text.indexOf(pb.slice(0, 40)));
  }
  const boxes = (whole.match(/^\s*[┌╔╭┏]/gm) || []).length + countSystemBlocks(whole);
  if (boxes > 2) add('too many System windows', `${boxes} windows, max 2`);

  const seen = new Set();
  return issues.filter(i => { const k = `${i.rule}|${i.detail}|${i.excerpt}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/** @param {string} text */
function countSystemBlocks(text) {
  let n = 0, inBlock = false;
  for (const l of text.split('\n')) { const b = /^\s*>/.test(l); if (b && !inBlock) n++; inBlock = b; }
  return n;
}

/** @param {Issue[]} issues */
function summarize(issues) {
  if (!issues.length) return 'No mechanical style issues found.';
  return issues.map(i => `- ${i.rule}: ${i.detail}${i.excerpt ? ` — “${i.excerpt}”` : ''}`).join('\n');
}

module.exports = { check, summarize, countWords, BANNED_WORDS, BANNED_PHRASES, BANNED_NAMES };
