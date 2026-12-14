// Author's list: a novel created without a title ("Untitled novel") must be renamable later.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createNovel, renameNovel, Novel } = require('../electron/core/novel.cjs');

const parent = () => fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-rn-'));

test('an "Untitled novel" gets its new title, and its folder follows', () => {
  const p = parent();
  const n = createNovel(p, 'Untitled novel 2');
  n.store('setup.json', { title: 'Untitled novel 2', spark: 'x' });
  n.write('Chapters/Chapter 01 - Start.md', '# Start\n\nText.', 'edit');
  const r = renameNovel(n.root, 'The Drowned Lamp');
  assert.equal(r.title, 'The Drowned Lamp');
  assert.equal(r.root, path.join(p, 'The Drowned Lamp'));
  assert.ok(r.folderRenamed);
  assert.ok(!fs.existsSync(n.root));
  const m = new Novel(r.root);
  assert.equal(m.title(), 'The Drowned Lamp');
  assert.equal(m.read('Chapters/Chapter 01 - Start.md'), '# Start\n\nText.');
});

test('a folder the author named themself keeps its name; only the title changes', () => {
  const p = parent();
  const n = createNovel(p, 'My serial folder');
  n.store('setup.json', { title: 'Working title' });
  const r = renameNovel(n.root, 'Final title');
  assert.equal(r.root, n.root);
  assert.equal(r.folderRenamed, false);
  assert.equal(new Novel(n.root).title(), 'Final title');
});

test('the folder is not renamed onto an existing folder, and an empty title is refused', () => {
  const p = parent();
  const n = createNovel(p, 'Untitled novel');
  n.store('setup.json', { title: 'Untitled novel' });
  fs.mkdirSync(path.join(p, 'Taken'));
  const r = renameNovel(n.root, 'Taken');
  assert.equal(r.root, n.root);
  assert.equal(r.folderRenamed, false);
  assert.equal(new Novel(n.root).title(), 'Taken');
  assert.throws(() => renameNovel(n.root, '   '), /title/i);
});

test('a novel without a plan (an opened folder) is renamed through its folder', () => {
  const p = parent();
  const root = path.join(p, 'Old Name');
  fs.mkdirSync(path.join(root, 'Chapters'), { recursive: true });
  const r = renameNovel(root, 'New: Name?');
  assert.equal(r.title, 'New: Name?');
  assert.ok(r.folderRenamed);
  assert.ok(fs.existsSync(r.root));
  assert.equal(new Novel(r.root).title(), 'New: Name?');
});
