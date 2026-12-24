import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { createNovel } = require('../electron/core/novel.cjs');

test('what is worked out from a file is kept until the file changes, by Inkwright or outside, or something else is asked', () => {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-once-')), 'Once');
  n.write('Chapters/01.md', '# A\n\nOne.');
  let made = 0;
  const ask = (key = '') => n.once('Chapters/01.md', 'length', key, t => { made++; return t.length; });
  assert.equal(ask(), 9); assert.equal(ask(), 9); assert.equal(made, 1);
  ask('other names'); assert.equal(made, 2); ask('other names'); assert.equal(made, 2);
  n.write('Chapters/01.md', '# A\n\nTwo two.'); assert.equal(ask('other names'), 13);
  fs.writeFileSync(n.abs('Chapters/01.md'), '# A\n\nThree three three.'); assert.equal(ask('other names'), 23);
  assert.equal(n.once('Chapters/none.md', 'length', '', t => t.length), 0);
});
