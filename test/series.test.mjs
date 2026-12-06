// Series branding presets (HANDOFF Part 6.2; ADR 026): one look for every book of a series, kept on this PC and
// copied into each novel that uses it, with one accent colour per book and a check for covers that drifted.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const series = require('../electron/core/series.cjs');
const ce = require('../electron/core/coverExport.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), `inkwright-series-${p}-`));
const book = (title) => { const n = createNovel(tmp('book')); n.store('book.json', { title, author: 'T. L. Writer' }); return n; };

test('a preset is saved from a cover: shared look, the art style, and this book’s accent in the palette', () => {
  const profile = tmp('profile');
  const n = book('Embers');
  ce.saveSpec(n, { series: 'The Ember Road', number: '2', accent: '#3a6ea5', titleColor: '#ffeecc', titlePosition: 'bottom', titlePx: 240 });
  n.saveSettings({ imageStyle: 'anime' });
  const p = series.saveFromCover(profile, n, 'Ember Road look');
  assert.equal(p.name, 'Ember Road look');
  assert.equal(p.series, 'The Ember Road');
  assert.deepEqual({ t: p.titleColor, pos: p.titlePosition, px: p.titlePx, style: p.imageStyle }, { t: '#ffeecc', pos: 'bottom', px: 240, style: 'anime' });
  assert.equal(p.palette[1], '#3a6ea5');                        // Book 2's accent
  assert.match(p.palette[0], /^#[0-9a-f]{6}$/);                 // Book 1 gets a default, not a hole
  assert.deepEqual(series.list(profile).map(x => x.id), [p.id]);
  // the novel now carries a copy, so the look survives on another PC or on the Mac
  const link = n.load('inkwright/covers/series.json', null);
  assert.equal(link.presetId, p.id);
  assert.equal(link.preset.series, 'The Ember Road');
  assert.equal(link.preset.books, undefined);                   // other books' folders never go into a novel
});

test('applying a preset to another book sets the shared look, its own accent, and the art style', () => {
  const profile = tmp('profile');
  const one = book('Embers');
  ce.saveSpec(one, { series: 'The Ember Road', number: '1', accent: '#c8692a', titleColor: '#ffeecc', titlePx: 240 });
  const p = series.saveFromCover(profile, one, 'Ember Road');
  const two = book('Storm');
  ce.saveSpec(two, { number: '2', tagline: 'Keep me', titleColor: '#000000' });
  series.apply(profile, two, p.id);
  const s = ce.spec(two);
  assert.equal(s.series, 'The Ember Road');
  assert.equal(s.titleColor, '#ffeecc');
  assert.equal(s.titlePx, 240);
  assert.equal(s.tagline, 'Keep me');                            // per-book text is left alone
  assert.equal(s.title, 'Storm');
  assert.equal(s.accent, series.accentFor(series.get(profile, p.id), 2));
  assert.notEqual(s.accent, '#c8692a');                         // each book gets its own colour
  // both books are listed in the preset, by number
  assert.deepEqual(series.get(profile, p.id).books.map(b => [b.number, b.title]), [[1, 'Embers'], [2, 'Storm']]);
  assert.deepEqual(series.drift(profile, two), []);
});

test('drift lists what a book changed against the series look, in plain words; matching it again clears it', () => {
  const profile = tmp('profile');
  const n = book('Embers');
  ce.saveSpec(n, { series: 'The Ember Road', number: '1' });
  const p = series.saveFromCover(profile, n, 'Ember Road');
  assert.deepEqual(series.drift(profile, n), []);
  ce.saveSpec(n, { titleColor: '#123456', accent: '#654321', titlePx: 120 });
  assert.deepEqual(series.drift(profile, n), ['title colour', 'title size', 'accent colour for Book 1']);
  series.apply(profile, n, p.id);
  assert.deepEqual(series.drift(profile, n), []);
  // updating the preset from this cover takes the change for the whole series
  ce.saveSpec(n, { titleColor: '#123456' });
  series.updateFromCover(profile, n);
  assert.equal(series.get(profile, p.id).titleColor, '#123456');
  assert.deepEqual(series.drift(profile, n), []);
});

test('a novel linked to a preset this PC doesn’t have can add it from its own copy', () => {
  const n = book('Embers');
  ce.saveSpec(n, { series: 'The Ember Road', number: '1' });
  const p = series.saveFromCover(tmp('profile'), n, 'Ember Road');
  const other = tmp('other-pc');
  assert.equal(series.linked(other, n).missing, true);
  series.adopt(other, n);
  assert.equal(series.get(other, p.id).series, 'The Ember Road');
  assert.equal(series.linked(other, n).missing, false);
});

test('the overview finds each book’s exported eBook cover, read only, and says when one is missing', () => {
  const profile = tmp('profile');
  const one = book('Embers');
  ce.saveSpec(one, { series: 'The Ember Road', number: '1' });
  const p = series.saveFromCover(profile, one, 'Ember Road');
  fs.mkdirSync(path.join(one.root, 'Upload', 'Covers'), { recursive: true });
  fs.writeFileSync(path.join(one.root, 'Upload', 'Covers', 'Embers - eBook cover.jpg'), 'jpg');
  const two = book('Storm');
  ce.saveSpec(two, { number: '2' });
  series.apply(profile, two, p.id);
  const before = fs.readdirSync(two.root, { recursive: true }).sort();
  const o = series.overview(profile, p.id);
  assert.deepEqual(o.map(b => [b.number, b.title, !!b.file]), [[1, 'Embers', true], [2, 'Storm', false]]);
  assert.equal(o[0].file, path.join(one.root, 'Upload', 'Covers', 'Embers - eBook cover.jpg'));
  assert.deepEqual(fs.readdirSync(two.root, { recursive: true }).sort(), before);
  // a book folder that is gone is shown as gone, not an error
  fs.rmSync(two.root, { recursive: true, force: true });
  assert.equal(series.overview(profile, p.id)[1].gone, true);
  // forgetting a book takes it off the list (its folder is never touched)
  series.forget(profile, p.id, two.root);
  assert.equal(series.overview(profile, p.id).length, 1);
});

test('presets are checked: names, colours and positions from a damaged or edited file never reach a cover', () => {
  const profile = tmp('profile');
  const n = book('Embers');
  assert.throws(() => series.saveFromCover(profile, n, '   '), /name/);
  fs.writeFileSync(path.join(profile, 'series-presets.json'), JSON.stringify({ presets: [{ id: 'x', name: 'Bad', titleColor: 'red;}', palette: ['url(evil)'], titlePosition: 'side', titlePx: 9999 }] }));
  const p = series.get(profile, 'x');
  assert.equal(p.titleColor, '#f6efe4');
  assert.equal(p.titlePosition, 'top');
  assert.equal(p.titlePx, 320);
  assert.match(series.accentFor(p, 1), /^#[0-9a-f]{6}$/);
  assert.throws(() => series.apply(profile, n, 'nope'), /preset/);
});
