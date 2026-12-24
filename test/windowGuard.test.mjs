// Step 1.5a (ADR 066): the main process only answers Inkwright's own page, and calls can't name just any path on the PC.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');
const guard = require('../electron/core/windowGuard.cjs');

const HOME = 'app://inkwright/index.html';
const mainFrame = { url: `${HOME}#x` };
const contents = { mainFrame };
const event = (o = {}) => ({ sender: contents, senderFrame: mainFrame, ...o });

test('only the main frame of Inkwright’s own window, showing Inkwright’s page, may call', () => {
  assert.equal(guard.fromApp(event(), contents, HOME), true);
  assert.equal(guard.fromApp(event({ sender: { mainFrame } }), contents, HOME), false, 'another window or a web view');
  assert.equal(guard.fromApp(event({ senderFrame: { url: HOME } }), contents, HOME), false, 'a frame inside the page');
  assert.equal(guard.fromApp(event({ senderFrame: null }), contents, HOME), false, 'a frame that is gone');
  const other = { mainFrame: { url: 'file:///C:/evil/index.html' } };
  assert.equal(guard.fromApp({ sender: other, senderFrame: other.mainFrame }, other, HOME), false, 'another local file');
  assert.equal(guard.fromApp(event(), undefined, HOME), false, 'no window');
});

test('the window may only go to its own page', () => {
  assert.equal(guard.isHome(HOME, HOME), true);
  assert.equal(guard.isHome(`${HOME}?a#b`, HOME), true);
  for (const u of [HOME.replace('index', 'other'), `${HOME}.evil`, 'https://example.com/', 'file:///C:/evil.html', '', 'nonsense']) assert.equal(guard.isHome(u, HOME), false, u);
  assert.equal(guard.isHome('http://localhost:5199/src/x', 'http://localhost:5199'), true);      // npm run dev
  assert.equal(guard.isHome('http://localhost:51999/', 'http://localhost:5199'), false);
});

const novels = path.join(os.tmpdir(), 'Novels');
const picked = path.join(os.tmpdir(), 'elsewhere', 'Picked');
const ctx = () => ({ picked: new Set([guard.key(picked), guard.key(path.join(picked, 'a.csv'))]), known: [path.join(os.tmpdir(), 'old', 'Recent')], novelsFolder: novels, settings: { koboldExe: 'C:\\tools\\koboldcpp.exe' } });
const ok = (name, ...args) => assert.doesNotThrow(() => guard.check(name, args, ctx()), `${name} ${args[0]}`);
const no = (name, ...args) => assert.throws(() => guard.check(name, args, ctx()), { code: 'CALL_REFUSED' }, `${name} ${JSON.stringify(args[0])}`);

test('pages are Markdown files of the novel, never its hidden data', () => {
  for (const c of ['novel.save', 'novel.remove', 'novel.rename', 'novel.load', 'novel.read', 'merge.apply', 'recovery.keep', 'write.revise', 'publish.copy']) {
    ok(c, 'Chapters/01 - One.md', 'x'); ok(c, 'Story Bible.md', 'x'); ok(c, 'Reference Material/Dr. No…md.md', 'x');
    no(c, '.margin/setup.json', 'x'); no(c, 'Chapters/../.margin/x.md', 'x'); no(c, '.MARGIN\\x.md', 'x'); no(c, '../other/x.md', 'x');
    no(c, 'C:\\Users\\x\\y.md', 'x'); no(c, '/etc/y.md', 'x'); no(c, 'Chapters/run.bat', 'x'); no(c, 'Chapters/a.md:stream.md', 'x'); no(c, 'a\0.md', 'x'); no(c, 5, 'x'); no(c, undefined, 'x');
    no(c, 'MARGIN~1/x.md', 'x'); no(c, 'margin~2\\inkwright\\x.md', 'x'); no(c, 'MA1F3C~1/x.md', 'x'); no(c, '.margin./x.md', 'x'); no(c, '.margin /x.md', 'x');
    ok(c, 'Chapters/Margins.md', 'x'); ok(c, 'Margin/One.md', 'x'); ok(c, 'Chapters/Draft~1.md', 'x');
  }
});

test('a novel folder must be known: picked, used before, or in the novels folder', () => {
  for (const c of ['library.open', 'library.rename', 'library.trash']) {
    ok(c, picked, 't'); ok(c, path.join(novels, 'My Book'), 't'); ok(c, path.join(os.tmpdir(), 'old', 'Recent'), 't');
    no(c, path.join(os.tmpdir(), 'secret'), 't'); no(c, path.join(novels, '..', 'secret'), 't'); no(c, path.join(novels, 'a', 'b'), 't'); no(c, os.homedir(), 't'); no(c, null, 't');
  }
  no('library.trash', novels);
});

test('files outside the novel must have been picked in a dialog', () => {
  ok('release.stats', path.join(picked, 'a.csv')); no('release.stats', path.join(picked, 'b.csv'));
  ok('voice.createFromFiles', 'v', [path.join(picked, 'a.csv')]); no('voice.createFromFiles', 'v', [path.join(picked, 'a.csv'), 'C:\\x.txt']); no('voice.createFromFiles', 'v', 'x');
});

test('settings can’t point Inkwright at a program nobody picked', () => {
  ok('settings.set', { theme: 'dark' }); ok('settings.set', { koboldExe: '' }); ok('settings.set', { koboldExe: 'C:\\tools\\koboldcpp.exe' }); ok('settings.set', { koboldExe: picked }); ok('settings.set', { novelsFolder: picked });
  no('settings.set', { koboldExe: 'C:\\evil.exe' }); no('settings.set', { novelsFolder: 'C:\\' }); no('settings.set', { recent: ['C:\\x'] }); no('settings.set', { overnightNovel: 'C:\\x' }); no('settings.set', 'x');
  ok('settings.set', { blenderPath: '' }); ok('settings.set', { blenderPath: picked }); no('settings.set', { blenderPath: 'C:\\evil.exe' });
});

test('the cover of the book is a picked picture, the one it has, or the Cover studio', () => {
  const at = (/** @type {any} */ patch) => () => guard.check('book.settings', [patch], { ...ctx(), cover: 'D:\\art\\old.png' });
  for (const p of [undefined, { title: 'x' }, { cover: '' }, { cover: 'studio' }, { cover: 'D:\\art\\old.png' }, { title: 'x', cover: path.join(picked, 'a.csv') }]) assert.doesNotThrow(at(p), JSON.stringify(p));
  for (const p of [{ cover: 'C:\\Users\\x\\secret.png' }, { cover: 5 }, { cover: null }, { cover: ['studio'] }]) assert.throws(at(p), { code: 'CALL_REFUSED' }, JSON.stringify(p));
});

test('a 3D model is copied from picked files only', () => {
  ok('studio.addAsset', { id: 'ears', files: [path.join(picked, 'a.csv')] });
  no('studio.addAsset', { id: 'ears', files: [path.join(picked, 'a.csv'), 'C:\\Users\\x\\id.png'] }); no('studio.addAsset', { id: 'ears', files: 'x' }); no('studio.addAsset', null);
});

test('calls without a rule pass', () => { ok('novel.info'); ok('constructor'); });

test('a page may write to the clipboard; camera, microphone, location and devices are refused (T14)', () => {
  /** @type {any} */
  const h = {}, session = { setPermissionRequestHandler: (/** @type {any} */ f) => { h.ask = f; }, setPermissionCheckHandler: (/** @type {any} */ f) => { h.check = f; }, setDevicePermissionHandler: (/** @type {any} */ f) => { h.device = f; } };
  const asked = (/** @type {string} */ p) => { let r; h.ask(null, p, (/** @type {boolean} */ x) => { r = x; }); return [r, h.check(null, p)]; };
  guard.limitPermissions(session, guard.WINDOW_MAY);
  assert.deepEqual(asked('clipboard-sanitized-write'), [true, true]);
  for (const p of ['media', 'geolocation', 'notifications', 'clipboard-read', 'midi', 'openExternal', 'something new']) assert.deepEqual(asked(p), [false, false], p);
  assert.equal(h.device({}), false);
  guard.limitPermissions(session, []);   // the browser for reader comments
  assert.deepEqual(asked('clipboard-sanitized-write'), [false, false]);
});
