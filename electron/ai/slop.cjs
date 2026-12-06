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
  const hits = [];
  for (const { phrase, rx } of RX) {
    const n = (String(text).match(rx) || []).length;
    if (n && !hits.some(h => h.phrase.includes(phrase))) hits.push({ phrase, count: n });
  }
  return hits;
}

module.exports = { PHRASES, find };
