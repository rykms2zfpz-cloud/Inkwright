// Names for generated places (M16 item 22, ADR 081): syllables put together from the seed, in a few styles.
/** @type {Record<string, { a: string[], b: string[], c: string[] }>} first, middle (may be left out) and last part */
const STYLES = {
  plain: { a: ['Ash', 'Barrow', 'Brack', 'Cold', 'Dun', 'East', 'Elder', 'Fair', 'Grey', 'Hal', 'Harrow', 'Kings', 'Lang', 'Marl', 'Mill', 'Mor', 'Nor', 'Oak', 'Penn', 'Raven', 'Red', 'Salt', 'Sel', 'Stan', 'Thorn', 'Wal', 'West', 'Whit', 'Win', 'Wood'], b: ['', '', '', 'en', 'er', 'ing'], c: ['bridge', 'brook', 'burn', 'bury', 'cross', 'dale', 'don', 'fell', 'field', 'ford', 'gate', 'ham', 'haven', 'hold', 'hollow', 'ley', 'march', 'mere', 'mouth', 'stead', 'stow', 'ton', 'wall', 'wick'] },
  flowing: { a: ['Ae', 'Ala', 'Ari', 'Cala', 'Cele', 'Ela', 'Eri', 'Fae', 'Ilu', 'Ithi', 'Lae', 'Lori', 'Mira', 'Nae', 'Ora', 'Sae', 'Sila', 'Thae', 'Vali', 'Yla'], b: ['', 'la', 'li', 'ne', 'ra', 'ri', 'the', 'vi'], c: ['dell', 'lien', 'lis', 'lond', 'mar', 'neth', 'nor', 'riel', 'rin', 'thas', 'thil', 'viel', 'wen'] },
  hard: { a: ['Bar', 'Bel', 'Bor', 'Dor', 'Dur', 'Far', 'Gar', 'Gor', 'Grim', 'Kar', 'Kaz', 'Khor', 'Mor', 'Nor', 'Thar', 'Thor', 'Tor', 'Vor'], b: ['', '', 'a', 'ga', 'ra', 'u'], c: ['bak', 'dak', 'dum', 'gard', 'grund', 'heim', 'kar', 'kor', 'mund', 'rak', 'rok', 'run', 'thak', 'zad'] },
  harsh: { a: ['Bra', 'Dre', 'Gra', 'Gru', 'Kra', 'Mog', 'Nar', 'Ragh', 'Skar', 'Skul', 'Sna', 'Ugh', 'Ur', 'Vra', 'Zug'], b: ['', '', 'a', 'o', 'u'], c: ['bash', 'dash', 'gash', 'gol', 'gut', 'kash', 'mok', 'nak', 'rag', 'shak', 'thog', 'zog'] },
  hissing: { a: ['Azh', 'Ess', 'Hiss', 'Issa', 'Ksa', 'Sha', 'Sith', 'Sla', 'Ssa', 'Syth', 'Vesh', 'Xis', 'Zar', 'Zhi'], b: ['', 'a', 'i', 'li', 'ra', 'si'], c: ['keth', 'liss', 'nath', 'ris', 'seth', 'shar', 'ssk', 'thiss', 'vex', 'zara'] },
  bright: { a: ['Bel', 'Cor', 'Dy', 'Fen', 'Hali', 'Jo', 'Kei', 'Lu', 'Mei', 'Ny', 'Pell', 'Ri', 'Sun', 'Ta', 'Wis'], b: ['', 'a', 'e', 'i', 'o'], c: ['bell', 'chi', 'la', 'lo', 'mo', 'na', 'ni', 'ra', 'sa', 'tani', 'vo', 'ya'] },
};

/** @param {() => number} r @param {string} [style] @param {Set<string>} [used] names that are taken; the new one is added */
function placeName(r, style = 'plain', used = new Set()) {
  const s = /** @type {{ a: string[], b: string[], c: string[] }} */ (STYLES[style] || STYLES.plain), pick = (/** @type {string[]} */ xs) => xs[Math.floor(r() * xs.length)] || '';
  let name = '';
  for (let i = 0; i < 12; i++) {
    name = (pick(s.a) + pick(s.b) + pick(s.c)).replace(/(.)\1\1/g, '$1$1').replace(/(er|en|ing)(?:er|en|ing)/, '$1').replace(/([aeiou])\1(?=[aeiou])/g, '$1');
    if (!used.has(name)) break;
  }
  used.add(name);
  return name;
}

module.exports = { placeName, STYLES };
