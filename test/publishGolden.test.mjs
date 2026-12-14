// HANDOFF Part 3 item 14: paste-ready HTML per platform with golden-file tests. One chapter with italics, bold, a
// scene break and a System window is formatted for every platform and compared with the saved file in
// test/fixtures/publish/. After a deliberate change, run with UPDATE_GOLDEN=1 and read the new files before committing.
import { test, expect } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const fs = require('fs');
const os = require('os');
const path = require('path');
const publish = require('../electron/core/publish.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const GOLDEN = path.join(__dirname, 'fixtures', 'publish');
const CHAPTER = [
  '# Chapter 4 - The Ledger',
  '',
  'Mara opened the *ledger* and read the **last** line twice.',
  '',
  '```system',
  '┌──────────────────────┐',
  '│ Skill gained: Lamplight │',
  '│ Level 3 → 4          │',
  '└──────────────────────┘',
  '```',
  '',
  '```stat-status',
  '[Status]',
  'Name: Mara',
  'Level: 4 (+1)',
  '---',
  'Lamplight: Rank 1',
  '```',
  '',
  '***',
  '',
  '"Who wrote this?" she asked. Nobody answered.',
  '',
].join('\n');

function novel() {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-golden-')));
  n.write('Chapters/Chapter 004 - The Ledger.md', CHAPTER);
  publish.saveAuthorNotes(n, { defaultBefore: 'Thanks for reading!', defaultAfter: 'Patrons are 5 chapters ahead.', chapters: {} });
  return n;
}

for (const platform of Object.keys(publish.PLATFORMS)) {
  test(`paste-ready output for ${publish.PLATFORMS[platform].name} matches the golden file`, () => {
    const r = publish.format(novel(), 'Chapters/Chapter 004 - The Ledger.md', platform);
    const out = [`<!-- title: ${r.title} | words: ${r.words} -->`, `<!-- before: ${r.before} -->`, r.html ?? r.text, `<!-- after: ${r.after} -->`, ''].join('\n');
    const file = path.join(GOLDEN, `${platform}.html`);
    if (process.env.UPDATE_GOLDEN) { fs.mkdirSync(GOLDEN, { recursive: true }); fs.writeFileSync(file, out); }
    expect(out).toBe(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'));
  });
}
