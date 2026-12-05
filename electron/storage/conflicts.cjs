// Conflict copies made by sync services when the same file changed on two computers (HANDOFF Part 9.1; author's
// answer to Part 14 #2: novels live in a synced folder). Inkwright only finds and reports them; the author decides.
//   Dropbox:  "Chapter 3 (conflicted copy 2026-12-05).md", "Chapter 3 (Tim's conflicted copy 2026-12-05).md"
//   OneDrive: "Chapter 3-DESKTOP-AB12CD.md", "Chapter 3-DESKTOP-AB12CD-2.md" (the computer name is appended)
//   iCloud:   "Chapter 3 2.md" — only counted when "Chapter 3.md" exists too, since "Part 2.md" is a normal name
//   Google Drive: "Chapter 3 (1).md" — same rule
const path = require('path');

const MD = /\.(md|markdown)$/i;
const DROPBOX = /\s\((?:[^()]*\s)?conflicted copy[^()]*\)$/i;
const ONEDRIVE = /-(?:DESKTOP|LAPTOP)-[A-Z0-9]{4,}(?:-\d+)?$/;
const NUMBERED = /^(.*?)(?:\s(\d+)|\s\((\d+)\))$/;

/**
 * @param {string[]} files novel-relative paths with "/" separators
 * @returns {{ path: string, original: string | null, service: 'dropbox' | 'onedrive' | 'icloud-or-drive' }[]}
 */
function findConflictCopies(files) {
  const set = new Set(files.map(f => f.toLowerCase()));
  /** @type {{ path: string, original: string | null, service: 'dropbox' | 'onedrive' | 'icloud-or-drive' }[]} */
  const out = [];
  for (const f of files) {
    const ext = path.posix.extname(f);
    if (!MD.test(ext)) continue;
    const dir = path.posix.dirname(f);
    const base = path.posix.basename(f, ext);
    /** @param {string} name */
    const sibling = name => (dir === '.' ? `${name}${ext}` : `${dir}/${name}${ext}`);
    if (DROPBOX.test(base)) {
      const o = sibling(base.replace(DROPBOX, ''));
      out.push({ path: f, original: set.has(o.toLowerCase()) ? o : null, service: 'dropbox' });
    } else if (ONEDRIVE.test(base)) {
      const o = sibling(base.replace(ONEDRIVE, ''));
      out.push({ path: f, original: set.has(o.toLowerCase()) ? o : null, service: 'onedrive' });
    } else {
      const m = base.match(NUMBERED);
      const stem = m?.[1];
      if (stem && set.has(sibling(stem).toLowerCase())) out.push({ path: f, original: sibling(stem), service: 'icloud-or-drive' });
    }
  }
  return out;
}

module.exports = { findConflictCopies };
