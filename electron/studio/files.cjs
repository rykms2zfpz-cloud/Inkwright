// Inkwright Studio's own Python files, kept up to date in the author's Unreal project (ADR 097). The app brings them
// along; each time it opens Studio, files that are missing or older are put into <project>/Content/Python. A file
// changed by hand is first copied to Saved/inkwright-old-files, so nothing the author wrote is lost.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const STAMP = 'inkwright-files.json';   // Saved/: the files as Inkwright last wrote them (name → SHA-256)
const hash = (/** @type {Buffer} */ b) => crypto.createHash('sha256').update(b).digest('hex');
/** Line endings don't count: a checkout and the installer can differ. @param {string} f */
const read = f => { try { const b = fs.readFileSync(f); return { b, h: hash(Buffer.from(b.toString('utf8').replace(/\r\n/g, '\n'))) }; } catch (e) { if (/** @type {any} */ (e).code === 'ENOENT') return null; throw e; } };

/** Where the app keeps them. @param {{ isPackaged?: boolean, resourcesPath?: string }} app */
function source(app) {
  return app.isPackaged && app.resourcesPath ? path.join(app.resourcesPath, 'studio-python') : path.join(__dirname, '..', '..', 'studio', 'Content', 'Python');
}

/**
 * Whether this is a Studio project: another Unreal project of the author's must never get files from Inkwright.
 * @param {string} project
 */
function isStudio(project) {
  return fs.existsSync(path.join(project, 'Content', 'Python', 'inkwright_bridge.py')) || fs.existsSync(path.join(project, 'InkwrightStudio.uproject'));
}

/**
 * Puts missing and outdated files in place. Studio must not be running. Files Inkwright doesn't know are left alone.
 * @param {string} from @param {string} project @param {{ now?: Date }} [o]
 * @returns {{ updated: string[], kept: string[], backup: string }} `kept`: files changed by hand, copied to `backup` first
 */
function sync(from, project, { now = new Date() } = {}) {
  /** @type {{ updated: string[], kept: string[], backup: string }} */ const out = { updated: [], kept: [], backup: '' };
  if (!isStudio(project)) return out;
  const to = path.join(project, 'Content', 'Python'), saved = path.join(project, 'Saved');
  /** @type {Record<string, string>} */ let last = {};
  try { last = JSON.parse(fs.readFileSync(path.join(saved, STAMP), 'utf8')).files || {}; } catch { /* the first time */ }
  /** @type {Record<string, string>} */ const files = {};
  const backup = path.join(saved, 'inkwright-old-files', now.toISOString().slice(0, 19).replace(/[T:]/g, '-'));
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from).filter(f => /^[a-z_]+\.py$/.test(f)).sort()) {
    const mine = read(path.join(from, name)), theirs = read(path.join(to, name));
    if (!mine) continue;
    files[name] = mine.h;
    if (theirs?.h === mine.h) continue;
    if (theirs && theirs.h !== last[name]) {
      fs.mkdirSync(backup, { recursive: true });
      fs.writeFileSync(path.join(backup, name), theirs.b);
      out.kept.push(name); out.backup = backup;
    }
    const tmp = path.join(to, `${name}.new`);
    fs.writeFileSync(tmp, mine.b);
    fs.renameSync(tmp, path.join(to, name));
    out.updated.push(name);
  }
  fs.mkdirSync(saved, { recursive: true });
  fs.writeFileSync(path.join(saved, STAMP), JSON.stringify({ files }, null, 1));
  return out;
}

module.exports = { source, sync, isStudio, STAMP };
