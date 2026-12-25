// The shapes of the data files (shapes.cjs): whatever the app or an older version wrote fits; a file with another shape is
// set aside and the last good copy comes back; a file that was cleared on purpose stays cleared.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { fits, SHAPES } = require('../electron/core/shapes.cjs');
const { Novel } = require('../electron/core/novel.cjs');

const fresh = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-shapes-')); fs.mkdirSync(path.join(dir, 'Chapters')); fs.writeFileSync(path.join(dir, 'Chapters', '01 A.md'), '# A\n\nText.\n'); return new Novel(dir); };

test('every data file of the novels from older versions fits', () => {
  let n = 0;
  for (const f of fs.readdirSync('test/fixtures/old-novels').filter(f => f.endsWith('.json')))
    for (const [rel, b64] of Object.entries(JSON.parse(fs.readFileSync(`test/fixtures/old-novels/${f}`, 'utf8')).files)) {
      if (!/^\.margin\/.*\.json$/.test(rel)) continue;
      const name = rel.slice('.margin/'.length); if (name in SHAPES || name.includes('/cast/')) n++;
      assert.ok(fits(name, JSON.parse(Buffer.from(String(b64), 'base64').toString('utf8'))), `${f}: ${name}`);
    }
  assert.ok(n > 15, String(n));
});

test('another shape is set aside, and the last good copy comes back', () => {
  const n = fresh(), file = path.join(n.dir, 'roadmap.json');
  n.store('roadmap.json', { version: 1, nodes: [{ id: 'a' }], links: [] }); n.store('roadmap.json', { version: 1, nodes: [{ id: 'a' }, { id: 'b' }], links: [] });
  fs.writeFileSync(file, '{"nodes":"x","links":"x"}');
  assert.deepEqual(n.load('roadmap.json', null).nodes.map(x => x.id), ['a']);
  const aside = fs.readdirSync(n.dir).find(f => f.startsWith('roadmap.json.corrupt-'));
  assert.equal(fs.readFileSync(path.join(n.dir, aside), 'utf8'), '{"nodes":"x","links":"x"}', 'nothing is thrown away');
});

test('null: a cleared file stays cleared, a part that is null counts as missing', () => {
  const n = fresh();
  n.store('inkwright/rehearsal.json', { lines: [] }); n.store('inkwright/rehearsal.json', null);
  assert.equal(n.load('inkwright/rehearsal.json', 'none'), null);
  fs.writeFileSync(path.join(n.dir, 'roadmap.json'), '{"nodes":null,"links":[],"title":null}');
  assert.deepEqual(n.load('roadmap.json', null), { links: [], title: null });
  assert.equal(fs.readdirSync(n.dir).filter(f => f.includes('corrupt')).length, 0);
});
