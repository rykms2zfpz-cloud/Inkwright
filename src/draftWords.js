// The words of a part of a draft, to pick one and ask for others (ADR 143). Pure.
const WORD = /[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu;
/** @typedef {{ start: number, end: number }} Word */

/** @param {string} text @returns {Word[]} */
const words = text => [...text.matchAll(WORD)].map(m => ({ start: m.index, end: m.index + m[0].length }));

/** The paragraphs as they are shown, each with its place in the text. @param {string} text @returns {{ start: number, text: string }[]} */
export const paragraphs = text => [...text.matchAll(/\S(?:(?!\n\s*\n)[\s\S])*/g)].map(m => ({ start: m.index, text: m[0].trimEnd() }));

/** The word at a place, or null. @param {string} text @param {number} at @returns {Word | null} */
export const wordAt = (text, at) => words(text).find(w => at >= w.start && at < w.end) || null;

/** The word `by` words further on; the first one when none is picked. @param {string} text @param {Word | null} from @param {number} by @returns {Word | null} */
export function stepWord(text, from, by) {
  const all = words(text), i = from ? all.findIndex(w => w.start === from.start) : -1;
  return all[i < 0 ? 0 : Math.max(0, Math.min(all.length - 1, i + by))] || null;
}

/** Where a text goes another way than `other`: the start of the first word that differs. @param {string} text @param {string} other */
export function apart(text, other) {
  let i = 0;
  while (i < text.length && text[i] === other[i]) i++;
  if (i === text.length) return i;
  while (i > 0 && !/\s/.test(text[i - 1])) i--;
  return i;
}
