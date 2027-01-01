// The types of the calls are read from the main process (ADR 181). This keeps what the type check can't see by itself.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = name => fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

test('every file with answers is part of the type of the calls', () => {
  const main = read('electron/main.cjs');
  const answers = [...main.matchAll(/Object\.assign\(api, require\('(\.\/ipc\/\w+\.cjs)'\)/g)].map(m => m[1]).sort();
  const typed = [...main.slice(main.indexOf('@typedef {typeof api')).split('} Api')[0].matchAll(/import\('(\.\/ipc\/\w+\.cjs)'\)/g)].map(m => m[1]).sort();
  assert.ok(answers.length >= 8);
  assert.deepEqual(typed, answers);
  assert.deepEqual(answers.map(f => f.slice(6)), fs.readdirSync(new URL('../electron/ipc', import.meta.url)).sort());
});

test('the window may listen to exactly the messages the bridge lets through', () => {
  const names = (/** @type {string} */ text) => [...text.matchAll(/'([a-z-]+)'/g)].map(m => m[1]).sort();
  const bridge = /if \(!\[([^\]]+)\]\.includes\(channel\)/.exec(read('electron/preload.cjs')), typed = /type Channel = ([^;]+);/.exec(read('types/api.d.ts'));
  assert.deepEqual(names(typed?.[1] || ''), names(bridge?.[1] || '-'));
});
