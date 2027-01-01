// The style checks in short parts (ADR 175): the same answers as each check alone, and other work gets its turn in between.
import { beforeEach, expect, test } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { look } = require('../electron/core/styleLook.cjs');
const style = require('../electron/core/style.cjs'), lint = require('../electron/core/lint.cjs'), checks = require('../electron/core/checks.cjs'), roadmap = require('../electron/core/roadmap.cjs');
const { ownNames } = require('../electron/core/ownNames.cjs'), sheets = require('../electron/builders/sheets.cjs');

const TEXT = '# One\n\nShe suddenly saw the Lantern Guild. Nobody at the Lantern Guild looked up. She very quietly lifted her lantern, and the lantern went out. Then Marra nodded. Velisande Korr came, and Velisande Korr left. It was a testament to her will — a tapestry of light.\n\n'.repeat(4);
let n;
beforeEach(() => {
  n = require('../electron/core/novel.cjs').createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-look-')));
  n.store('setup.json', { done: true, values: {}, lists: { characters: [{ name: 'Mara' }], factions: [{ name: 'Lantern Guild' }], banned: [{ name: 'tapestry' }] } });
  n.store('inkwright/cast/velisande.json', { id: 'velisande', name: 'Velisande Korr', ancestry: [] });
});

test('all at once says exactly what the separate checks say', async () => {
  const got = await look(n, TEXT);
  expect(sheets.ids(n)).toEqual(['velisande']);
  expect(ownNames(n)).toContain('Velisande Korr');
  expect(got.flags.length).toBeGreaterThan(3);
  expect(got.flags.some(f => /Velisande|Korr/.test(f.excerpt) && f.check === 'echo')).toBe(false);   // a name on a sheet is no repeated word
  expect(got.canon.some(c => c.message.includes('Mara'))).toBe(true);
  expect(got).toEqual({
    flags: style.run(n, TEXT, {}),
    canon: checks.canonHits(TEXT, checks.canonFrom(n.load('setup.json', null), roadmap.normalize(n.load('roadmap.json', null)))),
    lint: lint.check(TEXT, lint.countWords(TEXT), { banned: ['tapestry'], own: ownNames(n) }),
    stats: style.stats(TEXT, n.settings),
    prose: require('../electron/core/proseEval.cjs').metrics(TEXT),
  });
});

test('other work gets its turn between the parts', async () => {
  let turns = 0, done = false;
  const other = () => { if (!done) { turns++; setImmediate(other); } };
  setImmediate(other);
  await look(n, TEXT);
  done = true;
  expect(turns).toBeGreaterThanOrEqual(4);
});

test('two texts at once each get their own answer', async () => {
  const [a, b] = await Promise.all([look(n, TEXT), look(n, 'A calm sea.')]);
  expect(a.flags.length).toBeGreaterThan(3);
  expect(b.flags).toEqual([]);
});
