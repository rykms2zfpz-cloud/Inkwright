// What the window may ask of the main process (ADR 066). The page runs in a sandbox; `call` is its only way out, so
// this is where a page that should not be there, or a path nobody chose, is stopped. No path or name is logged.
const path = require('path');
const { appError } = require('../storage/atomic.cjs');

/** One spelling per folder or file, to compare with. @param {string} p */
const key = p => { const r = path.resolve(p); return process.platform === 'win32' ? r.toLowerCase() : r; };

/** Is this address Inkwright's own page? `home` is app://inkwright/index.html, or the dev server (any page of it). @param {unknown} url @param {string} home */
function isHome(url, home) {
  try {
    const u = new URL(String(url)), h = new URL(home);
    // not `origin`: that is "null" for every app: address in Node
    return u.protocol === h.protocol && u.host === h.host && (h.protocol !== 'app:' || u.pathname === h.pathname);
  } catch { return false; }
}

/** Only the main frame of Inkwright's own window may call: no web view, no frame inside the page, no other page. @param {any} event @param {any} contents the window's webContents @param {string} home */
const fromApp = (event, contents, home) => !!contents && event.sender === contents && !!event.senderFrame && event.senderFrame === contents.mainFrame && isHome(event.senderFrame.url, home);

/** @typedef {{ picked: Set<string>, known: string[], novelsFolder: string, settings: Record<string, any>, cover?: string }} Ctx what the author picked in a dialog (keys), novels used before, the settings now, and the cover the open novel has */
const refuse = (/** @type {string} */ what) => appError('CALL_REFUSED', what);

// Windows also opens `.margin` by its short name (MARGIN~1, or MA1F3C~1 after some others) and with dots or spaces behind it.
const isHidden = (/** @type {string} */ part) => /^(\.margin|ma(rgin|[0-9a-f]{4})~\d+)[. ]*$/i.test(part);
/** A page of the novel: a Markdown file inside its folder, not Inkwright's hidden data. @param {unknown} rel */
function page(rel) {
  const parts = typeof rel === 'string' ? rel.split(/[\\/]/) : [];
  if (typeof rel !== 'string' || !/\.md$/i.test(rel) || /[:\0]/.test(rel) || /^[\\/]/.test(rel) || parts.some(p => p === '..' || isHidden(p))) throw refuse('That is not a page of this novel.');
}
/** @param {unknown} p @param {Ctx} c */
const picked = (p, c) => typeof p === 'string' && !!p && c.picked.has(key(p));
/** @param {unknown} dir @param {Ctx} c */
function novelFolder(dir, c) {
  const known = typeof dir === 'string' && !!dir && (picked(dir, c) || c.known.some(k => k && key(k) === key(dir)) || (!!c.novelsFolder && key(path.dirname(path.resolve(dir))) === key(c.novelsFolder)));
  if (!known) throw refuse('Inkwright doesn’t know that folder. Choose it with “Open a folder” first.');
}
/** @param {unknown} f @param {Ctx} c */
function pickedFile(f, c) { if (!picked(f, c)) throw refuse('Choose the file again: Inkwright only reads files you picked.'); }

const OWN = ['recent', 'overnightNovel', 'windowState'];   // only the main process writes these
const PLACES = ['koboldExe', 'novelsFolder', 'voiceLabRoot', 'studioProject', 'studioEngine', 'blenderPath'];   // programs and folders: picked in a dialog
/** @param {unknown} patch @param {Ctx} c */
function settingsPatch(patch, c) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw refuse('Those are not settings.');
  for (const [k, v] of Object.entries(patch)) {
    if (OWN.includes(k)) throw refuse('Inkwright sets that itself.');
    if (PLACES.includes(k) && v !== '' && v !== c.settings[k] && !picked(v, c)) throw refuse('Choose that file or folder with the button.');
  }
}

/** The cover is read from where it lies and goes into the e-book. @param {any} patch @param {Ctx} c */
function bookPatch(patch, c) {
  if (!patch || !Object.hasOwn(patch, 'cover') || ['', 'studio'].includes(patch.cover)) return;
  if (typeof patch.cover !== 'string' || (patch.cover !== c.cover && !picked(patch.cover, c))) throw refuse('Choose the picture with the button “Cover image…”.');
}
/** @param {unknown} files @param {Ctx} c */
function pickedFiles(files, c) { if (!Array.isArray(files)) throw refuse('Choose the files again.'); for (const f of files) pickedFile(f, c); }

/** @type {Record<string, (args: any[], c: Ctx) => void>} */
const RULES = {
  'library.open': ([dir], c) => novelFolder(dir, c),
  'library.rename': ([dir], c) => novelFolder(dir, c),
  'library.trash': ([dir], c) => { novelFolder(dir, c); if (c.novelsFolder && key(dir) === key(c.novelsFolder)) throw refuse('That is the novels folder itself, not a novel.'); },
  'library.create': ([o], c) => { if (o?.parent && !picked(o.parent, c) && key(String(o.parent)) !== key(c.novelsFolder)) throw refuse('Choose the folder with the button.'); },
  'release.stats': ([file], c) => pickedFile(file, c),
  'voice.createFromFiles': ([, files], c) => pickedFiles(files, c),
  'studio.addAsset': ([entry], c) => pickedFiles(entry?.files, c),
  'book.settings': ([patch], c) => bookPatch(patch, c),
  'settings.set': ([patch], c) => settingsPatch(patch, c),
};
for (const name of ['novel.read', 'novel.load', 'novel.save', 'novel.rename', 'novel.remove', 'merge.apply', 'merge.dismiss', 'write.revise', 'publish.copy',
  'recovery.keep', 'recovery.offer', 'recovery.restore', 'recovery.drop']) RULES[name] = ([rel]) => page(rel);

/** Throws CALL_REFUSED when a call names something it may not. @param {string} name @param {any[]} args @param {Ctx} ctx */
function check(name, args, ctx) { if (Object.hasOwn(RULES, name)) RULES[name]?.(args, ctx); }

const WINDOW_MAY = ['clipboard-sanitized-write'];   // the Copy buttons; nothing else in Inkwright needs a permission
/** Electron grants everything unless it is told otherwise: camera, microphone, location, devices. Only what is on the list is given. @param {any} session @param {string[]} may */
function limitPermissions(session, may) {
  session.setPermissionRequestHandler((/** @type {any} */ _wc, /** @type {string} */ what, /** @type {(ok: boolean) => void} */ answer) => answer(may.includes(what)));
  session.setPermissionCheckHandler((/** @type {any} */ _wc, /** @type {string} */ what) => may.includes(what));
  session.setDevicePermissionHandler(() => false);
}

module.exports = { fromApp, isHome, check, key, limitPermissions, WINDOW_MAY };
