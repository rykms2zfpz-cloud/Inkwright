// 3D titles for covers (ADR 113): which Blender is used, what a finished picture belongs to, how it lands on the cover.
// Blender itself is not started here; `test/fakes` would only prove the fake. The script was checked by hand and by eye.
import { test } from 'vitest';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const t3 = require('../electron/core/title3d.cjs');
const layout = require('../electron/core/coverLayout.cjs');
const ce = require('../electron/core/coverExport.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-title3d-'));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('the newest Blender is used, one the author picked goes first, too old ones are left alone', () => {
  const dir = temp();
  const exe = v => { const d = path.join(dir, `Blender ${v}`); fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'blender.exe'), ''); return path.join(d, 'blender.exe'); };
  exe('3.6'); exe('4.1');
  assert.equal(t3.find({ folders: [dir] }), '', 'only old ones');
  exe('4.2'); const newest = exe('5.10'); exe('5.3');
  fs.mkdirSync(path.join(dir, 'Blender 6.0'));   // a folder left behind without the program
  assert.equal(t3.find({ folders: [dir, path.join(dir, 'nothing here')] }), newest);
  const own = path.join(dir, 'blender.exe'); fs.writeFileSync(own, '');
  assert.equal(t3.find({ picked: own, folders: [dir] }), own);
  assert.equal(t3.find({ picked: path.join(dir, 'gone.exe'), folders: [dir] }), newest);
});

test('a finished title counts only for the same words and material, and only from Upload/Covers', () => {
  const n = createNovel(temp()), file = 'Upload/Covers/Ash - 3D title gold.png';
  n.writeRaw(file, PNG);
  const spec = { title: 'Ash', titleLook: 'gold', title3d: { material: 'gold', key: t3.key('Ash', 'gold'), file, lines: 1, width: 1900, height: 700 } };
  assert.equal(t3.current(n, spec).lines, 1);
  assert.ok(t3.current(n, { ...spec, title: ' ash ' }), 'letters are capitals anyway');
  assert.equal(t3.current(n, { ...spec, title: 'Ash and Bone' }), null);
  assert.equal(t3.current(n, { ...spec, titleLook: 'ice' }), null);
  assert.equal(t3.current(n, { ...spec, titleLook: '' }), null, 'flat lettering');
  for (const bad of ['../../secret.png', 'Upload/Covers/../../secret.png', 'C:/secret.png', 'Upload/Covers/a.txt'])
    assert.equal(t3.current(n, { ...spec, title3d: { ...spec.title3d, file: bad } }), null, bad);
  fs.rmSync(n.abs(file));
  assert.equal(t3.current(n, spec), null, 'the picture was deleted');
});

test('the title travels in a file, never on the command line; failures are said in plain words', async () => {
  /** @type {any} */ let seen;
  const blender = (code, make) => (exe, args) => {
    const p = new EventEmitter(); p.stdout = new EventEmitter(); p.stderr = new EventEmitter();
    const job = JSON.parse(fs.readFileSync(args.at(-1), 'utf8'));
    seen = { args, job, font: fs.statSync(job.font).size };
    setTimeout(() => { if (make) { fs.writeFileSync(job.out, PNG); p.stdout.emit('data', 'noise\nTITLE3D {"lines": ["ASH", "& BONE"], "device": "GPU", "width": 1900, "height": 800}\n'); } p.emit('close', code); }, 5);
    return p;
  };
  const title = 'Ash & Bone" --python-expr "x';
  const r = await t3.render('blender', { title, material: 'steel' }, { run: blender(0, true) });
  assert.deepEqual([r.lines, r.width, r.height, r.png.equals(PNG)], [2, 1900, 800, true]);
  assert.equal(seen.job.title, title);
  assert.ok(!seen.args.join(' ').includes('Ash &'), 'no words on the command line');
  assert.ok(seen.font > 50000);
  assert.ok(!fs.existsSync(path.dirname(seen.job.out)), 'the temp folder is gone');
  await assert.rejects(t3.render('blender', { title, material: 'steel' }, { run: blender(1, false) }), /4\.2 or newer/);
  await assert.rejects(t3.render('blender', { title, material: 'steel' }, { run: blender(0, false) }), /without a picture/);
  await assert.rejects(t3.render('blender', { title: ' ', material: 'steel' }), /needs a title/);
  await assert.rejects(t3.render('blender', { title, material: 'cheese' }), /made of/);
  await assert.rejects(t3.render(path.join(temp(), 'nothing.exe'), { title, material: 'gold' }), /could not be started/);
});

test('every material the page offers is one the Blender script knows, and the font is shipped with its license', () => {
  const script = fs.readFileSync('resources/blender/title3d.py', 'utf8');
  for (const m of t3.MATERIALS) assert.match(script, new RegExp(`"${m.id}":`), m.id);
  assert.match(fs.readFileSync('resources/fonts/LICENSES.md', 'utf8'), /Cinzel-Title\.ttf.*OFL/);
});

test('the cover shows the 3D title as a picture in place of the type, and the thumbnail advice names the material', () => {
  const url = `data:image/png;base64,${PNG.toString('base64')}`, o = { fontDir: 'resources/fonts' };
  const flat = layout.front({ title: 'Ash & Bone' }, o), solid = layout.front({ title: 'Ash & Bone', title3dUrl: url, title3dLines: 2, title3dShape: 0.5 }, o);
  assert.match(flat, /<div class="title" id="cover-title">Ash &amp; Bone/);
  assert.match(solid, /<img class="title3d" id="cover-title" src="data:image\/png[^>]+alt="Ash &amp; Bone">/);
  assert.match(solid, /width: 1420px;.* font-size: 355px/, 'the size of one line, for the thumbnail check');
  // KDP: text stays 0.125 in inside the cut edge, on every trim size
  const cover = require('../electron/core/cover.cjs');
  for (const trim of cover.TRIMS) { const d = cover.paperback({ trim, pages: 300, paper: 'cream' }), panel = d.trim.width + d.bleed; assert.ok(panel * (1 - layout.SOLID_MAX / 1600) / 2 - d.bleed >= 0.125, trim); }
  assert.throws(() => layout.front({ title: 'A', title3dUrl: 'https://example.com/a.png' }, o), /picture on this PC/);
  assert.match(layout.thumbnailCheck({ titlePx: 200, contrast: 1.2, solid: true })[0], /material/);
  assert.equal(layout.contrast([255, 255, 255], [0, 0, 0]), layout.contrast('#ffffff', [0, 0, 0]));
});

test('the lettering is part of the series look', () => {
  const series = require('../electron/core/series.cjs'), profile = temp(), one = createNovel(temp()), two = createNovel(temp());
  ce.saveSpec(one, { series: 'Ash', titleLook: 'steel' });
  series.saveFromCover(profile, one, 'Ash');
  series.apply(profile, two, series.list(profile)[0].id);
  assert.equal(ce.spec(two).titleLook, 'steel');
  assert.deepEqual(series.drift(profile, two), []);
  ce.saveSpec(two, { titleLook: '' });
  assert.deepEqual(series.drift(profile, two), ['title lettering']);
});
