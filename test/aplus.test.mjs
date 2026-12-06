// A+ content (KDP help read 2026-12-06; ADR 028): module sizes, cropping a picture to a module, JPEG under 2 MB at
// 300 DPI, checks on the exported file, and a check of the author's A+ text against KDP's A+ guidelines.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');

const ap = require('../electron/core/aplus.cjs');
const ce = require('../electron/core/coverExport.cjs');

/** A JPEG header (SOI, JFIF APP0 with 72 dpi, SOF0) of the given size, padded to `bytes`. */
function jpeg(w, h, bytes = 0) {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00]);
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  const body = Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof]);
  return Buffer.concat([body, Buffer.alloc(Math.max(0, bytes - body.length - 2)), Buffer.from([0xff, 0xd9])]);
}

test('the modules with sizes KDP publishes: banner 1940 × 600, single and three images 600 × 600', () => {
  const by = Object.fromEntries(ap.MODULES.map(m => [m.id, m]));
  assert.deepEqual([by.banner.width, by.banner.height, by.banner.min], [1940, 600, [970, 300]]);
  assert.deepEqual([by.single.width, by.single.height], [600, 600]);
  assert.deepEqual([by.three.width, by.three.height, by.three.count, by.three.min], [600, 600, 3, [300, 300]]);
  assert.equal(ap.MAX_BYTES, 2 * 1024 * 1024);
});

test('cropping keeps the module’s shape, and the focus picks which part of the picture stays', () => {
  // a tall 832 × 1216 painting into the 1940 × 600 banner: full width, a band 257 px high
  const src = { width: 832, height: 1216 };
  const mid = ap.cropRect(src, { width: 1940, height: 600 }, 'middle');
  assert.equal(mid.width, 832);
  assert.equal(mid.height, 257);
  assert.equal(mid.y, Math.round((1216 - 257) / 2));
  assert.equal(ap.cropRect(src, { width: 1940, height: 600 }, 'top').y, 0);
  assert.equal(ap.cropRect(src, { width: 1940, height: 600 }, 'bottom').y, 1216 - 257);
  // a wide picture into a square: full height, centred left to right
  const sq = ap.cropRect({ width: 1216, height: 832 }, { width: 600, height: 600 }, 'top');
  assert.deepEqual(sq, { x: 192, y: 0, width: 832, height: 832 });
});

test('the JPEG is marked 300 DPI (KDP calls under 200 DPI low resolution), and the quality drops until it fits 2 MB', () => {
  const b = ap.setDpi(jpeg(1940, 600), 300);
  assert.deepEqual([b[13], b.readUInt16BE(14), b.readUInt16BE(16)], [1, 300, 300]);
  assert.equal(ap.dpiOf(b), 300);
  assert.equal(ap.dpiOf(jpeg(10, 10)), 72);
  const tried = [];
  const out = ap.fitUnder(q => { tried.push(q); return jpeg(10, 10, q > 70 ? 3e6 : 1e6); }, ap.MAX_BYTES);
  assert.ok(out.length < ap.MAX_BYTES);
  assert.equal(tried[0], 92);
  assert.ok(tried.at(-1) <= 70);
  assert.throws(() => ap.fitUnder(() => jpeg(10, 10, 3e6), ap.MAX_BYTES), /2 MB/);
});

test('the exported file is checked: exact size, under 2 MB, 300 DPI; a picture smaller than the module is a warning', () => {
  const banner = ap.MODULES.find(m => m.id === 'banner');
  assert.deepEqual(ap.checkFile(ap.setDpi(jpeg(1940, 600), 300), banner), []);
  assert.match(ap.checkFile(ap.setDpi(jpeg(1900, 600), 300), banner)[0], /1940 × 600/);
  assert.match(ap.checkFile(jpeg(1940, 600), banner)[0], /DPI/);
  assert.match(ap.checkFile(ap.setDpi(jpeg(1940, 600, 3e6), 300), banner)[0], /2 MB/);
  assert.deepEqual(ap.sourceWarnings({ width: 2000, height: 2000 }, banner, 'middle'), []);
  assert.match(ap.sourceWarnings({ width: 832, height: 1216 }, banner, 'middle')[0], /blurry/);   // 832 px wide → stretched to 1940
  assert.match(ap.sourceWarnings({ width: 1500, height: 2000 }, banner, 'middle')[0], /a little soft/);
  assert.deepEqual(ap.sourceWarnings({ width: 832, height: 1216 }, ap.MODULES.find(m => m.id === 'single'), 'top'), []);
  assert.equal(ce.jpegSize(jpeg(1940, 600)).width, 1940);
});

test('A+ text is checked against KDP’s guidelines in plain words; fine text has no notes', () => {
  assert.deepEqual(ap.checkText('Three sisters cross a drowned kingdom to bring back the light. A slow-burn fantasy of storms and ledgers.'), []);
  const notes = (/** @type {string} */ t) => ap.checkText(t).map(n => n.rule);
  assert.ok(notes('Only $2.99 this week!').includes('price'));
  assert.ok(notes('Get a FREE bonus chapter').includes('promotion'));
  assert.ok(notes('Buy now and add to cart').includes('promotion'));
  assert.ok(notes('The latest book, on sale now').includes('time'));
  assert.ok(notes('The #1 rated fantasy, top-rated by readers').includes('boast'));
  assert.ok(notes('Visit www.example.com or mail me at me@example.com').includes('link'));
  assert.ok(notes('Mail me at me@example.com').includes('contact'));
  assert.ok(notes('Call +49 151 2345678').includes('contact'));
  assert.ok(notes('“Loved it!” – five-star review from a reader').includes('review'));
  assert.ok(notes('THE MOST EPIC SAGA EVER').includes('caps'));
  assert.ok(notes('She had 3 brothers').includes('numbers'));
  assert.ok(notes('Read it free with Kindle Unlimited').includes('promotion'));
  for (const n of ap.checkText('Only $2.99, buy now at www.x.com')) assert.match(n.message, /\S/);
});

test('a tiny picture still gives a crop of at least one pixel (never an empty image)', () => {
  const r = ap.cropRect({ width: 1, height: 1 }, { width: 1940, height: 600 }, 'middle');
  assert.ok(r.width >= 1 && r.height >= 1);
});
