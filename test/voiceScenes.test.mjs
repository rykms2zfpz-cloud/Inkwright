// Voice Lab C2 (ADR 060): scene splitting and labelling with a fake helper (no model in tests).
import { test } from 'vitest';
import { createRequire } from 'node:module';
import fc from 'fast-check';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const sc = require('../electron/voice/scenes.cjs');
const { BREAK } = require('../electron/voice/epub.cjs');

const para = (/** @type {number} */ n, w = 'word') => Array.from({ length: n }, () => w).join(' ');
const book = (/** @type {string[]} */ ...chapters) => ({ sha256: 'a'.repeat(64), chapters: chapters.map((text, i) => ({ index: i + 1, title: `Chapter ${i + 1}`, text })) });

test('the scene types library is well formed and only intimate is adults-only', () => {
  const t = sc.sceneTypes();
  assert.ok(t.length >= 30);
  assert.equal(new Set(t.map(x => x.id)).size, t.length);
  for (const x of t) assert.ok(/^[a-z0-9-]+$/.test(x.id) && x.name && x.description.length > 20, x.id);
  assert.deepEqual(t.filter(x => x.adultOnly).map(x => x.id), ['intimate']);
  for (const id of ['action-fight', 'level-up', 'power-reveal', 'slice-of-life', 'romance', 'cliffhanger', 'villain-pov', 'letter-document']) assert.ok(t.some(x => x.id === id), id);
});

test('scenes split at scene breaks, short pieces join a neighbour, long ones are cut at paragraph ends', () => {
  const b = book(
    [para(200), BREAK, para(300), BREAK, para(20)].join('\n\n'),
    [para(30), BREAK, para(400)].join('\n\n'),
    Array.from({ length: 12 }, () => para(500)).join('\n\n'),
    para(50),
  );
  const s = sc.segment(b, { minWords: 150, maxWords: 2500 });
  const ch = (/** @type {number} */ n) => s.filter(x => x.chapter === n);
  assert.deepEqual(ch(1).map(x => x.words), [200, 320], 'the 20-word tail joins the scene before');
  assert.deepEqual(ch(2).map(x => x.words), [430], 'the 30-word head joins the scene after');
  assert.deepEqual(ch(3).map(x => x.words), [2000, 2000, 2000], '6,000 words → three parts of whole paragraphs');
  assert.deepEqual(ch(4).map(x => [x.words, x.position]), [[50, 'whole']], 'a short chapter is still one scene');
  assert.deepEqual(ch(1).map(x => x.position), ['first', 'last']);
  assert.equal(ch(1)[0].id, `${'a'.repeat(12)}-c1-s1`);
  assert.ok(!s.some(x => x.text.includes(BREAK)));
});

test('fuzz: splitting loses no words and never makes an empty scene', () => {
  fc.assert(fc.property(fc.array(fc.oneof(fc.nat(900).map(n => para(n + 1)), fc.constant(BREAK)), { minLength: 1, maxLength: 30 }), parts => {
    const text = parts.join('\n\n');
    const s = sc.segment(book(text), { minWords: 100, maxWords: 1000 });
    const words = parts.filter(p => p !== BREAK).reduce((n, p) => n + p.split(' ').length, 0);
    assert.equal(s.reduce((n, x) => n + x.words, 0), words);
    for (const x of s) assert.ok(x.words > 0);
  }), { numRuns: 200 });
});

test('dialogue share counts words in quotation marks of any style', () => {
  assert.equal(sc.dialogueShare('"Go now," she said.'), 0.5);
  assert.equal(sc.dialogueShare('«Ja» und „nein“ sagte er heute'), 0.33);
  assert.equal(sc.dialogueShare('No one spoke.'), 0);
});

test('labelling: unknown ids dropped, cliffhanger only at a chapter end, a failing scene marked unlabelled', async () => {
  const scenes = sc.segment(book([para(200), BREAK, para(200)].join('\n\n')), { minWords: 150 });
  /** @type {any[]} */
  const seen = [];
  const answers = [
    { types: ['cliffhanger', 'action-fight', 'made-up'], pov: 'first', tense: 'past', minorRisk: 'none' },
    { types: ['cliffhanger', 'chapter-opening-hook'], pov: 'first', tense: 'past', minorRisk: 'none' },
  ];
  const r = await sc.classify(scenes, { helper: async q => { seen.push(q); return answers[seen.length - 1]; } });
  assert.deepEqual(r[0].types, ['action-fight']);
  assert.deepEqual(r[1].types, ['cliffhanger']);
  assert.match(seen[0].system, /level-up:/);
  assert.equal(seen[0].schema, sc.LABEL_SCHEMA);
  const progress = [];
  const f = await sc.classify(scenes, { helper: async () => { throw new Error('model offline'); }, onProgress: (d, t) => progress.push(`${d}/${t}`) });
  assert.deepEqual(f.map(x => [x.types[0], x.error]), [['unlabelled', 'model offline'], ['unlabelled', 'model offline']]);
  assert.deepEqual(progress, ['1/2', '2/2']);
  const ctl = new AbortController(); ctl.abort();
  await assert.rejects(sc.classify(scenes, { helper: async () => ({}), signal: ctl.signal }), { code: 'ABORTED' });
});

test('intimate scenes fail closed: kept only when the word scan is clean and the helper says "none"', async () => {
  const adult = sc.segment(book(`${para(160)} The two adults kissed.`));
  const teen = sc.segment(book(`${para(160)} She was sixteen years old.`));
  const ans = (/** @type {string} */ risk) => async () => ({ types: ['intimate', 'romance'], pov: 'third-limited', tense: 'past', minorRisk: risk });
  assert.deepEqual((await sc.classify(adult, { helper: ans('none') }))[0].types, ['intimate', 'romance']);
  for (const [scenes, risk] of [[adult, 'ambiguous'], [adult, 'present'], [teen, 'none']]) {
    const [x] = await sc.classify(/** @type {any} */ (scenes), { helper: ans(/** @type {string} */ (risk)) });
    assert.equal(x.excluded, 'adult-check');
    assert.deepEqual(x.types, ['romance']);
  }
  const r = await sc.classify(teen, { helper: ans('none') });
  assert.deepEqual(sc.tally(r), {}, 'excluded scenes are not counted');
});

test('the long scene excerpt keeps start and end; labels are stored in <userData>/voice-lab/scenes', async () => {
  const long = `start ${para(3000)} end`;
  const e = sc.excerpt(long);
  assert.ok(e.startsWith('start') && e.endsWith('end') && e.includes('[…]'));
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-scenes-'));
  const scenes = await sc.classify(sc.segment(book(para(300))), { helper: async () => ({ types: ['training'], pov: 'third-limited', tense: 'past', minorRisk: 'none' }) });
  const saved = sc.save(userData, 'a'.repeat(64), { model: 'fake', scenes });
  assert.deepEqual(saved.tally, { training: { scenes: 1, words: 300 } });
  assert.ok(fs.existsSync(path.join(userData, 'voice-lab', 'scenes', `${'a'.repeat(64)}.json`)));
  assert.equal(sc.load(userData, 'a'.repeat(64)).model, 'fake');
  assert.throws(() => sc.load(userData, '..'), { code: 'VOICE_ID' });
  sc.remove(userData, 'a'.repeat(64));
  assert.equal(sc.load(userData, 'a'.repeat(64)), null);
});
