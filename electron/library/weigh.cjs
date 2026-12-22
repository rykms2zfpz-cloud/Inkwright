// Reference library weights (ADR 063): how much a book or passage should count as an example.
// Ratings say whether readers liked the story, the prose score whether the sentences are worth learning from.

const PRIOR = Object.freeze({ mean: 4.2, count: 500 });
const clamp01 = (/** @type {number} */ x) => Math.max(0, Math.min(1, x));
/** 0 at `from`, 1 at `to`, straight in between (`to` may be the smaller one). @param {number} x @param {number} from @param {number} to */
const ramp = (x, from, to) => clamp01((x - from) / (to - from));

/**
 * The average rating out of 5, pulled towards the prior when few people rated.
 * @param {{ value: number, max?: number, count: number }[]} ratings
 */
function rating(ratings) {
  let sum = PRIOR.mean * PRIOR.count, n = PRIOR.count;
  for (const r of ratings) {
    const max = Number(r.max) || 5, count = Math.floor(Number(r.count)), value = Number(r.value);
    if (!(count > 0) || !(value >= 0) || value > max || !Number.isFinite(count)) continue;
    sum += (value / max) * 5 * count; n += count;
  }
  return sum / n;
}

const STOCK = /\b(couldn['’]t help but|cold(ly)? (smile|snort|light)|a trace of|sucked in a|eyes (widened|narrowed)|was stunned|expression changed|extremely|incomparabl[ey]|courting death)\b/gi;

/**
 * 0 (rough) to 1 (clean). The limits are the spread measured over 344 of the author's books (ADR 063).
 * @param {string} text
 */
function prose(text) {
  const words = text.toLowerCase().match(/\p{L}[\p{L}'’-]*/gu) || [];
  if (words.length < 100) return 0;
  const k = words.length / 1000;
  const per = (/** @type {RegExp} */ re) => (text.match(re) || []).length / k;
  let variety = 0, parts = 0;
  for (let i = 0; i + 100 <= words.length; i += 500) {
    // short passages have more distinct words by nature, so only full 500-word parts are judged
    if (i + 500 <= words.length) { variety += new Set(words.slice(i, i + 500)).size / 500; parts++; }
  }
  const lens = text.split(/(?<=[.!?…])["”’)]*\s+/).map(s => (s.match(/\p{L}[\p{L}'’-]*/gu) || []).length).filter(Boolean);
  const avg = lens.reduce((a, x) => a + x, 0) / Math.max(1, lens.length);
  const spread = avg ? Math.sqrt(lens.reduce((a, x) => a + (x - avg) ** 2, 0) / lens.length) / avg : 0;
  const bad = 0.25 * ramp(per(/!/g), 2, 17)
    + 0.2 * ramp(per(/[!?]{2,}/g), 0.2, 3)
    + 0.25 * ramp(per(STOCK), 0.25, 1.5)
    + 0.15 * ramp(per(/ [,.;!?](?!\.)|\p{Ll}[,!?]\p{L}|\p{Ll}\.\p{Lu}|[.!?] \p{Ll}/gu), 0.3, 3)
    + 0.1 * (parts ? ramp(variety / parts, 0.53, 0.46) : 0)
    + 0.05 * ramp(spread, 0.65, 0.5);
  return Math.round((1 - bad) * 100) / 100;
}

/** One weight, 0 to 1, from the rating (3.5–4.7 of 5 is the range that matters) and the prose score. @param {number} stars @param {number} proseScore */
const weight = (stars, proseScore) => Math.round((0.5 * ramp(stars, 3.5, 4.7) + 0.5 * clamp01(proseScore)) * 100) / 100;

module.exports = { PRIOR, rating, prose, weight };
