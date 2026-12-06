// The sample novel for the tour (HANDOFF Part 16.2). "Take the tour" copies resources/sample-novel fresh into the
// app's own data folder (never into the author's Novels folder) and opens it there. Every start resets the copy, so
// the author can experiment freely. File by file, because packaged resources live inside the app archive (asar).
const fs = require('fs');
const path = require('path');

const FOLDER = 'sample-novel';
const TITLE = 'The Keeper’s Light';
// The recorded AI answers stay in resources; they are not part of the novel.
// Files that go into the hidden .margin folder of the copy (a draft to review, a plan in progress for the brainstorm).
const PLACED = { 'sample-draft.json': ['.margin', 'inkwright', 'staging', 'sample-tour-draft.json'], 'sample-setup.json': ['.margin', 'setup.json'] };
const SKIP = new Set(['recorded.json', ...Object.keys(PLACED)]);

/** @param {string} userData */
function home(userData) { return path.join(userData, FOLDER); }

/** True for the sample copy (or anything inside it). @param {string} userData @param {string} dir */
function isSample(userData, dir) {
  const rel = path.relative(home(userData), path.resolve(dir));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/** @param {string} from @param {string} to */
function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    if (SKIP.has(name)) continue;
    const src = path.join(from, name), dst = path.join(to, name);
    if (fs.statSync(src).isDirectory()) copyTree(src, dst);
    else fs.writeFileSync(dst, fs.readFileSync(src));
  }
}

/**
 * Throws away the old copy and makes a fresh one. Returns the novel folder.
 * @param {string} userData @param {string} resources the resources/sample-novel folder
 */
function reset(userData, resources) {
  const base = home(userData);
  fs.rmSync(base, { recursive: true, force: true });
  const dir = path.join(base, TITLE);
  copyTree(resources, dir);
  for (const [name, to] of Object.entries(PLACED)) {
    const from = path.join(resources, name);
    if (!fs.existsSync(from)) continue;
    const dst = path.join(dir, ...to);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, fs.readFileSync(from));
  }
  return dir;
}

module.exports = { reset, isSample, home, TITLE };
