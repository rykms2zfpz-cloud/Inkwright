// KDP cover sizes and the cover license block (HANDOFF Part 6.4–6.5; ADR 018). Numbers from KDP's help, read
// 2026-12-06: paperback cover G201953020 (spine per page, bleed, formulas, spine text, 300 DPI), eBook cover
// G200645690 (1600 × 2560 px, ratio 1.6, < 50 MB, JPEG/TIFF, RGB), print options G201834180 (page ranges, trims).
// Always compare with KDP's own cover calculator before uploading; the Book view says so.
const { appError } = require('../storage/atomic.cjs');

const BLEED = 0.125;               // inches, top, bottom and outside edges
const SPINE_MARGIN = 0.0625;       // inches of free space between spine text and each fold
const DPI = 300;
const PER_PAGE = /** @type {Record<string, number>} */ ({ white: 0.002252, cream: 0.0025, 'standard-color': 0.002252, 'premium-color': 0.002347 });
// [min, max] pages. Regular trims from KDP's table (5 × 8 in row); large trims (wider than 6.12 in or taller than
// 9 in) use the lower maxima KDP lists for them. Recheck the table when KDP changes it.
const RANGE = /** @type {Record<string, { regular: [number, number], large: [number, number] }>} */ ({
  white: { regular: [24, 828], large: [24, 764] },
  cream: { regular: [24, 776], large: [24, 764] },
  'standard-color': { regular: [72, 600], large: [72, 600] },
  'premium-color': { regular: [24, 828], large: [24, 764] },
});
const TRIMS = ['5x8', '5.06x7.81', '5.25x8', '5.5x8.5', '6x9', '6.14x9.21', '6.69x9.61', '7x10', '7.44x9.69', '7.5x9.25', '8x10', '8.25x6', '8.25x8.25', '8.5x8.5', '8.5x11', '8.27x11.69'];
const EBOOK = Object.freeze({ width: 1600, height: 2560, format: 'jpeg', maxBytes: 50 * 1024 * 1024, ratio: 1.6 });

/** @param {string | { width: number, height: number }} trim */
function parseTrim(trim) {
  if (typeof trim === 'string') {
    if (!TRIMS.includes(trim)) throw appError('COVER_TRIM', `KDP has no paperback trim size ${trim}. Pick one from the list, or enter a custom size.`);
    const [width = 0, height = 0] = trim.split('x').map(Number);
    return { width, height };
  }
  const width = Number(trim?.width), height = Number(trim?.height);
  if (!(width >= 4 && width <= 8.5 && height >= 6 && height <= 11.69)) throw appError('COVER_TRIM', 'A custom trim size must be 4 to 8.5 inches wide and 6 to 11.69 inches high (KDP paperback limits).');
  return { width, height };
}

/**
 * The full-wrap paperback cover (back + spine + front with bleed), in inches and in pixels at 300 DPI.
 * @param {{ trim: string | { width: number, height: number }, pages: number, paper: string }} o
 */
function paperback({ trim, pages, paper }) {
  const per = PER_PAGE[paper];
  if (!per) throw appError('COVER_PAPER', `Unknown paper “${paper}”. KDP paper types: white, cream, standard color, premium color.`);
  const t = parseTrim(trim);
  const large = t.width > 6.12 || t.height > 9;
  const [min, max] = /** @type {typeof RANGE[string]} */ (RANGE[paper])[large ? 'large' : 'regular'];
  const n = Math.round(Number(pages));
  if (!(n >= min && n <= max)) throw appError('COVER_PAGES', `KDP prints ${paper.replace('-', ' ')} paperbacks of this size with ${min} to ${max} pages; this interior has ${n}.`);
  const spine = n * per;
  const width = BLEED + t.width + spine + t.width + BLEED;
  const height = BLEED + t.height + BLEED;
  return {
    trim: t, pages: n, paper, spine, width, height, bleed: BLEED, dpi: DPI,
    px: { width: Math.round(width * DPI), height: Math.round(height * DPI) },
    spineText: n > 79, spineTextWidth: Math.max(0, spine - 2 * SPINE_MARGIN),
    layout: { backX: BLEED, spineX: BLEED + t.width, frontX: BLEED + t.width + spine, frontWidth: t.width },
  };
}

/**
 * Covers are commercial use: only art made with a model whose license allows it may be exported for KDP. A missing
 * or unchecked license blocks too (fail closed). No model at all (the author's own art) is fine.
 * @param {{ modelId?: string, license?: string, nonCommercial?: boolean } | null | undefined} art
 */
function assertCommercial(art) {
  if (!art || (!art.modelId && !art.license)) return;
  const lic = String(art.license || '');
  if (art.nonCommercial || /non-?commercial/i.test(lic)) throw appError('COVER_LICENSE', `The cover art was made with ${art.modelId || 'a model'} (${lic}), which does not allow commercial use, so it can't go on a book you sell. Paint the art again with another model.`);
  if (!lic || lic === 'check') throw appError('COVER_LICENSE', `The license of ${art.modelId || 'the art model'} hasn't been checked, so this cover isn't exported for KDP. Check the model's license page first.`);
}

module.exports = { paperback, assertCommercial, parseTrim, EBOOK, TRIMS, PER_PAGE, BLEED, SPINE_MARGIN, DPI };
