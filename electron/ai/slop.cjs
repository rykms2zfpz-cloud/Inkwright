// Phrases that mark machine-written prose (HANDOFF Part 4 P1 #8). KoboldCpp bans them while it writes
// (banned_strings: it backtracks when one appears); the prose-eval harness counts them. Lower-case, matched as words.
const PHRASES = [
  'a testament to', 'barely above a whisper', 'sent shivers down', 'shivers down her spine', 'shivers down his spine',
  'a mix of', 'a mixture of', 'tapestry of', 'rich tapestry', 'delve into', 'the weight of the world', 'eyes sparkling with',
  'a wave of', 'couldn\'t help but', 'can\'t help but', 'little did', 'in the grand scheme', 'palpable tension',
  'the air was thick with', 'hung heavy in the air', 'a dance of', 'unspoken understanding', 'a sense of',
  'her heart pounded', 'his heart pounded', 'with newfound', 'a flicker of', 'the ghost of a smile', 'mischievous glint',
  'maybe, just maybe', 'for what felt like an eternity', 'it was as if', 'released a breath', 'let out a breath',
  'a breath she didn\'t know', 'a breath he didn\'t know', 'the calm before the storm', 'jaw clenched', 'ministrations',
  'orbs', 'smirked', 'padded over', 'stark reminder', 'testament to', 'unwavering', 'steely resolve',
];

const esc = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const RX = PHRASES.map(p => ({ phrase: p, rx: new RegExp(`\\b${esc(p).replace(/'/g, '[\'’]')}\\b`, 'gi') }));

/** Every slop phrase in the text, with its count. A phrase inside a longer listed phrase is counted once. @param {string} text */
function find(text) {
  /** @type {{ phrase: string, count: number }[]} */
  const hits = [];
  for (const { phrase, rx } of RX) {
    const n = (String(text).match(rx) || []).length;
    if (n && !hits.some(h => h.phrase.includes(phrase))) hits.push({ phrase, count: n });
  }
  return hits;
}

// The curated antislop list (ADR 044): the most over-represented phrases of the antislop project (Apache-2.0, see
// resources/LICENSE-antislop.txt), ordinary sentences taken out. Names that models give everyone ("Elara") are
// banned too, unless the novel has a character of that name.
const CURATED = require('../../resources/slop-phrases.json');
/** KoboldCpp's limit on banned phrases (ban_token_max in koboldcpp.py; 48 before 1.105, the conservative reading). */
const MAX_BANS = 768;
const OLD_MAX_BANS = 48;

/**
 * Every phrase KoboldCpp should ban: Inkwright's own first, then what this writer model was learned to repeat, then the
 * curated list; lower-case, no duplicates, at most `max`. A phrase that holds one of the novel's names is left out.
 * @param {{ names?: string[], extra?: string[], max?: number }} [o]
 */
function banList({ names = [], extra = [], max = MAX_BANS } = {}) {
  const own = new Set(names.flatMap(n => String(n).toLowerCase().split(/[^\p{L}'’-]+/u)).filter(w => w.length > 1));
  const hasName = (/** @type {string} */ p) => p.split(/[^\p{L}'’-]+/u).some(w => own.has(w));
  const out = [], seen = new Set();
  for (const p of [...PHRASES, ...extra, ...CURATED.phrases, ...CURATED.names]) {
    const l = String(p).toLowerCase().trim();
    if (!l || seen.has(l) || hasName(l)) continue;
    seen.add(l); out.push(l);
    if (out.length >= max) break;
  }
  return out;
}

module.exports = { PHRASES, find, banList, MAX_BANS, OLD_MAX_BANS };
