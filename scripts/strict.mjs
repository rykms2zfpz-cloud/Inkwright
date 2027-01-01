// The strict type check of the whole main process (ADR 181). Files that are not there yet stand in strict-open.json with
// how many reports they still have: that number may only go down. `--write` notes the lower numbers.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** What to do about the reports. @param {Record<string, number>} found @param {Record<string, number>} open */
export function compare(found, open) {
  const names = [...new Set([...Object.keys(found), ...Object.keys(open)])].sort();
  return { worse: names.filter(f => (found[f] || 0) > (open[f] || 0)), better: names.filter(f => (found[f] || 0) < (open[f] || 0)) };
}

/** Reports per file. @param {string} text what tsc printed */
export function count(text) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const m of text.matchAll(/^(\S.*?)\(\d+,\d+\): error TS/gm)) { const f = m[1].replaceAll('\\', '/'); out[f] = (out[f] || 0) + 1; }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('..', import.meta.url)), list = path.join(root, 'scripts', 'strict-open.json');
  const r = spawnSync(process.execPath, [path.join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', 'tsconfig.strict.json', '--pretty', 'false'], { cwd: root, encoding: 'utf8', maxBuffer: 64e6 });
  const found = count(r.stdout || ''), open = JSON.parse(fs.readFileSync(list, 'utf8')), { worse, better } = compare(found, open);
  // tsc fails without naming a file when it could not run at all: that is never a pass
  if (r.error || (r.status !== 0 && !Object.keys(found).length)) { console.error(r.error || r.stdout || r.stderr); process.exit(1); }
  if (worse.length) {
    for (const line of r.stdout.split('\n')) if (worse.some(f => line.replaceAll('\\', '/').startsWith(`${f}(`))) console.error(line);
    console.error(`\nStrict types: ${worse.map(f => `${f} has ${found[f]} reports, ${open[f] || 0} allowed`).join('; ')}.`);
    process.exit(1);
  }
  if (better.length && process.argv.includes('--write')) fs.writeFileSync(list, `${JSON.stringify(Object.fromEntries(Object.entries(found).sort(([a], [b]) => (a < b ? -1 : 1))), null, 2)}\n`);
  else if (better.length) { console.error(`Strict types: fewer reports than noted in ${better.join(', ')}. Run: node scripts/strict.mjs --write`); process.exit(1); }
  console.log(`Strict types: ${Object.keys(found).length} files still open, ${Object.values(found).reduce((a, b) => a + b, 0)} reports.`);
}
