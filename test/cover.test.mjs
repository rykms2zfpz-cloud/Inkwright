// M9 (HANDOFF Part 6.4–6.6): the KDP cover size calculator against KDP's own examples and formulas
// (kdp.amazon.com help G201953020, read 2026-12-06), the eBook cover spec, and the license block.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const cover = require('../electron/core/cover.cjs');

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

test('KDP example: 6×9 in, 500 cream pages → 1.25 in spine, 13.5 × 9.25 in wrap, 4050 × 2775 px at 300 DPI', () => {
  const w = cover.paperback({ trim: '6x9', pages: 500, paper: 'cream' });
  near(w.spine, 1.25);
  near(w.width, 13.5);
  near(w.height, 9.25);
  assert.deepEqual([w.px.width, w.px.height], [4050, 2775]);
  assert.equal(w.spineText, true);
});

test('spine per page for each paper, and the formula Bleed + Back + Spine + Front + Bleed', () => {
  for (const [paper, per] of [['white', 0.002252], ['cream', 0.0025], ['standard-color', 0.002252], ['premium-color', 0.002347]]) {
    for (const pages of [24, 79, 80, 500, 800]) {
      if (paper === 'standard-color' && (pages < 72 || pages > 600)) continue;
      if (pages > 776 && paper === 'cream') continue;
      const w = cover.paperback({ trim: '5x8', pages, paper });
      near(w.spine, pages * per);
      near(w.width, 0.125 + 5 + pages * per + 5 + 0.125);
      near(w.height, 0.125 + 8 + 0.125);
    }
  }
});

test('spine text only on books with more than 79 pages; the spine safe margin is 0.0625 in each side', () => {
  assert.equal(cover.paperback({ trim: '6x9', pages: 79, paper: 'white' }).spineText, false);
  assert.equal(cover.paperback({ trim: '6x9', pages: 80, paper: 'white' }).spineText, true);
  const w = cover.paperback({ trim: '6x9', pages: 300, paper: 'white' });
  near(w.spineTextWidth, 300 * 0.002252 - 2 * 0.0625);
  // where the parts sit on the wrap, left to right: bleed, back, spine, front, bleed
  near(w.layout.spineX, 0.125 + 6);
  near(w.layout.frontX, 0.125 + 6 + w.spine);
});

test('page counts outside KDP\'s range for the trim and paper are refused with a plain message', () => {
  assert.throws(() => cover.paperback({ trim: '6x9', pages: 23, paper: 'white' }), /24/);
  assert.throws(() => cover.paperback({ trim: '5x8', pages: 800, paper: 'cream' }), /776/);
  assert.throws(() => cover.paperback({ trim: '5x8', pages: 70, paper: 'standard-color' }), /72/);
  assert.throws(() => cover.paperback({ trim: '6x9', pages: 200, paper: 'glossy' }), /paper/i);
  assert.throws(() => cover.paperback({ trim: '20x30', pages: 200, paper: 'white' }), /trim/i);
});

test('a custom trim size works inside KDP\'s limits (4–8.5 in wide, 6–11.69 in high)', () => {
  const w = cover.paperback({ trim: { width: 5.25, height: 8 }, pages: 200, paper: 'white' });
  near(w.width, 0.25 + 10.5 + 200 * 0.002252);
  assert.throws(() => cover.paperback({ trim: { width: 3, height: 8 }, pages: 200, paper: 'white' }), /trim/i);
});

test('the Kindle eBook cover is 1600 × 2560 px RGB JPEG, under 50 MB', () => {
  assert.deepEqual(cover.EBOOK, { width: 1600, height: 2560, format: 'jpeg', maxBytes: 50 * 1024 * 1024, ratio: 1.6 });
});

test('the license block: a non-commercial or unchecked art model can\'t go on a KDP cover', () => {
  assert.doesNotThrow(() => cover.assertCommercial({ modelId: 'z-image-turbo-gguf', license: 'Apache-2.0' }));
  assert.throws(() => cover.assertCommercial({ modelId: 'flux1-dev', license: 'FLUX.1 [dev] Non-Commercial License' }), /non-commercial/i);
  assert.throws(() => cover.assertCommercial({ modelId: 'nova-anime-xl', license: 'check' }), /license/i);
  assert.throws(() => cover.assertCommercial({ modelId: 'unknown-thing', license: '' }), /license/i);
  assert.doesNotThrow(() => cover.assertCommercial(null));   // the author's own art: no model at all
});

// ---------- layout (HANDOFF 6.1–6.3): the app sets all type; the art has none ----------
const layout = require('../electron/core/coverLayout.cjs');
const FONTS = 'resources/fonts';
const SPEC = { title: 'The Keeper’s Light', series: 'Saltmere', number: 2, author: 'T. L. Writer', tagline: 'Every lamp has a keeper.', blurb: 'Wren lights forty-one lamps.\n\nTonight there are forty-two.', artUrl: 'data:image/png;base64,AAAA' };

test('the eBook front is a 1600 × 2560 page with the shipped fonts, title, series badge and author', () => {
  const html = layout.front(SPEC, { fontDir: FONTS });
  assert.match(html, /width:\s*1600px/);
  assert.match(html, /height:\s*2560px/);
  assert.match(html, /@font-face[^}]*Cinzel/);
  assert.equal(html.match(/url\('data:font\/ttf;base64,/g).length, 2);   // built in: the packaged app can't load files into this page (ADR 067)
  assert.doesNotMatch(html, /file:/);
  assert.throws(() => layout.front({ ...SPEC, artUrl: 'file:///C:/x.png' }, { fontDir: FONTS }), /picture on this PC/);
  for (const s of ['The Keeper’s Light', 'Saltmere', 'Book 2', 'T. L. Writer', 'Every lamp has a keeper.']) assert.ok(html.includes(s), s);
});

test('text is escaped, never markup', () => {
  const html = layout.front({ ...SPEC, title: '<img src=x onerror=alert(1)>' }, { fontDir: FONTS });
  assert.ok(!html.includes('<img src=x'));
  assert.ok(html.includes('&lt;img'));
  assert.throws(() => layout.front({ ...SPEC, accent: 'red;}</style><script>' }, { fontDir: FONTS }), /colou?r/i);
});

test('the paperback wrap puts back, spine and front at the calculated inches, spine text only above 79 pages', () => {
  const dims = cover.paperback({ trim: '6x9', pages: 500, paper: 'cream' });
  const html = layout.wrap(SPEC, dims, { fontDir: FONTS });
  assert.match(html, /size:\s*13\.5in 9\.25in/);
  assert.match(html, /left:\s*6\.125in/);              // spine starts after bleed + back
  assert.match(html, /width:\s*1\.25in/);              // spine width
  assert.match(html, /class="spine-text"/);
  assert.match(html, /text-orientation:\s*sideways/);   // punctuation like ’ turns with the letters on the spine
  assert.match(html, /class="barcode"/);
  assert.ok(html.includes('Tonight there are forty-two.'));
  const thin = layout.wrap(SPEC, cover.paperback({ trim: '6x9', pages: 60, paper: 'white' }), { fontDir: FONTS });
  assert.ok(!thin.includes('class="spine-text"'));
});

test('the longest word of the title is never cut in two', () => {
  const px = title => Number(layout.front({ ...SPEC, title, titlePx: 320 }, { fontDir: FONTS }).match(/\.title \{ font: 700 ([\d.]+)px/)[1]);
  assert.equal(px('Ash'), 320);
  assert.ok(px('The Extraordinary Ledger') < 145);
});

test('a long title stays on the spine, and the back cover text stays above the barcode or a warning says so', () => {
  const long = 'The Extraordinary Ledger of the Drowned Harbour', text = n => Array.from({ length: 4 }, () => `${Array.from({ length: n / 4 }, () => 'ledger').join(' ')}.`).join('\n\n');
  const at = (s, o) => layout.fitWrap({ ...SPEC, ...s }, cover.paperback({ paper: 'cream', ...o }));
  const short = at({ title: 'The Ember Road', author: 'Ann Vale', blurb: text(80) }, { trim: '6x9', pages: 300 });
  assert.equal(short.blurb, 0.17); assert.ok(short.spine > 0.3); assert.deepEqual(short.warnings, []);
  const small = at({ title: long, author: 'Ann Vale', blurb: text(200) }, { trim: '5x8', pages: 400 });
  assert.ok(small.spine < 0.2 && small.spine > 0.097, String(small.spine));
  assert.ok(small.blurb < 0.17);
  assert.match(at({ title: long, blurb: text(400) }, { trim: '5x8', pages: 400 }).warnings.join(' '), /barcode/);
  assert.match(at({ title: `${long} ${long} ${long}` }, { trim: '5x8', pages: 400 }).warnings.join(' '), /spine/);
  assert.match(layout.wrap({ ...SPEC, title: long }, cover.paperback({ trim: '5x8', pages: 400, paper: 'cream' }), { fontDir: FONTS }), /white-space: nowrap/);
});

test('the wide banner: 2500 × 625, words in the middle or none, long titles get smaller letters, nothing from outside', () => {
  const size = (/** @type {string} */ html) => Number(/font: 700 (\d+)px/.exec(html)?.[1]);
  const html = layout.banner(SPEC, { part: 20 }, { fontDir: FONTS });
  assert.match(html, /width: 2500px; height: 625px/);
  assert.match(html, /50% 20% \/ cover/);
  assert.ok(html.includes('The Keeper’s Light') && html.includes('T. L. Writer'));
  assert.ok(!layout.banner(SPEC, { words: false }, { fontDir: FONTS }).includes('T. L. Writer'));
  assert.ok(size(layout.banner({ ...SPEC, title: 'Ash' }, {}, { fontDir: FONTS })) > size(layout.banner({ ...SPEC, title: 'The Very Long Road to the Last of the Drowned Bells' }, {}, { fontDir: FONTS })));
  assert.ok(size(layout.banner({ ...SPEC, title: 'Unterwasserglockenturmwaechter' }, {}, { fontDir: FONTS })) < 80);
  for (const part of [-5, 500, NaN, '0;}</style>']) assert.match(layout.banner(SPEC, /** @type {any} */ ({ part }), { fontDir: FONTS }), /50% (0|50|100)% \/ cover/);
  assert.ok(!layout.banner({ ...SPEC, title: '<b>x' }, {}, { fontDir: FONTS }).includes('<b>x'));
  assert.throws(() => layout.banner({ ...SPEC, artUrl: 'https://x.test/a.png' }, {}, { fontDir: FONTS }), /picture on this PC/);
});

test('thumbnail check: a title too small or too faint at Amazon thumbnail size gets a warning', () => {
  assert.deepEqual(layout.thumbnailCheck({ titlePx: 200, contrast: 7 }), []);
  assert.match(layout.thumbnailCheck({ titlePx: 110, contrast: 7 })[0], /thumbnail/i);
  assert.match(layout.thumbnailCheck({ titlePx: 200, contrast: 1.6 })[0], /contrast/i);
  assert.ok(Math.abs(layout.contrast('#ffffff', [0, 0, 0]) - 21) < 0.01);
  assert.ok(Math.abs(layout.contrast('#777777', [119, 119, 119]) - 1) < 0.01);
});
