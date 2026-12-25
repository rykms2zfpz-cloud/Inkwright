// Numbers of the story as the author writes them: 5, "1,000", "40%", "300 m", "45/60". A change is added to the number
// and the rest stays as it was. What is not a number ("B-rank") is never turned into one.
const SHAPE = /^([-+−]?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(\s*%|\s*\/\s*\d[\d,.]*|\s+\p{L}.*)?$/u;

/** @param {any} v @returns {{ n: number, commas: boolean, rest: string } | null} */
function read(v) {
  const m = SHAPE.exec(String(v ?? '').trim());
  if (!m) return null;
  const n = Number(`${m[2]?.replace(/,/g, '')}${m[3] || ''}`);
  return { n: /[-−]/.test(m[1] || '') ? -n : n, commas: !!m[2]?.includes(','), rest: m[4] || '' };
}

/** The number in a value, or null. @param {any} v */
const amount = v => read(v)?.n ?? null;

/** `value` with `change` added, in the same writing; nothing yet counts as 0; null when the value is not a number. @param {any} value @param {number} change @returns {number | string | null} */
function plus(value, change) {
  if (value === undefined || value === null || String(value).trim() === '') return change;
  const r = read(value);
  if (!r) return null;
  const n = Math.round((r.n + change) * 1e6) / 1e6;
  return r.commas || r.rest ? `${r.commas ? n.toLocaleString('en-US', { maximumFractionDigits: 6 }) : n}${r.rest}` : n;
}

module.exports = { amount, plus };
