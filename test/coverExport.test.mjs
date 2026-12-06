// M9 (HANDOFF Part 6.3–6.6): the Cover studio's data and the checks on exported files. The rendering itself
// (Electron capturePage / printToPDF) is covered by test/e2e/cover.e2e.mjs.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ce = require('../electron/core/coverExport.cjs');
const cover = require('../electron/core/cover.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const novel = () => createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-cover-')));

/** A minimal JPEG header: SOI, APP0, SOF0 with the given size. */
function jpeg(w, h) {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]);
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof, Buffer.from([0xff, 0xd9])]);
}

test('JPEG size is read from its header; the eBook check wants exactly 1600 × 2560 and under 50 MB', () => {
  assert.deepEqual(ce.jpegSize(jpeg(1600, 2560)), { width: 1600, height: 2560 });
  assert.equal(ce.jpegSize(Buffer.from('not a jpeg')), null);
  assert.deepEqual(ce.checkEbook(jpeg(1600, 2560)), []);
  assert.match(ce.checkEbook(jpeg(1600, 2559))[0], /1600 × 2560/);
  assert.match(ce.checkEbook(Buffer.from('x'))[0], /JPEG/);
});

test('the PDF page size is read from its MediaBox and must match the calculated wrap', () => {
  const dims = cover.paperback({ trim: '6x9', pages: 500, paper: 'cream' });
  const pdf = Buffer.from(`%PDF-1.4\n1 0 obj << /Type /Page /MediaBox [0 0 ${13.5 * 72} ${9.25 * 72}] >> endobj\n%%EOF`);
  assert.deepEqual(ce.pdfPageSize(pdf), { width: 13.5, height: 9.25, pages: 1 });
  assert.deepEqual(ce.checkWrap(pdf, dims), []);
  const wrong = Buffer.from('%PDF-1.4\n<< /Type /Page /MediaBox [0 0 612 792] >>');
  assert.match(ce.checkWrap(wrong, dims)[0], /13\.5/);
});

test('print sharpness: art below 300 DPI on the printed front gets a warning, with the number', () => {
  const dims = cover.paperback({ trim: '6x9', pages: 300, paper: 'white' });
  assert.deepEqual(ce.sharpness({ width: 3072, height: 4864 }, dims), []);
  const w = ce.sharpness({ width: 768, height: 1216 }, dims);
  assert.equal(w.length, 2);
  assert.match(w[0], /eBook/);
  assert.match(w[1], /\d+ DPI/);
  assert.deepEqual(ce.sharpness(null, dims), []);   // no art: nothing to warn about
});

test('cover art: a picture from Art/ with a sidecar is checked against the model license; own art needs no model', () => {
  const n = novel();
  n.writeRaw('Art/Covers/B/a.png', Buffer.from('png'));
  n.writeRaw('Art/Covers/B/a.json', JSON.stringify({ kind: 'cover', modelId: 'juggernaut-xl', license: 'CreativeML Open RAIL++-M', pixels: { width: 3072, height: 4864 } }));
  const a = ce.coverArt(n, 'Art/Covers/B/a.png');
  assert.equal(a.abs, n.abs('Art/Covers/B/a.png'));
  assert.deepEqual(a.pixels, { width: 3072, height: 4864 });
  n.writeRaw('Art/Covers/B/b.png', Buffer.from('png'));
  n.writeRaw('Art/Covers/B/b.json', JSON.stringify({ kind: 'cover', modelId: 'flux1-dev', license: 'FLUX.1 [dev] Non-Commercial License' }));
  assert.throws(() => ce.coverArt(n, 'Art/Covers/B/b.png'), /commercial/i);
  n.writeRaw('Art/Covers/B/c.png', Buffer.from('png'));
  n.writeRaw('Art/Covers/B/c.json', JSON.stringify({ kind: 'cover', modelId: 'nova-anime-xl', license: 'check' }));
  assert.throws(() => ce.coverArt(n, 'Art/Covers/B/c.png'), /license/i);
  // a sidecar that claims a free license for a model the catalog marks non-commercial is still blocked
  n.writeRaw('Art/Covers/B/d.png', Buffer.from('png'));
  n.writeRaw('Art/Covers/B/d.json', JSON.stringify({ kind: 'cover', modelId: 'flux1-dev', license: 'Apache-2.0' }));
  assert.throws(() => ce.coverArt(n, 'Art/Covers/B/d.png'), /commercial/i);
  n.writeRaw('Art/own.png', Buffer.from('png'));
  assert.equal(ce.coverArt(n, 'Art/own.png').sidecar, null);
  assert.throws(() => ce.coverArt(n, '../x.png'), /outside|Art/i);
  assert.equal(ce.coverArt(n, ''), null);
});

test('the cover design is stored with the novel and starts from the book settings', () => {
  const n = novel();
  n.store('book.json', { title: 'The Keeper’s Light', author: 'T. L. Writer', trim: '5x8' });
  const s = ce.spec(n);
  assert.equal(s.title, 'The Keeper’s Light');
  assert.equal(s.author, 'T. L. Writer');
  assert.equal(s.trim, '5x8');
  assert.equal(s.paper, 'cream');
  ce.saveSpec(n, { tagline: 'Every lamp has a keeper.', trim: '6x9', title: 'ignored here' });
  const t = ce.spec(n);
  assert.equal(t.tagline, 'Every lamp has a keeper.');
  assert.equal(t.trim, '6x9');
  assert.equal(t.title, 'The Keeper’s Light');   // the title belongs to the book settings
  assert.equal(ce.spec(Object.assign(novel(), {})).trim, '6x9');   // A5 or unknown → a KDP trim
});

test('a page estimate from the word count, rounded up to an even number and inside KDP\'s range', () => {
  assert.equal(ce.estimatePages(0, '6x9'), 24);
  const p = ce.estimatePages(90000, '6x9');
  assert.ok(p > 250 && p < 400, String(p));
  assert.equal(p % 2, 0);
  assert.ok(ce.estimatePages(90000, '5x8') > p);
});
