// The sample novel for the tour (HANDOFF Part 16.2). "Take the tour" copies resources/sample-novel fresh into the
// app's own data folder (never into the author's Novels folder) and opens it there. Every start resets the copy, so
// the author can experiment freely. File by file, because packaged resources live inside the app archive (asar).
const fs = require('fs');
const path = require('path');

const FOLDER = 'sample-novel';
const TITLE = 'The Keeper’s Light';
// The recorded AI answers stay in resources; they are not part of the novel. The sample draft goes into the staging
// folder, so the tour can show the draft review without running a model.
const SKIP = new Set(['recorded.json', 'sample-draft.json']);
const DRAFT = 'sample-draft.json';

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
  const draft = path.join(resources, DRAFT);
  if (fs.existsSync(draft)) {
    const staging = path.join(dir, '.margin', 'inkwright', 'staging');
    fs.mkdirSync(staging, { recursive: true });
    fs.writeFileSync(path.join(staging, 'sample-tour-draft.json'), fs.readFileSync(draft));
  }
  return dir;
}

module.exports = { reset, isSample, home, TITLE };
