// The styles stay in their layers, and movement in its two speeds (ADR 180).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = name => fs.readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const [base, parts, modes] = ['base', 'parts', 'modes'].map(n => read(`styles/${n}.css`));

test('every rule of the app stands in a layer', () => {
  const rest = read('styles.css').split('\n').map(l => l.trim()).filter(Boolean);
  assert.equal(rest[0], '@layer vendor, base, parts, modes;');
  for (const line of rest.slice(1)) assert.match(line, /^@import '[^']+' layer\((vendor|base|parts|modes)\);$/);
  // a style file loaded by a page itself would stand outside the layers and win over all of them
  const files = fs.readdirSync(new URL('../src', import.meta.url), { recursive: true }).map(String).filter(f => /\.jsx?$/.test(f));
  const own = files.filter(f => /import\s+['"][^'"]+\.css['"]/.test(read(f.replaceAll('\\', '/'))));
  assert.deepEqual(own, ['main.jsx']);
});

test('what depends on the window or the mode stands in modes, and wins there', () => {
  for (const css of [base, parts]) assert.deepEqual(css.match(/@(media|container)[^{]*|\.app\.(ultrawide|focus-mode|two)[^{]*/g), null);
});

test('movement has two speeds, and one place that turns it off', () => {
  const lengths = [...`${base}\n${parts}\n${modes}`.matchAll(/(?:transition|animation)(?:-duration)?:\s*([^;}]+)/g)].map(m => m[1]);
  assert.ok(lengths.length > 10);
  for (const l of lengths.filter(x => /\d/.test(x) && !/infinite/.test(x) && !/!important/.test(x))) assert.doesNotMatch(l, /[\d.]+m?s\b/, `use var(--fast) or var(--move): ${l}`);
  assert.equal(modes.match(/prefers-reduced-motion/g)?.length, 1);
});
