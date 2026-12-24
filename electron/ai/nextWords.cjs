// The words a model considers next (ADR 143). A model's tokens can be pieces of a word, so each one is carried on to the
// end of its word; the prompt stays in the model's cache, so that is quick.

/** @typedef {{ token: string, logprob: number }} Token */
/**
 * @param {(prompt: string, tokens: number, top: boolean) => Promise<{ text: string, top?: Token[] }>} ask the likeliest text after a prompt, with the considered tokens when `top`
 * @param {string} prompt @param {string} name the program that is asked @param {number} [count]
 * @returns {Promise<{ word: string, share: number }[]>} likeliest first
 */
async function nextWords(ask, prompt, name, count = 6) {
  const base = prompt.replace(/ +$/, ''), space = base === prompt ? '' : ' ';   // a token brings its own space
  const top = (await ask(base, 1, true)).top || [];
  if (!top.length) throw new Error(`${name} did not say which words it considered. Update ${name}, then try again.`);
  /** @type {Map<string, number>} */
  const found = new Map();
  const starts = new RegExp(`^${space}[\\p{L}\\p{N}]`, 'u');
  for (const t of [...top].sort((a, b) => b.logprob - a.logprob).filter(x => starts.test(x.token)).slice(0, count + 3)) {
    const m = (t.token + (await ask(base + t.token, 6, false)).text).trimStart().match(/^[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/u);
    if (m) found.set(m[0], (found.get(m[0]) || 0) + Math.exp(t.logprob));
  }
  return [...found].map(([word, share]) => ({ word, share })).sort((a, b) => b.share - a.share).slice(0, count);
}

module.exports = { nextWords };
