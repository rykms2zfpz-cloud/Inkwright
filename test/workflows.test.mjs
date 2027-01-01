// The app tests run in parts side by side on GitHub: every part has to be there, or tests are left out without a word.
import { expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (/** @type {string} */ f) => fs.readFileSync(path.join(import.meta.dirname, '..', '.github', 'workflows', f), 'utf8').replace(/\r\n/g, '\n');

test.each(['ci.yml', 'release.yml'])('%s runs all parts of the app tests, and nothing goes on without them', f => {
  const text = read(f), parts = (text.match(/part: \[([\d, ]+)\]/)?.[1] || '').split(',').map(Number), of = Number(text.match(/--shard=\$\{\{ matrix\.part \}\}\/(\d+)/)?.[1]);
  expect(of).toBeGreaterThan(1);
  expect(parts).toEqual(Array.from({ length: of }, (_, i) => i + 1));
  if (f === 'ci.yml') expect(text).toMatch(/\n {2}e2e:\n {4}needs: e2e-part\n {4}if: always\(\)\n[\s\S]*test "\$\{\{ needs\.e2e-part\.result \}\}" = success/);
  else expect(text).toMatch(/\n {2}build:\n {4}needs: \[check, e2e-part\]\n(?! {4}if:)/);
});
