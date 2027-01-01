// Recovery copies (ADR 064): the text of a page that is typed but not saved yet. The page saves 1.2 s after the last
// key; a crash inside that time (or a save that fails) would lose it. The copy lives in <userData>/recovery, never in
// the novel folder (it would be synced), and goes away as soon as the page is saved.
//   <novel>/<page>.json               the live copy, replaced while the author types
//   <novel>/<page>.<stamp>.offer.json a copy found when the page was opened again; it stays until the author decides,
//                                     so typing on (a new live copy) can never replace it
// Nothing here is ever logged: the files hold manuscript text.
const path = require('path');
const { io } = require('./io.cjs');
const { atomicWriteLater, readText, renameWithRetry, sha, stamp } = require('./atomic.cjs');

/** @typedef {{ v: 1, root: string, rel: string, baseHash: string, at: string, text: string }} Copy */

const key = (/** @type {string} */ s) => sha(s).slice(0, 24);
/** Windows paths ignore case, so the same novel always gets the same folder. */
const dirOf = (/** @type {string} */ userData, /** @type {string} */ root) => path.join(userData, 'recovery', key(path.resolve(root).toLowerCase()));
const live = (/** @type {string} */ userData, /** @type {string} */ root, /** @type {string} */ rel) => path.join(dirOf(userData, root), `${key(rel)}.json`);

/** @param {string} dir @returns {string[]} */
function files(dir) { try { return /** @type {string[]} */ (io.readdirSync(dir)); } catch { return []; /* no copies for this novel */ } }
/** @param {string} p */
function remove(p) { try { io.unlinkSync(p); } catch { /* already gone */ } }
/** @param {string} p @returns {Copy | null} */
function read(p) {
  try {
    const c = JSON.parse(readText(p) ?? 'null');
    return c && typeof c.text === 'string' && typeof c.rel === 'string' ? c : null;
  } catch { return null; /* damaged or locked: not offered, and left where it is */ }
}

/** Per live copy: how many were asked for, and up to which one they are settled (in place, or no longer needed). @type {Map<string, { asked: number, settled: number }>} */
const turns = new Map();
const turnOf = (/** @type {string} */ file) => { const t = turns.get(file) || { asked: 0, settled: 0 }; turns.set(file, t); return t; };

/**
 * Written while the author types, so it never makes the keys wait for the disk (ADR 175). An older copy never replaces a newer one,
 * and none appears after the page was saved. @param {string} userData @param {string} root @param {string} rel @param {string} text @param {string} [baseHash]
 */
async function keep(userData, root, rel, text, baseHash) {
  /** @type {Copy} */
  const c = { v: 1, root: path.resolve(root), rel, baseHash: baseHash || 'unknown', at: new Date().toISOString(), text };
  const file = live(userData, root, rel), turn = turnOf(file), mine = ++turn.asked;
  if (await atomicWriteLater(file, JSON.stringify(c), () => mine > turn.settled)) turn.settled = Math.max(turn.settled, mine);
}

/**
 * Called when a page starts to be saved; the answer is called once it is: the copies asked for until the start are then no longer needed.
 * One of words typed meanwhile stays. Offers stay until the author decides. @param {string} userData @param {string} root @param {string} rel
 */
function saving(userData, root, rel) {
  const file = live(userData, root, rel), turn = turnOf(file), until = turn.asked;
  return () => { if (turn.settled <= until) { turn.settled = until; remove(file); } };
}
/** The page is saved with everything typed so far. @param {string} userData @param {string} root @param {string} rel */
function clear(userData, root, rel) { saving(userData, root, rel)(); }

/**
 * The newest copy of this page that differs from the file, or null. Called when the page is opened.
 * @param {string} userData @param {string} root @param {string} rel @param {string} current the text of the file now
 * @returns {{ id: string, at: string, text: string } | null}
 */
function offer(userData, root, rel, current) {
  const dir = dirOf(userData, root), from = live(userData, root, rel);
  if (read(from)) renameWithRetry(from, path.join(dir, `${key(rel)}.${stamp()}.offer.json`));
  const mine = files(dir).filter(f => f.startsWith(`${key(rel)}.`) && f.endsWith('.offer.json')).sort().reverse();
  for (const id of mine) {
    const c = read(path.join(dir, id));
    if (!c) continue;
    if (c.text === current) { remove(path.join(dir, id)); continue; }
    return { id, at: c.at, text: c.text };
  }
  return null;
}

/** @param {string} userData @param {string} root @param {string} rel @param {string} id */
function offerPath(userData, root, rel, id) {
  if (path.basename(id) !== id || !id.startsWith(`${key(rel)}.`) || !id.endsWith('.offer.json')) throw new Error('This recovered text does not belong to the open page.');
  return path.join(dirOf(userData, root), id);
}
/** @param {string} userData @param {string} root @param {string} rel @param {string} id */
function take(userData, root, rel, id) {
  const c = read(offerPath(userData, root, rel, id));
  if (!c) throw new Error('The recovered text could not be read. Nothing was changed.');
  return c;
}
/** @param {string} userData @param {string} root @param {string} rel @param {string} id */
function drop(userData, root, rel, id) { remove(offerPath(userData, root, rel, id)); }

/** A renamed page keeps its copies. @param {string} userData @param {string} root @param {string} from @param {string} to */
function movePage(userData, root, from, to) {
  if (from === to) return;
  const dir = dirOf(userData, root);
  for (const f of files(dir)) if (f.startsWith(`${key(from)}.`)) renameWithRetry(path.join(dir, f), path.join(dir, key(to) + f.slice(key(from).length)));
}

/** A novel whose folder was renamed keeps its copies. @param {string} userData @param {string} from @param {string} to */
function moveNovel(userData, from, to) {
  const a = dirOf(userData, from), b = dirOf(userData, to);
  if (a === b) return;
  for (const f of files(a)) { io.mkdirSync(b, { recursive: true }); renameWithRetry(path.join(a, f), path.join(b, f)); }
}

module.exports = { keep, saving, clear, offer, take, drop, movePage, moveNovel };
