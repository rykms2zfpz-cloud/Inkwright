// ADR 057 check 2: how the builder loader treats JSON it does not know. It reads every *.json under the folder,
// sub-folders included, and one unknown kind fails the whole library. So the Story Setup Wizard's library must live
// in its own folder next to resources/templates/, never inside it.
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const templates = require('../electron/builders/templates.cjs');
const SRC = path.join(import.meta.dirname, '..', 'resources', 'templates');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iw-loadall-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** A fresh copy of the shipped library. @param {string} name */
function copy(name) {
  const dir = path.join(tmp, name);
  fs.cpSync(SRC, dir, { recursive: true });
  return dir;
}

test('the shipped library loads from a copy (control)', () => {
  assert.ok(templates.loadAll(copy('control')).races.size >= 50);
});

test('an unknown kind anywhere in the folder fails the whole library with a readable message', () => {
  const dir = copy('unknown');
  fs.writeFileSync(path.join(dir, 'genres.json'), JSON.stringify({ kind: 'genre', libraryVersion: 1, items: [] }));
  assert.throws(() => templates.loadAll(dir), /genres\.json: unknown kind "genre"/);
});

test('sub-folders are read too, so a story-setup/ folder inside resources/templates/ would break it', () => {
  const dir = copy('nested');
  fs.mkdirSync(path.join(dir, 'story-setup'));
  fs.writeFileSync(path.join(dir, 'story-setup', 'arcs.json'), JSON.stringify({ kind: 'arc', libraryVersion: 1, items: [] }));
  assert.throws(() => templates.loadAll(dir), /unknown kind "arc"/);
});

test('files that are not .json are ignored (the Markdown templates live in the same folder)', () => {
  const dir = copy('markdown');
  fs.writeFileSync(path.join(dir, 'notes.md'), '# not a template');
  assert.ok(templates.loadAll(dir).races.size >= 50);
});
