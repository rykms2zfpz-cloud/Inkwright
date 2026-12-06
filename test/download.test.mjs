// M8 part 3 (HANDOFF Part 5.2, 5.7): model downloads straight into ComfyUI's models folder, with resume, a free-disk
// check and a SHA-256 check; a wrong hash is rejected and the file deleted.
import { test, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import http from 'node:http';
import crypto from 'node:crypto';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dl = require('../electron/comfy/download.cjs');

const DATA = crypto.randomBytes(300000);
const SHA = crypto.createHash('sha256').update(DATA).digest('hex');
let server, ranges;
afterEach(() => server?.close());
async function serve() {
  ranges = [];
  server = http.createServer((req, res) => {
    const m = /bytes=(\d+)-/.exec(req.headers.range || '');
    ranges.push(req.headers.range || '');
    if (m) { const from = Number(m[1]); res.writeHead(206, { 'content-length': DATA.length - from, 'content-range': `bytes ${from}-${DATA.length - 1}/${DATA.length}` }); return res.end(DATA.subarray(from)); }
    res.writeHead(200, { 'content-length': DATA.length }); res.end(DATA);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${server.address().port}/model.safetensors`;
}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-dl-'));
const opts = { allowHosts: ['127.0.0.1'] };

test('a download lands under its final name only after the SHA-256 matches', async () => {
  const url = await serve();
  const dest = path.join(tmp(), 'models', 'vae', 'x.safetensors');
  const seen = [];
  const r = await dl.downloadFile({ url, sha256: SHA, size: DATA.length, dest }, { ...opts, onProgress: (d, t) => seen.push([d, t]) });
  assert.equal(r, 'downloaded');
  assert.ok(fs.readFileSync(dest).equals(DATA));
  assert.ok(!fs.existsSync(dest + dl.PART));
  assert.deepEqual(seen.at(-1), [DATA.length, DATA.length]);
});

test('a wrong SHA-256 is rejected and the file deleted', async () => {
  const url = await serve();
  const dest = path.join(tmp(), 'bad.safetensors');
  await assert.rejects(dl.downloadFile({ url, sha256: 'f'.repeat(64), size: DATA.length, dest }, opts), /check|damaged|SHA/i);
  assert.ok(!fs.existsSync(dest));
  assert.ok(!fs.existsSync(dest + dl.PART));
});

test('an interrupted download resumes where it stopped', async () => {
  const url = await serve();
  const dest = path.join(tmp(), 'resume.safetensors');
  fs.writeFileSync(dest + dl.PART, DATA.subarray(0, 100000));
  await dl.downloadFile({ url, sha256: SHA, size: DATA.length, dest }, opts);
  assert.deepEqual(ranges, ['bytes=100000-']);
  assert.ok(fs.readFileSync(dest).equals(DATA));
});

test('a file that is already there with the right size is not downloaded again', async () => {
  const url = await serve();
  const dest = path.join(tmp(), 'have.safetensors');
  fs.writeFileSync(dest, DATA);
  assert.equal(await dl.downloadFile({ url, sha256: SHA, size: DATA.length, dest }, opts), 'present');
  assert.deepEqual(ranges, []);
});

test('not enough free disk space stops before anything is downloaded', async () => {
  const url = await serve();
  const dest = path.join(tmp(), 'big.safetensors');
  await assert.rejects(dl.downloadFile({ url, sha256: SHA, size: DATA.length, dest }, { ...opts, freeBytes: () => 1000 }), /disk|space/i);
  assert.deepEqual(ranges, []);
});

test('only https downloads from the allowed hosts; gated models are manual', async () => {
  await assert.rejects(dl.downloadFile({ url: 'http://evil.example/x', sha256: SHA, size: 1, dest: path.join(tmp(), 'x') }), /huggingface/i);
  await assert.rejects(dl.downloadFile({ url: 'https://evil.example/x', sha256: SHA, size: 1, dest: path.join(tmp(), 'x') }), /huggingface/i);
  await assert.rejects(dl.downloadFile({ url: 'https://huggingface.co/x', sha256: 'abc', size: 1, dest: path.join(tmp(), 'x') }), /SHA/);
  await assert.rejects(dl.installModel({ root: tmp() }, { id: 'g', gated: true, files: [] }), /by hand|manual/i);
});

test('installModel puts each file into ComfyUI\'s models/<folder> and skips what is there', async () => {
  const url = await serve();
  const root = tmp();
  const model = { id: 'm', files: [{ url, sha256: SHA, size: DATA.length, folder: 'vae', filename: 'a.safetensors' }, { url, sha256: SHA, size: DATA.length, folder: 'text_encoders', filename: 'b.safetensors' }] };
  fs.mkdirSync(path.join(root, 'models', 'vae'), { recursive: true });
  fs.writeFileSync(path.join(root, 'models', 'vae', 'a.safetensors'), DATA);
  const r = await dl.installModel({ root }, model, opts);
  assert.deepEqual(r.map(x => [x.filename, x.result]), [['a.safetensors', 'present'], ['b.safetensors', 'downloaded']]);
  assert.ok(fs.existsSync(path.join(root, 'models', 'text_encoders', 'b.safetensors')));
  assert.throws(() => dl.targetFor({ root }, { folder: '../..', filename: 'x' }), /folder/);
});
