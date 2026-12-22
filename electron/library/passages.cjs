// Reference library passages (ADR 063): a book (from voice/epub.cjs) becomes an even sample of scenes.
const { segment } = require('../voice/scenes.cjs');
const { BREAK } = require('../voice/epub.cjs');
const minorGate = require('../ai/minorGate.cjs');
const weigh = require('./weigh.cjs');
const { clean } = require('./clean.cjs');

/** A paragraph that opens like this starts a new scene, when the book lost its scene-break marks. */
const SHIFT = /^(the (next|following) (morning|day|evening|night|week)|meanwhile|(a few|several|some|two|three|four|five|six|ten|many) (minutes|hours|days|weeks|months|years) (later|passed)|later that|that (night|evening|afternoon)|elsewhere|at the same time,)/i;
/** Explicit words. One is enough: a passage marked adult by mistake is only used less. */
const EXPLICIT = /\b(cocks?|dicks?|penis(es)?|puss(y|ies)|vagina[sl]?|clit(oris)?|nipples?|orgasm(s|ed|ic)?|cum(ming|med)?|semen|erections?|blowjobs?|masturbat\w*|fuck(ing|ed) (her|him|me|you)|ejaculat\w*|labia|genitals?|breasts?|thrust(s|ing)? (into|inside) (her|him|me))\b/i;

/** @param {string} text */
function withBreaks(text) {
  const paras = text.split('\n\n');
  return paras.flatMap((p, i) => (i > 0 && SHIFT.test(p) && paras[i - 1] !== BREAK ? [BREAK, p] : [p])).join('\n\n');
}

/**
 * @param {{ sha256: string, chapters: { index: number, title: string, text: string }[] }} book
 * @param {{ perBook?: number, minWords?: number, maxWords?: number }} [o]
 */
function fromBook(book, o = {}) {
  const perBook = o.perBook ?? 100, minWords = o.minWords ?? 300, maxWords = o.maxWords ?? 1500;
  const all = segment({ ...book, chapters: book.chapters.map(c => ({ ...c, text: withBreaks(clean(c.text)) })) }, { minWords, maxWords })
    .filter(s => s.words >= minWords);
  const step = Math.max(1, all.length / perBook);
  const out = [];
  let left = 0;
  for (let i = 0; i < all.length && out.length + left < perBook; i += step) {
    const s = all[Math.floor(i)];
    if (!s) break;
    const adult = EXPLICIT.test(s.text);
    // fail closed (HANDOFF Part 0.3): explicit text with any sign of a minor is never stored
    if (adult && minorGate.scan(s.text).length) { left++; continue; }
    out.push({ chapter: s.chapter, position: s.position, words: s.words, dialogue: s.dialogue, adult, prose: weigh.prose(s.text), text: s.text });
  }
  return { passages: out, scenes: all.length, leftOut: left };
}

module.exports = { fromBook, withBreaks, SHIFT, EXPLICIT };
