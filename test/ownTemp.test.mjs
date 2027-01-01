// A test run leaves nothing in the computer's temp folder.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ownTemp from './ownTemp.mjs';

test('this run works in a folder of its own', () => { assert.match(path.basename(os.tmpdir()), /^ink-run-\w{6}$/); });

test('the folder goes at the end, also one from a run that was stopped days ago; nothing else is touched', () => {
  const base = os.tmpdir(), old = path.join(base, 'ink-run-abcdef'), young = path.join(base, 'ink-run-ghijkl'), other = path.join(base, 'ink-runner');
  for (const d of [old, young, other]) { fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'a.md'), 'x'); }
  const days = new Date(Date.now() - 3 * 86400000);
  for (const d of [old, other]) fs.utimesSync(d, days, days);
  const end = ownTemp(), mine = os.tmpdir();
  assert.notEqual(mine, base);
  fs.writeFileSync(path.join(mine, 'b.md'), 'y');
  assert.deepEqual([old, young, other, mine].map(d => fs.existsSync(d)), [false, true, true, true]);
  end();
  assert.equal(os.tmpdir(), base);
  assert.equal(fs.existsSync(mine), false);
});
