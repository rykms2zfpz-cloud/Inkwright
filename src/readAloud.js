// Reading a chapter aloud (ADR 139): the text cut into sentences, and the voices that may read it. No DOM here.

const SHORT = /(?:^|[\s(“"])(?:Mr|Mrs|Ms|Dr|St|Prof|Sgt|Capt|Lt|Col|Gen|Rev|Mt|No|vs)\.\s*$/;
const FRAME = /[\u2500-\u257F]/g;   // the lines a system window is drawn with
const cutter = new Intl.Segmenter('en', { granularity: 'sentence' });

/**
 * The sentences of a chapter as the editor gives it (`plainText`): blocks with a blank line between them.
 * @param {string} text @returns {{ index: number, length: number, say: string }[]} index and length: the place in the text
 */
export function pieces(text) {
  /** @type {{ index: number, length: number, say: string }[]} */
  const out = [];
  const add = (/** @type {number} */ index, /** @type {string} */ part) => {
    const lead = part.length - part.trimStart().length, body = part.trim(), say = body.replace(FRAME, ' ').replace(/\s+/g, ' ').trim();
    if (/[\p{L}\p{N}]/u.test(say)) out.push({ index: index + lead, length: body.length, say });
  };
  for (const m of text.matchAll(/(?:(?!\n\n)[\s\S])+/g)) {
    const block = m[0], skip = block.match(/^\s*#{1,6} /)?.[0].length || 0;
    if (/[\u2500-\u257F]/.test(block)) { let at = m.index; for (const line of block.split('\n')) { add(at, line); at += line.length + 1; } continue; }
    let from = skip, held = '';
    const cut = [...cutter.segment(block.slice(skip).replaceAll('\n', ' '))];
    for (const [i, s] of cut.entries()) {
      held += s.segment;
      if (SHORT.test(held) || /^\p{Ll}/u.test(cut[i + 1]?.segment || '')) continue;   // "Mr." does not end a sentence, nor does “Go!” before "she said"
      add(m.index + from, held);
      from += held.length; held = '';
    }
    if (held) add(m.index + from, held);
  }
  return out;
}

/** The sentence at a place in the text, or the next one; -1 after the last. @param {{ index: number, length: number }[]} list @param {number} offset */
export const nextAt = (list, offset) => list.findIndex(p => p.index + p.length > offset);

/** Only voices that work on this PC: the text of a novel never goes to a voice in the cloud. English first. @param {any[]} all @returns {any[]} */
export const localVoices = all => all.filter(v => v.localService === true).sort((a, b) => Number(/^en/i.test(b.lang)) - Number(/^en/i.test(a.lang)));

/** @param {any[]} voices @param {string} name the chosen one @returns {any} */
export const pickVoice = (voices, name) => voices.find(v => v.name === name) || voices[0] || null;

const ENDS = "(?![\\p{L}\\p{N}]|['’](?!(?:s|d|ll|ve|re|m)(?!\\p{L}))\\p{L})";   // “Kael’s” is Kael, “Kael’an” is another name
/**
 * What the voice is given instead of the names on the author's list (ADR 148). A word with a capital letter is a name and leaves the ordinary
 * word alone; one in small letters is found however it is written. All in one go, so what is put in is not looked at again.
 * @param {{ word: string, as: string }[]} list @returns {(text: string) => string}
 */
export function spokenAs(list) {
  if (!list.length) return text => text;
  const key = (/** @type {string} */ w) => w.replaceAll('’', "'"), words = list.map(x => key(x.word)).sort((a, b) => b.length - a.length);   // the longer name wins
  const to = new Map(list.map(x => [key(x.word), x.as])), loud = new Map(list.map(x => [key(x.word).toUpperCase(), x.as]));
  const find = new RegExp(`(?<![\\p{L}\\p{N}]['’]?)(?:${words.map(w => w.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replaceAll("'", "['’]")).join('|')})${ENDS}`, 'giu');
  return text => text.replace(find, m => to.get(key(m)) ?? to.get(key(m).toLowerCase()) ?? loud.get(key(m)) ?? m);
}
