// The calls between the window and the main process. main.cjs is split into electron/ipc/*.cjs: none may get lost, and none may exist twice.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { callNames, files } from './mainSource.mjs';

const LIST = 'test/fixtures/calls.txt';

test('every call is there once; a new or removed one is written into test/fixtures/calls.txt', () => {
  const names = callNames(), twice = names.filter((n, i) => names.indexOf(n) !== i);
  assert.deepEqual(twice, [], 'the later one would silently replace the first');
  assert.deepEqual([...names].sort(), fs.readFileSync(LIST, 'utf8').split(/\r?\n/).filter(Boolean));
});

test('the window only makes calls that exist', () => {
  const names = new Set(callNames()), missing = [];
  for (const f of /** @type {string[]} */ (fs.readdirSync('src', { recursive: true })).filter(f => /\.jsx?$/.test(f))) {
    for (const m of fs.readFileSync(path.join('src', f), 'utf8').matchAll(/\b(?:call|streamCall)\(\s*'([\w.]+)'/g)) if (!names.has(String(m[1]))) missing.push(`${f}: ${m[1]}`);
  }
  assert.deepEqual(missing, []);
});

test('every file in electron/ipc is used by main.cjs', () => {
  const main = fs.readFileSync('electron/main.cjs', 'utf8');
  for (const f of files().slice(1)) assert.ok(main.includes(`'./ipc/${path.basename(f)}'`), f);
});
