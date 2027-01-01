// @ts-check
// Which of MetaHuman's own hairstyles, beards and hair colours a character gets in Studio (step 5.6, ADR 103).
// Worked out from the sheet's hair words and what its look says about hair; studio/Content/Python/human_hair.py puts it on.

/** Hair colours: melanin, redness, whiteness (checked by render). Longer names first when matching. @type {Record<string, [number, number, number]>} */
const NATURAL = {
  black: [1, 0, 0], 'jet black': [1, 0, 0], raven: [1, 0, 0], 'dark brown': [0.9, 0.25, 0], 'stringy brown': [0.75, 0.3, 0], 'curly brown': [0.75, 0.3, 0],
  brown: [0.75, 0.3, 0], 'light brown': [0.65, 0.3, 0], chestnut: [0.8, 0.5, 0], auburn: [0.82, 0.7, 0], red: [0.72, 0.95, 0], ginger: [0.6, 1, 0],
  copper: [0.65, 1, 0], orange: [0.52, 1, 0], 'strawberry blond': [0.45, 0.6, 0], 'dark blond': [0.5, 0.3, 0], 'sandy': [0.48, 0.3, 0],
  blond: [0.37, 0.35, 0], blonde: [0.37, 0.35, 0], gold: [0.42, 0.6, 0], golden: [0.42, 0.6, 0], tawny: [0.6, 0.5, 0],
  'platinum blond': [0.2, 0.05, 0], 'platinum blonde': [0.2, 0.05, 0], platinum: [0.2, 0.05, 0], cream: [0.2, 0.05, 0.3],
  'iron grey': [0.9, 0.1, 0.45], 'ash grey': [0.7, 0.1, 0.5], grey: [0.7, 0.1, 0.6], gray: [0.7, 0.1, 0.6], silver: [0.6, 0, 0.8], white: [0, 0, 1],
};

/** Colours no human grows: pale strands with a dye. @type {Record<string, string>} */
const DYES = {
  'dark green': '#1c5a30', 'sea green': '#2e9a7a', 'moss-like': '#5a7a2e', 'green-tinged': '#6a7a4a', green: '#2e8a40', 'pale lilac': '#c4a8e0',
  lilac: '#b088d8', lavender: '#b8a0e0', purple: '#6a2ea0', violet: '#6a3ab0', 'dark blue': '#1a2c80', blue: '#2060d0', turquoise: '#20b0b0', teal: '#1c8080',
  pink: '#e070a8', magenta: '#c02a80', crimson: '#a01020', scarlet: '#c01818',
};
const COLOUR_WORDS = [...Object.keys(NATURAL), ...Object.keys(DYES)].sort((a, b) => b.length - a.length);

// Parts and race words that take the place of human hair.
const NO_HAIR = new Set(['muzzle', 'mushroom-cap', 'flame-hair', 'leaf-hair', 'water-body', 'slime-body', 'full-fur', 'feathers']);
const NOT_HAIR = /^(none|fur|leaves|vines|blossoms|wisps|feathered crests|.*-like \()/;

/** The first colour named (the longest name wins at the same place). @param {string} text */
function colourIn(text) {
  let best = '', at = Infinity;
  for (const w of COLOUR_WORDS) {
    const m = new RegExp(`(^|[^a-z])${w.replace(/-/g, '[- ]')}($|[^a-z])`).exec(text);
    if (m && m.index < at) { best = w; at = m.index; }
  }
  return best;
}

/**
 * The words that describe `noun` in running text: those just before it ("long, dark hair") and just after it
 * ("hair in a loose braid"), not those about something else ("long legs, black hair"). @param {string} text @param {RegExp} noun
 */
function about(text, noun) {
  /** @type {string[]} */ const out = [];
  for (const sentence of text.toLowerCase().split(/[.;:!?\n]+/)) {
    const pieces = sentence.split(/,|\band\b|\bwith\b|\bbut\b/).map(s => s.trim()).filter(Boolean);
    pieces.forEach((piece, i) => {
      if (!noun.test(piece)) return;
      let words = piece;
      for (let k = i - 1; k >= 0 && !/\s/.test(pieces[k] || ''); k--) words = `${pieces[k]} ${words}`;   // "long, dark hair"
      out.push(words);
    });
  }
  return out.join(' | ');
}

/** Hairstyles by a word that names one. First match wins. @type {[RegExp, string][]} */
const NAMED = [
  [/\bmohawk\b/, 'Hair_M_Mohawk'], [/\bcorn ?rows?\b/, 'Hair_S_Cornrows'], [/\b(dreadlocks?|dreads|locs)\b/, 'Hair_M_TwistedBraids'],
  [/\b(ponytail|pony tail)\b/, 'Hair_S_LowPonytail'], [/\b(topknot|hair bun|buns?|updo)\b/, 'Hair_S_UpdoBuns'],
  [/\b(braids?|braided|plaits?|plaited)\b/, 'Hair_M_TwistedBraids'], [/\bafro\b/, 'Hair_L_AfroCurly'], [/\bpixie\b/, 'Hair_S_Pixie'],
  [/\b(balding|receding|thinning)\b/, 'Hair_S_HairLoss'], [/\b(buzz ?cut|crew ?cut|cropped|shorn|stubbly)\b/, 'Hair_S_BuzzCut'],
  [/\b(slicked|slick)\b/, 'Hair_S_SlickBack'],
];
const BALD = /\b(bald|hairless|no hair|shaved head|shaven head|shaven-headed|shaved bare)\b/;

/** By length, then texture. @type {Record<string, Record<string, string>>} */
const BY_LENGTH = {
  long: { straight: 'Hair_L_Straight', curly: 'Hair_L_AfroCurly', wavy: 'Hair_L_MessyClumps', messy: 'Hair_L_MessyClumps', fringe: 'Hair_L_StraightBangs' },
  medium: { straight: 'Hair_M_BobStraight', curly: 'Hair_M_BobCurly', wavy: 'Hair_M_Layered', messy: 'Hair_M_BobMessy', fringe: 'Hair_M_BobBangs' },
  short: { straight: 'Hair_S_Casual', curly: 'Hair_S_Coil', wavy: 'Hair_S_SweptUp', messy: 'Hair_S_Messy', fringe: 'Hair_S_SideSweptFringe' },
};
/** The usual style when the sheet says nothing about it. @type {Record<string, string>} */
const USUAL = { female: 'long', male: 'short' };

/** @param {string} words what is said about the hair @param {string} sex */
function styleFor(words, sex) {
  const named = NAMED.find(([re]) => re.test(words));
  if (named) return named[1];
  const length = /\b(shoulder[- ]length|chin[- ]length|medium|bob|bobbed)\b/.test(words) ? 'medium' : /\b(long|waist[- ]length|flowing)\b/.test(words) ? 'long'
    : /\bshort\b/.test(words) ? 'short' : USUAL[sex] || 'medium';
  const texture = /\b(curly|curls|coiled|kinky|frizzy)\b/.test(words) ? 'curly' : /\b(wavy|waves)\b/.test(words) ? 'wavy'
    : /\b(messy|wild|tousled|unkempt|shaggy|tangled)\b/.test(words) ? 'messy' : /\b(fringe|bangs)\b/.test(words) ? 'fringe' : 'straight';
  return BY_LENGTH[length]?.[texture];
}

/** Beard and moustache said in the text. @param {string} text @returns {Record<string, string>} */
function beardFor(text) {
  const words = about(text, /\b(beards?|bearded|stubble|goatee|moustache|mustache)\b/);
  if (!words || /\b(no|without|never|beardless|clean[- ]shaven)\b/.test(words)) return {};
  /** @type {Record<string, string>} */ const out = {};
  if (/\bgoatee\b/.test(words)) out.Beard = 'Goatee_M_Pointed';
  else if (/\bstubble\b/.test(words)) out.Beard = 'Beard_S_Stubble';
  else if (/\b(beards?|bearded)\b/.test(words)) out.Beard = /\b(long|thick|full|bushy|braided|great)\b/.test(words) ? 'Beard_L_Full' : 'Beard_S_Full';
  if (/\b(moustache|mustache)\b/.test(words)) out.Mustache = 'Mustache_L_Full';
  return out;
}

/**
 * The hair Studio puts on, or null for a head without any.
 * @param {any} sheet @param {any} race the base race's template @param {string[]} parts the character's parts
 * @returns {{ slots: Record<string, string>, color: { Melanin: number, Redness: number, Whiteness: number }, dye: string | null } | null}
 */
function hairFor(sheet, race, parts = []) {
  if (parts.some(p => NO_HAIR.has(p))) return null;
  const look = sheet.look || {};
  const own = String(look.hair || '').trim().toLowerCase(), text = String(look.description || '');
  const said = `${own} | ${about(text, /\b(hair|haired|bald|balding|hairless|braids?|ponytail|bun|buns|mohawk|dreadlocks|cornrows|afro|curls|shaven?-headed|shaved head|shaven head)\b/)}`;
  /** @type {string[]} */ const raceWords = own ? [] : (race?.look?.hair || []).map((/** @type {string} */ w) => w.toLowerCase());
  const raceColour = raceWords.find(w => !NOT_HAIR.test(w) && colourIn(w));
  // A race whose list starts with none, leaves, fur …: no hair, brows or lashes, unless the sheet itself says so.
  if (!own && !said.includes('hair') && raceWords.length && NOT_HAIR.test(raceWords[0] || '')) return null;
  const colour = colourIn(own) || colourIn(said) || (raceColour ? colourIn(raceColour) : '') || 'brown';
  const [Melanin, Redness, Whiteness] = NATURAL[colour] ?? [0, 0, 0];
  /** @type {Record<string, string>} */ const slots = {};
  const bald = BALD.test(said) || /^(none|no)$/.test(own);
  if (!bald) slots.Hair = `WI_${styleFor(`${said} ${raceColour || ''}`, sheet.sex)}`;
  slots.Eyebrows = `WI_${sheet.sex === 'male' ? 'Eyebrows_M_Thick' : 'Eyebrows_M_Natural'}`;
  slots.Eyelashes = `WI_${sheet.sex === 'male' ? 'Eyelashes_S_Fine' : 'Eyelashes_L_SlightCurl'}`;
  for (const [slot, style] of Object.entries(beardFor(text))) slots[slot] = `WI_${style}`;
  return { slots, color: { Melanin, Redness, Whiteness }, dye: DYES[colour] ?? null };
}

module.exports = { hairFor, styleFor, colourIn, about, NATURAL, DYES, NAMED, BY_LENGTH };
