// Every test run has a temp folder of its own, and it goes when the run ends. Without this each run left thousands of small
// novels in the computer's temp folder. Used by vitest and by Playwright before their workers start; those take the names over.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const NAMES = ['TEMP', 'TMP', 'TMPDIR'], DAY = 86400000;

/** Deletes a folder of ours; one that a program still holds stays, and the next day's run takes it. @param {string} dir */
function remove(dir) { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch { /* still held */ } }

export default function ownTemp() {
  const base = os.tmpdir(), before = NAMES.map(n => process.env[n]);
  for (const name of fs.readdirSync(base).filter(n => /^ink-run-\w{6}$/.test(n))) {   // left by a run that was stopped
    const dir = path.join(base, name);
    try { if (Date.now() - fs.statSync(dir).mtimeMs > DAY) remove(dir); } catch { /* gone meanwhile */ }
  }
  const dir = fs.mkdtempSync(path.join(base, 'ink-run-'));
  for (const n of NAMES) process.env[n] = dir;
  return () => {
    NAMES.forEach((n, i) => { const was = before[i]; if (was === undefined) delete process.env[n]; else process.env[n] = was; });
    remove(dir);
  };
}
