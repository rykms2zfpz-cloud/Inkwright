// M6: model recommender (HANDOFF 2.2b, Part 4 P2 #13; acceptance scenario 10).
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const rec = require('../electron/core/recommender.cjs');
const RES = path.resolve('resources');
const bundled = rec.load(RES, fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-rec-')));
const hw12 = { gpus: [{ name: 'NVIDIA GeForce RTX 3080 Ti', vramMB: 12288, usedMB: 1229 }], ramGB: 32 };

test('scenario 10: 12 GB card with 1.2 GB in use: the writer is a Q5_K_M 12B that fits; the 24B is only "offload (slow)"', () => {
  const r = rec.recommend(hw12, bundled);
  assert.equal(r.writer.pick.quant, 'Q5_K_M');
  assert.equal(r.writer.pick.params, 12);
  assert.equal(r.writer.pick.fit, 'gpu');
  const big = r.writer.options.find(m => m.params === 24);
  assert.equal(big.fit, 'offload');
  assert.match(big.label, /offload.*slow/i);
  assert.equal(r.helper.pick.fit, 'gpu');
  assert.notEqual(r.helper.pick.family, r.writer.pick.family);   // a different family brainstorms differently
  assert.ok(Math.abs(r.gpu.freeGB - 11.6) < 0.1);
});

test('fit check: weights + KV cache + 0.8 GB must fit in the free VRAM', () => {
  const m = bundled.models.find(x => x.id === 'rocinante-x-12b-q5');
  const need = rec.needGB(m, { kv: 'q8_0' });
  assert.ok(Math.abs(need - (8.73 + 0.16 * 16384 * 0.5 / 1000 + 0.8)) < 0.01);
  assert.ok(rec.needGB(m, { kv: 'f16' }) > need);
  // with the desktop holding 2.5 GB, the Q5 no longer fits and the Q4 is picked
  const busy = rec.recommend({ gpus: [{ name: 'x', vramMB: 12288, usedMB: 2560 }], ramGB: 32 }, bundled);
  assert.equal(busy.writer.pick.quant, 'Q4_K_M');
});

test('no offload without enough RAM; no GPU: nothing fits on the card, Claude-only advice', () => {
  const r = rec.recommend({ gpus: [{ name: 'x', vramMB: 12288, usedMB: 1229 }], ramGB: 16 }, bundled);
  assert.equal(r.writer.options.find(m => m.params === 24).fit, 'no');
  const none = rec.recommend({ gpus: [], ramGB: 16 }, bundled);
  assert.equal(none.writer.pick, null);
  assert.match(none.notes.join(' '), /Claude/);
});

const fixture = { version: 1, updated: '2026-12-01', models: [
  { id: 'nc', name: 'NC Writer', family: 'nemo', params: 12, role: 'writer', quant: 'Q5_K_M', sizeGB: 8.7, pullRef: 'hf.co/x/nc:Q5_K_M', repo: 'https://huggingface.co/x/nc', ctx: 16384, kvMBPerToken: 0.16, template: 'mistral', license: 'CC-BY-NC-4.0', licenseUrl: 'https://huggingface.co/x/nc', gated: false, nonCommercial: true, matureCapable: true },
  { id: 'gated', name: 'Gated Writer', family: 'llama', params: 8, role: 'writer', quant: 'Q4_K_M', sizeGB: 4.9, pullRef: 'hf.co/x/gated:Q4_K_M', repo: 'https://huggingface.co/x/gated', ctx: 8192, kvMBPerToken: 0.12, template: 'chatml', license: 'llama3.1', licenseUrl: 'https://huggingface.co/x/gated', gated: true, nonCommercial: false, matureCapable: false },
  { id: 'h', name: 'Helper', family: 'gemma', params: 12, role: 'helper', quant: 'Q4_K_M', sizeGB: 7.7, pullRef: 'gemma4:12b', repo: 'https://ollama.com/library/gemma4', ctx: 16384, kvMBPerToken: 0.1, template: 'gemma', license: 'Apache-2.0', licenseUrl: 'https://ollama.com/library/gemma4', gated: false, nonCommercial: false, matureCapable: false },
] };

test('non-commercial models are hidden when you earn money with the book, labelled otherwise; gated ones are download-by-hand', () => {
  const money = rec.recommend(hw12, fixture, { monetize: true });
  assert.equal(money.writer.options.some(m => m.id === 'nc'), false);
  assert.equal(money.hiddenNonCommercial, 1);
  const free = rec.recommend(hw12, fixture, { monetize: false });
  const nc = free.writer.options.find(m => m.id === 'nc');
  assert.ok(nc.tags.includes('non-commercial'));
  const g = free.writer.options.find(m => m.id === 'gated');
  assert.ok(g.tags.includes('gated'));
  assert.equal(g.oneClick, false);                       // gated repos link to a manual download
  assert.equal(nc.oneClick, true);
});

test('explicit scenes only go to writers marked mature-capable: the pick prefers them, others are tagged', () => {
  const r = rec.recommend(hw12, bundled);
  assert.equal(r.writer.pick.matureCapable, true);
  assert.ok(r.writer.options.find(m => m.id === 'mistral-nemo-12b-q5').tags.includes('may tone down adult scenes'));
});

test('every bundled entry is valid: https links, safe pull refs, sizes and roles', () => {
  assert.doesNotThrow(() => rec.validate(bundled));
  assert.throws(() => rec.validate({ ...fixture, models: [{ ...fixture.models[0], pullRef: 'x; rm -rf /' }] }), /pull/i);
  assert.throws(() => rec.validate({ ...fixture, models: [{ ...fixture.models[0], repo: 'http://evil' }] }), /https/i);
  assert.throws(() => rec.validate({ version: 2, models: [] }), /version/i);
});

test('catalog update: a newer valid catalog from the repo is cached and used; a bad or older one is ignored', async () => {
  const user = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-rec-'));
  const newer = { ...fixture, updated: '2027-01-01' };
  const r = await rec.update(user, async url => { assert.match(url, /^https:\/\/raw\.githubusercontent\.com\/.+\/resources\/models\.json$/); return newer; }, RES);
  assert.equal(r.updated, '2027-01-01');
  assert.equal(rec.load(RES, user).updated, '2027-01-01');
  await assert.rejects(rec.update(user, async () => ({ version: 1, models: [{ id: 'x' }] }), RES));
  assert.equal(rec.load(RES, user).updated, '2027-01-01');      // the bad one changed nothing
  const user2 = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-rec-'));
  const old = await rec.update(user2, async () => ({ ...fixture, updated: '2020-01-01' }), RES);
  assert.equal(old.updated, bundled.updated);                    // older than the bundled one: kept the bundled
  assert.doesNotThrow(() => rec.validate(rec.load(RES, user2)));
}, 10000);

test('using a model: the writer gets its sampler preset, the helper only its name', () => {
  const m = bundled.models.find(x => x.id === 'rocinante-x-12b-q5');
  assert.deepEqual(rec.patchFor(m, 'writer'), { ollamaModel: m.pullRef, temperature: 0.9, minP: 0.05, repeatPenalty: 1.03 });
  assert.deepEqual(rec.patchFor(bundled.models.find(x => x.id === 'gemma4-12b'), 'helper'), { helperModel: 'gemma4:12b' });
});
