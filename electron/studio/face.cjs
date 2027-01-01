// @ts-check
// The shape of a character's face in Studio (step 5.6, ADR 104): features from -1 to 1 around MetaHuman's average face, from
// the words of the look, else the usual for sex and race, with a small difference of its own for every character.
// studio/Content/Python/face_shape.py moves the face; keep the feature names the same.
const { createHash } = require('crypto');
const { about } = require('./hair.cjs');

/** @typedef {Record<string, number>} Face */
const FEATURES = ['jawWidth', 'jawSquare', 'chinLength', 'chinForward', 'noseLength', 'noseWidth', 'noseHook', 'lips', 'mouthWidth', 'cheekbones', 'cheeks',
  'eyeSize', 'eyesApart', 'eyeSlant', 'brow', 'foreheadHigh', 'faceWidth'];

/** @type {Record<string, Face>} */
const SEX = {
  male: { jawSquare: 0.5, jawWidth: 0.25, brow: 0.45, lips: -0.25, chinForward: 0.2 },
  female: { jawSquare: -0.35, brow: -0.3, lips: 0.25, cheekbones: 0.25, eyeSize: 0.2 },
};
const UP = 0.8, FULL = 1;
/** What a word says about the thing it stands with. @type {[RegExp, [RegExp, Face][]][]} */
const WORDS = [
  [/\bjaw(line)?\b/, [[/\b(square|angular|chiselled|chiseled)\b/, { jawSquare: FULL }], [/\b(strong|heavy|wide|broad|massive)\b/, { jawWidth: UP, jawSquare: 0.6 }],
    [/\b(narrow|soft|slender|delicate|fine|weak)\b/, { jawWidth: -0.7, jawSquare: -0.7 }]]],
  [/\bchin\b/, [[/\b(pointed|pointy|sharp)\b/, { chinLength: 0.6, jawSquare: -0.8 }], [/\blong\b/, { chinLength: FULL }], [/\b(strong|jutting|prominent)\b/, { chinForward: UP }],
    [/\b(weak|receding|small|short)\b/, { chinForward: -0.8, chinLength: -0.5 }]]],
  [/\bnose\b/, [[/\b(hooked|aquiline|roman|beaky|hawkish)\b/, { noseHook: FULL }], [/\b(snub|button|upturned|turned-up)\b/, { noseLength: -0.8, noseHook: -0.5 }],
    [/\b(long|big|large|prominent)\b/, { noseLength: FULL }], [/\b(small|short|tiny)\b/, { noseLength: -0.7, noseWidth: -0.4 }],
    [/\b(broad|wide|flat|bulbous)\b/, { noseWidth: FULL }], [/\b(narrow|thin|slender|straight|fine)\b/, { noseWidth: -0.7 }]]],
  [/\blips?\b/, [[/\b(full|plump|thick|lush)\b/, { lips: FULL }], [/\b(thin|narrow)\b/, { lips: -1 }]]],
  [/\b(mouth|smile)\b/, [[/\b(wide|broad|big|large)\b/, { mouthWidth: FULL }], [/\b(small|narrow|tiny)\b/, { mouthWidth: -0.8 }]]],
  [/\bcheekbones?\b/, [[/\b(high|sharp|strong|prominent|pronounced)\b/, { cheekbones: FULL }]]],
  [/\bcheeks?\b/, [[/\b(hollow|sunken|gaunt)\b/, { cheeks: -1, cheekbones: 0.4 }], [/\b(round|chubby|full|plump)\b/, { cheeks: FULL }]]],
  [/\beyes?\b/, [[/\b(big|large|wide|huge|round)\b/, { eyeSize: UP }], [/\b(small|narrow|beady|narrowed)\b/, { eyeSize: -0.8 }], [/\bfar apart\b/, { eyesApart: UP }],
    [/\b(close-set|close set)\b/, { eyesApart: -0.8 }], [/\b(slanted|almond|almond-shaped|tilted|upturned)\b/, { eyeSlant: UP }]]],
  [/\bbrows?\b/, [[/\b(heavy|strong|prominent|jutting|beetling)\b/, { brow: FULL }]]],
  [/\bforehead\b/, [[/\b(high|tall|large|big)\b/, { foreheadHigh: UP }], [/\b(low|short)\b/, { foreheadHigh: -0.8 }]]],
  [/\b(face|faced|features)\b/, [[/\b(round|full|chubby)\b/, { cheeks: UP, faceWidth: 0.5 }], [/\b(long|narrow|thin|slim)\b/, { faceWidth: -0.7, chinLength: 0.5 }],
    [/\b(broad|wide)\b/, { faceWidth: UP }], [/\b(gaunt|haggard|hollow)\b/, { cheeks: -1, cheekbones: 0.6 }], [/\b(square)\b/, { jawSquare: UP, jawWidth: 0.5 }],
    [/\b(angular|sharp|chiselled|chiseled)\b/, { cheekbones: 0.7, jawSquare: 0.6, cheeks: -0.4 }], [/\b(heart-shaped|heart shaped)\b/, { jawWidth: -0.6, cheekbones: 0.6, chinLength: 0.3 }],
    [/\b(delicate|soft|fine)\b/, { jawSquare: -0.7, brow: -0.5 }],
    [/\b(strong|craggy|fierce|rugged)\b/, { jawSquare: 0.7, jawWidth: 0.4, brow: 0.7 }]]],
];

/** @param {string} text @returns {Face} what the words say, feature by feature */
function said(text) {
  /** @type {Face} */ const out = {};
  for (const [noun, words] of WORDS) {
    const of = about(text, noun).replace(/\bwide[- ]set\b/g, 'far apart');   // wide-set eyes are not wide eyes
    for (const [re, face] of words) {
      if (!re.test(of)) continue;
      for (const [k, v] of Object.entries(face)) if (!(k in out)) out[k] = v;
    }
  }
  return out;
}

/** A character's own small difference, the same every time. @param {string} id @returns {Face} */
function own(id) {
  const h = createHash('sha256').update(id).digest();
  return Object.fromEntries(FEATURES.map((k, i) => [k, Math.round(((h[i] || 0) / 255 - 0.5) * 60) / 100]));
}

/** @param {any} sheet @returns {string} the race the face comes from: a mix may give the face or head to one race */
function faceRace(sheet) {
  const anc = Array.isArray(sheet.ancestry) ? sheet.ancestry : [];
  const by = (/** @type {string} */ r) => anc.find((/** @type {any} */ a) => (a.regions || []).includes(r))?.race;
  return by('face') || by('head') || require('./metahuman.cjs').baseRace(sheet) || '';
}

/**
 * Every feature from -1 to 1: the sheet's words win over the race's, those over the usual for the sex, and everyone
 * differs a little. @param {any} sheet @param {{ races: Map<string, any> }} lib @returns {Face}
 */
function faceFor(sheet, lib) {
  const words = said(String(sheet.look?.description || ''));
  const presets = lib.races.get(faceRace(sheet))?.presets || {};
  const race = said(((presets[sheet.sex] || presets.female)?.face || []).filter((/** @type {string} */ w) => !/^extra /.test(w)).join('. '));
  const usual = { ...SEX[sheet.sex], ...race }, mine = own(String(sheet.id || ''));
  return Object.fromEntries(FEATURES.map(k => {
    const said = words[k], small = mine[k] || 0, v = said != null ? said + small / 3 : (usual[k] || 0) + small;
    return [k, Math.round(Math.max(-1, Math.min(1, v)) * 100) / 100];
  }));
}

module.exports = { faceFor, said, own, faceRace, FEATURES, SEX, WORDS };
