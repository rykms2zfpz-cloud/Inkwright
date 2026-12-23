// Which codex entry a word in the text belongs to (ADR 089).
const word = (/** @type {string | undefined} */ c) => !!c && /[\p{L}\p{N}_]/u.test(c);

/**
 * The entry whose name or alias lies over a place in the text; the longest name wins ("Mara Vell" before "Mara"). Written as the author writes it, so that
 * "will" is not Will. @template {{ names: string[] }} C @param {string} text @param {number} at @param {C[]} cards
 * @returns {{ card: C, from: number, to: number } | null}
 */
export function nameAt(text, at, cards) {
  /** @type {{ card: C, from: number, to: number } | null} */
  let best = null;
  for (const card of cards) for (const name of card.names) {
    if (!name || (best && name.length <= best.to - best.from)) continue;
    for (let i = text.indexOf(name, Math.max(0, at - name.length)); i >= 0 && i <= at; i = text.indexOf(name, i + 1)) {
      if (i + name.length >= at && !word(text[i - 1]) && !word(text[i + name.length])) { best = { card, from: i, to: i + name.length }; break; }
    }
  }
  return best;
}
