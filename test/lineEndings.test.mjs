// Plan for the night, 1.1 A, B and H: a chapter with Windows line endings (\r\n) or a byte order mark is read like any other.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createNovel } = require('../electron/core/novel.cjs');
const { passages } = require('../electron/core/meaning.cjs');
const { find } = require('../electron/core/find.cjs');

const TEXT = `# Low Tide

Mara lit the lamp. “Go,” she said to Tobin.

* * *

\`\`\`stat-status
Name: Mara
Level: 5
\`\`\`

┌──────┐
│ Gold │
└──────┘

| Skill | Rank |
|---|---|
| Tide | 2 |

Night fell
over the harbour. Mara slept.
`;
/** The same novel with other bytes in its files. @param {(t: string) => string} as */
function novel(as) {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-crlf-')), 'Ends');
  fs.writeFileSync(n.abs('Chapters/01 Low Tide.md'), as(TEXT));
  fs.writeFileSync(n.abs('Story Bible.md'), as('# Story Bible\n\n## People\n\nMara: keeps the lamp.\n'));
  return n;
}
const ways = { crlf: (/** @type {string} */ t) => t.replaceAll('\n', '\r\n'), mark: (/** @type {string} */ t) => `\uFEFF${t}` };

for (const [name, as] of Object.entries(ways)) {
  test(`every reader gets the same text from a file with ${name === 'crlf' ? 'Windows line endings' : 'a byte order mark'}`, async () => {
    const plain = novel(t => t), other = novel(as), rel = 'Chapters/01 Low Tide.md';
    assert.equal(other.read(rel), TEXT);
    assert.deepEqual(passages(other.read(rel)), passages(TEXT));
    assert.ok(passages(TEXT).length >= 2);
    assert.deepEqual(await find(other, 'fell over'), await find(plain, 'fell over'));
    assert.deepEqual(other.facts(rel), plain.facts(rel));
  });
}

test('reading changes nothing on the disk, and saving the same words is no change', () => {
  const n = novel(ways.crlf), rel = 'Chapters/01 Low Tide.md', before = fs.readFileSync(n.abs(rel));
  assert.equal(n.write(rel, n.read(rel)), false);
  assert.deepEqual(fs.readFileSync(n.abs(rel)), before);
});

test('a writing sample gives the same text with Windows line endings or a byte order mark: no front matter in it', async () => {
  const { readSample } = require('../electron/core/voice.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-sample-')), text = '---\ntitle: Low Tide\nauthor: N.N.\n---\n# Low Tide\n\nMara lit the lamp.\n\nNobody came.\n';
  const read = (name, t) => { fs.writeFileSync(path.join(dir, name), t); return readSample(path.join(dir, name)); };
  const plain = await read('a.md', text);
  assert.equal(plain.trim(), 'Mara lit the lamp.\n\nNobody came.');
  assert.equal(await read('b.md', text.replace(/\n/g, '\r\n')), plain);
  assert.equal(await read('c.txt', `\uFEFF${text}`), plain);
  assert.equal(await read('d.md', `\uFEFF${text.replace(/\n/g, '\r\n')}`), plain);
});
