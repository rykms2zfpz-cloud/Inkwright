// ADR 044: less AI-sounding prose from KoboldCpp. A curated antislop list (Apache-2.0) on top of Inkwright's own,
// phrases learned from what this writer model keeps repeating (but the author never writes), and the Adaptive-P
// sampler when KoboldCpp has it.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const slop = require('../electron/ai/slop.cjs');
const learn = require('../electron/ai/slopLearn.cjs');
const kobold = require('../electron/ai/providers/koboldcpp.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-antislop-'));

test('ban list: Inkwright’s phrases plus the curated antislop list, no duplicates, within KoboldCpp’s 768', () => {
  const all = slop.banList();
  assert.ok(all.length > 300 && all.length <= slop.MAX_BANS, String(all.length));
  assert.equal(new Set(all.map(p => p.toLowerCase())).size, all.length);
  assert.ok(all.includes('voice barely above a whisper') && all.includes('a testament to'));
  assert.ok(!all.includes('took a step back'), 'ordinary sentences are not banned');
});

test('ban list: an AI-typical name is not banned when it is a name in this novel', () => {
  assert.ok(slop.banList().includes('elara'));
  assert.ok(!slop.banList({ names: ['Elara Venn'] }).includes('elara'));
});

test('ban list: learned phrases are added, and the total never passes 768', () => {
  const extra = Array.from({ length: 900 }, (_, i) => `learned phrase number ${i}`);
  const all = slop.banList({ extra });
  assert.equal(all.length, slop.MAX_BANS);
  assert.ok(all.includes('learned phrase number 0'));
});

const human = 'Mara counted the boats twice. The harbour was cold. She did not trust the council and said so. Tamsin laughed at her.';

test('learning: phrases the model repeats across drafts, which the author never writes, become bans', () => {
  const n = createNovel(tmp(), 'Learn');
  n.write(n.nextChapterPath('One'), `# One\n\n${human}\n`);
  const draft = i => `Mara felt a cold knot of worry tighten in her stomach. The lamp hummed. Later a cold knot of worry tightened again. Draft ${i}. Mara counted the boats twice.`;
  learn.record(n, 'KoboldCpp (rocinante)', draft(1));
  assert.deepEqual(learn.bans(n, 'KoboldCpp (rocinante)'), [], 'one draft is not enough');
  learn.record(n, 'KoboldCpp (rocinante)', draft(2));
  const bans = learn.bans(n, 'KoboldCpp (rocinante)');
  assert.ok(bans.includes('cold knot of worry'), JSON.stringify(bans));
  assert.ok(!bans.some(b => b.includes('counted the boats')), 'the author writes that: never banned');
  assert.ok(!bans.some(b => /\bmara\b/.test(b)), 'character names are not banned');
  assert.ok(!bans.some(b => /^(the|a|of|and|in) \w+$/.test(b)), 'no glue-word pairs');
  assert.deepEqual(learn.bans(n, 'other model'), [], 'per model');
  learn.forget(n, 'KoboldCpp (rocinante)');
  assert.deepEqual(learn.bans(n, 'KoboldCpp (rocinante)'), []);
});

/** A fake KoboldCpp that records the generate request. @param {string} version */
function fake(version) {
  const seen = [];
  const srv = http.createServer((req, res) => {
    let body = ''; req.on('data', d => { body += d; }); req.on('end', () => {
      if (req.url === '/api/extra/version') return res.end(JSON.stringify({ result: 'KoboldCpp', version }));
      if (req.url === '/api/extra/generate/stream') { seen.push(JSON.parse(body)); res.write('data: {"token":"Hi.","finish_reason":"stop"}\n\n'); return res.end(); }
      res.statusCode = 404; res.end('{}');
    });
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ host: `http://127.0.0.1:${srv.address().port}`, seen, close: () => srv.close() })));
}

test('KoboldCpp ≥ 1.105: Adaptive-P (last in the chain) with min-p 0.03 and neutral temperature; XTC off', async () => {
  const k = await fake('1.126.2');
  try {
    await kobold.generate(k.host, { prompt: 'x', options: { temperature: 0.9, min_p: 0.05, extra_bans: ['cold knot of worry'] } });
    const g = k.seen[0];
    assert.equal(g.adaptive_target, 0.5); assert.equal(g.adaptive_decay, 0.9);
    assert.equal(g.min_p, 0.03); assert.equal(g.temperature, 1);
    assert.equal(g.xtc_probability, 0);
    assert.ok(g.banned_strings.includes('cold knot of worry') && g.banned_strings.includes('a testament to'));
    assert.ok(g.banned_strings.length <= 768);
  } finally { k.close(); }
});

test('older KoboldCpp: the classic DRY + XTC settings, and only 48 banned phrases (its old limit)', async () => {
  const k = await fake('1.80');
  try {
    await kobold.generate(k.host, { prompt: 'x', options: { temperature: 0.9, min_p: 0.05 } });
    const g = k.seen[0];
    assert.equal(g.adaptive_target, undefined);
    assert.equal(g.xtc_probability, 0.5); assert.equal(g.temperature, 0.9);
    assert.ok(g.banned_strings.length <= 48);
  } finally { k.close(); }
});

test('the author can choose the classic sampler even on a new KoboldCpp', async () => {
  const k = await fake('1.126.2');
  try {
    await kobold.generate(k.host, { prompt: 'x', options: { temperature: 0.9, sampler: 'classic' } });
    assert.equal(k.seen[0].adaptive_target, undefined);
    assert.equal(k.seen[0].xtc_probability, 0.5);
  } finally { k.close(); }
});
