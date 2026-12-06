// A+ content images and text for a book's Amazon page (ADR 028). From KDP's help, read 2026-12-06:
// A+ Content Guidelines G4WB7VPPEAREHAAD (JPG/PNG, RGB, "under 2 MB", no prices, promotions, time-sensitive words,
// boastful claims, links, contact details or customer reviews), Create A+ Content G8EP5W6H9CY7T8GS ("We won't
// re-size images", 300 DPI, "less than 200 DPI is considered low resolution"), A+ Content Examples GCKLH8V7ULLD5EXY
// (sizes below; "Don't add text to your background image"). Only modules whose size KDP publishes are offered.
// Inkwright never uploads: the author adds the files in KDP's A+ Content Manager after the book is live.

const MAX_BYTES = 2 * 1024 * 1024;   // the Guidelines' "under 2 MB" (the Examples page says 3 MB: the stricter one wins)
const DPI = 300;
const MODULES = Object.freeze([
  { id: 'banner', title: 'Image & text overlay (wide banner)', width: 1940, height: 600, min: [970, 300], count: 1,
    note: 'Put the words in Amazon’s overlay box, not in the picture.' },
  { id: 'single', title: 'Single left image', width: 600, height: 600, min: [600, 180], count: 1,
    note: 'The text goes next to the picture, in Amazon’s text box.' },
  { id: 'three', title: 'Three images and text', width: 600, height: 600, min: [300, 300], count: 3,
    note: 'Three square pictures, each with a short caption in Amazon’s boxes. Avoid text in the pictures.' },
]);

/**
 * The part of the source picture that becomes the module image: the module's shape, as big as fits, placed by
 * `focus` (top / middle / bottom for tall pictures; wide pictures are always centred left to right).
 * @param {{ width: number, height: number }} src @param {{ width: number, height: number }} target @param {string} [focus]
 */
function cropRect(src, target, focus = 'middle') {
  const want = target.width / target.height;
  let width = src.width, height = Math.max(1, Math.round(src.width / want));
  if (height > src.height) { height = src.height; width = Math.max(1, Math.round(src.height * want)); }
  const x = Math.round((src.width - width) / 2);
  const free = src.height - height;
  const y = focus === 'top' ? 0 : focus === 'bottom' ? free : Math.round(free / 2);
  return { x, y, width, height };
}

/** Index of the JFIF APP0 segment's units byte, or -1. @param {Buffer} b */
function jfif(b) {
  return b.length > 18 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff && b[3] === 0xe0 && b.toString('latin1', 6, 11) === 'JFIF\0' ? 13 : -1;
}
/** The same JPEG marked `dpi` dots per inch (pixels are unchanged). @param {Buffer} b @param {number} dpi */
function setDpi(b, dpi) {
  const i = jfif(b);
  if (i < 0) throw new Error('The A+ picture is not a JPEG file Inkwright can mark with 300 DPI.');
  const out = Buffer.from(b);
  out[i] = 1;   // dots per inch
  out.writeUInt16BE(dpi, i + 1);
  out.writeUInt16BE(dpi, i + 3);
  return out;
}
/** The DPI a JPEG says it has (72 when it says nothing useful). @param {Buffer} b */
function dpiOf(b) {
  const i = jfif(b);
  if (i < 0 || b[i] !== 1) return 72;
  return Math.min(b.readUInt16BE(i + 1), b.readUInt16BE(i + 3));
}

/** Encodes with falling JPEG quality until the file is under `max` bytes. @param {(quality: number) => Buffer} encode @param {number} max */
function fitUnder(encode, max) {
  for (const q of [92, 88, 84, 80, 75, 70, 65, 60]) {
    const b = encode(q);
    if (b.length < max) return b;
  }
  throw new Error('The picture stays above 2 MB even at lower quality. Pick a calmer picture or another module.');
}

/** Problems with an exported A+ JPEG (none = fine). @param {Buffer} b @param {{ width: number, height: number }} m */
function checkFile(b, m) {
  const s = require('./coverExport.cjs').jpegSize(b);
  if (!s) return ['The A+ picture is not a JPEG file.'];
  const out = [];
  if (s.width !== m.width || s.height !== m.height) out.push(`The A+ picture is ${s.width} × ${s.height} px; this module needs ${m.width} × ${m.height} px (Amazon doesn’t resize).`);
  if (b.length >= MAX_BYTES) out.push('The A+ picture is 2 MB or more; KDP takes files under 2 MB.');
  if (dpiOf(b) < DPI) out.push(`The A+ picture says ${dpiOf(b)} DPI; KDP asks for ${DPI} DPI.`);
  return out;
}

/** Warnings about the source picture for a module (none = fine). @param {{ width: number, height: number }} src @param {any} m @param {string} focus */
function sourceWarnings(src, m, focus) {
  if (!src?.width || !src?.height) return [];
  const r = cropRect(src, m, focus);
  const out = [];
  // Inkwright always exports the exact module size, so the question is only how far the picture gets stretched.
  if (r.width < m.width * 0.5) out.push(`The part of this picture that fits is ${r.width} × ${r.height} px and gets stretched more than twice to ${m.width} × ${m.height}, so it will look blurry. Pick a bigger picture (cover art is enlarged 4×), or another module.`);
  else if (r.width < m.width * 0.9) out.push(`The part of this picture that fits is ${r.width} × ${r.height} px and gets stretched to ${m.width} × ${m.height}, so it will look a little soft. A bigger or wider picture looks sharper.`);
  return out;
}

// KDP's A+ Content Guidelines, as plain notes. These are hints: KDP's reviewers decide.
const TEXT_RULES = [
  { rule: 'price', re: /[$€£¥]\s?\d|\d+[.,]\d{2}\s?(€|\$|usd|eur|gbp)\b|\b(price|priced|pricing)\b/i, message: 'Prices aren’t allowed in A+ content.' },
  { rule: 'promotion', re: /\b(free|bonus|affordable|buy now|add to cart|discount\w*|deals?|cheap\w*|kindle unlimited|kindle ?\+|giveaway)\b/i, message: 'Promotions aren’t allowed (free, bonus, buy now, add to cart, discounts, Kindle Unlimited).' },
  { rule: 'time', re: /\b(now|new|newest|latest|yet|on sale|this week|today|limited time|christmas|black friday|holiday\w*)\b/i, message: 'Time-sensitive words aren’t allowed (now, new, latest, yet, on sale, holidays).' },
  { rule: 'boast', re: /#\s?1\b|\bnumber one\b|\btop[- ]rated\b|\bbest[- ]?sell\w*|\bbest ever\b|\baward[- ]winning\b/i, message: 'Boastful claims aren’t allowed (#1, top-rated, bestselling). An award needs its name, source and date.' },
  { rule: 'link', re: /\bhttps?:\/\/|\bwww\.|\b[\w-]+\.(com|net|org|de|io|co|uk|me|app)\b/i, message: 'Links and web addresses aren’t allowed, not even to your other books.' },
  { rule: 'contact', re: /[\w.+-]+@[\w-]+\.[\w.]+|\+?\d[\d\s()/-]{7,}\d|\bcontact (us|me)\b/i, message: 'Contact details (email, phone, “contact us”) aren’t allowed.' },
  { rule: 'review', re: /\b(reviews?|reviewed|reviewers?|[1-5]|one|two|three|four|five)[- ]stars?\b|\breviews?\b|★/i, message: 'Customer reviews aren’t allowed. Up to four quotes from well-known publications or public figures are, with their name.' },
  { rule: 'caps', re: /\b[A-Z]{2,}(?:\s+[A-Z]{2,}){2,}\b/, message: 'Strings of words in capitals aren’t allowed.' },
  { rule: 'numbers', re: /(?<![\d$€£.,#])\b[1-9]\b(?![.,]\d)/, message: 'Spell out numbers under 10 (three brothers, not 3 brothers).' },
];

/** Notes on A+ text: one per broken rule, with the words that broke it. @param {string} text */
function checkText(text) {
  const t = String(text || '');
  return TEXT_RULES.flatMap(r => {
    const m = t.match(r.re);
    return m ? [{ rule: r.rule, message: r.message, found: m[0].trim() }] : [];
  });
}

module.exports = { MODULES, MAX_BYTES, DPI, cropRect, setDpi, dpiOf, fitUnder, checkFile, sourceWarnings, checkText };
