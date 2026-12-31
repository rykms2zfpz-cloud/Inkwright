// The author's shelf of story bibles (ADR 172). All books here are made up.
import { test, afterEach } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const shelf = require('../electron/library/bibles.cjs');

/** @type {string[]} */ const made = [];
afterEach(() => { for (const d of made.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-bibles-')); made.push(d); return d; };
const entry = (/** @type {string} */ subject, /** @type {string} */ fact, o = {}) => ({ section: '3. Main cast', subject, fact, book: 1, chapter: 4, quote: 'the bell rang twice', ...o });
const bible = (/** @type {string} */ title, o = {}) => ({ title, author: 'Test Author', series: title.toLowerCase(), by: 'me', note: ['Made up.'], entries: [entry('Bell keeper', 'Rings the bell at dusk.')], ...o });
/** @param {string} root @param {string} dir @param {unknown} v */
const put = (root, dir, v) => { fs.mkdirSync(path.join(root, dir), { recursive: true }); fs.writeFileSync(path.join(root, dir, shelf.FILE), typeof v === 'string' ? v : JSON.stringify(v)); };

test('a folder of bibles is copied in; a second time updates; folders with "_" are left out', () => {
  const root = temp(), user = temp();
  put(root, 'The Sand Bell', bible('The Sand Bell')); put(root, 'A Quiet Moat', '\uFEFF' + JSON.stringify(bible('A Quiet Moat'))); put(root, '_work', bible('Hidden'));
  assert.deepEqual(shelf.importFolder(user, root), { added: 2, updated: 0, failed: [] });
  assert.deepEqual(shelf.list(user).map(b => [b.title, b.entries]), [['A Quiet Moat', 1], ['The Sand Bell', 1]]);
  put(root, 'The Sand Bell', bible('The Sand Bell', { entries: [entry('Bell', 'Is cracked.'), entry('Tower', 'Leans.')] }));
  assert.deepEqual(shelf.importFolder(user, root), { added: 0, updated: 2, failed: [] });
  const b = shelf.list(user).find(x => x.title === 'The Sand Bell');
  assert.equal(shelf.read(user, String(b?.id)).entries.length, 2);
});

test('a bad file is named and does not stop the others', () => {
  const root = temp(), user = temp();
  put(root, 'broken', '{ "title": '); put(root, 'strange', { ...bible('Strange'), extra: 1 }); put(root, 'empty', bible('Empty', { entries: [] })); put(root, 'good', bible('Good'));
  const r = shelf.importFolder(user, root);
  assert.equal(r.added, 1);
  assert.deepEqual(r.failed.map(f => f.name).sort(), ['broken', 'empty', 'strange']);
  assert.match(String(r.failed.find(f => f.name === 'broken')?.error), /not readable/);
});

test('search needs every word and takes the books in turns', () => {
  const root = temp(), user = temp();
  put(root, 'a', bible('Alpha', { entries: Array.from({ length: 80 }, (_, i) => entry(`Bell ${i}`, 'Rings at dusk.')) })); put(root, 'b', bible('Beta', { entries: [entry('Old bell', 'Silent since dusk fell.')] }));
  shelf.importFolder(user, root);
  const r = shelf.search(user, 'BELL dusk');
  assert.equal(r.hits.length, 60);
  assert.equal(r.more, true);
  assert.deepEqual(r.hits.slice(0, 2).map(h => h.title), ['Alpha', 'Beta']);
  assert.deepEqual(shelf.search(user, 'bell dawn'), { hits: [], more: false });
  assert.deepEqual(shelf.search(user, '  '), { hits: [], more: false });
});

test('removing takes only the copy; an id can never point somewhere else', () => {
  const root = temp(), user = temp();
  put(root, 'a', bible('Alpha')); shelf.importFolder(user, root);
  const [b] = shelf.list(user);
  for (const id of ['..', '../library', '', 'ABCDEF0123456789']) { assert.throws(() => shelf.read(user, id), /not on the shelf/); assert.throws(() => shelf.remove(user, id), /not on the shelf/); }
  shelf.remove(user, String(b?.id));
  assert.deepEqual(shelf.list(user), []);
  assert.ok(fs.existsSync(path.join(root, 'a', shelf.FILE)));
  assert.deepEqual(shelf.list(temp()), []);
});

test('no prompt can get at the bibles: only main.cjs knows the shelf', () => {
  const walk = (/** @type {string} */ d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((/** @type {any} */ e) => e.isDirectory() ? walk(path.join(d, e.name)) : /\.cjs$/.test(e.name) ? [path.join(d, e.name)] : []);
  const users = walk(path.join(import.meta.dirname, '..', 'electron')).filter((/** @type {string} */ f) => fs.readFileSync(f, 'utf8').includes('library/bibles.cjs') || /require\('\.\/bibles\.cjs'\)/.test(fs.readFileSync(f, 'utf8')));
  assert.deepEqual(users.map((/** @type {string} */ f) => path.basename(f)), ['main.cjs']);
});
