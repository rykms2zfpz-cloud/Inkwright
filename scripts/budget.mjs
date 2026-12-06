// Performance budget (HANDOFF Part 8.3): the JavaScript the window loads at start-up stays small. Views load when
// they are opened (React.lazy), so heavy libraries (xyflow, TipTap, the export builders) stay out of the first chunk.
// Runs after `vite build` in `npm run check`.
import fs from 'node:fs';
import path from 'node:path';

const LIMIT_KB = 600;
const dist = path.join(import.meta.dirname, '..', 'dist');
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
// the entry script plus everything it preloads
const files = [...html.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+\.js)"/g)].map(m => m[1]);
const kb = files.reduce((n, f) => n + fs.statSync(path.join(dist, f)).size, 0) / 1024;
const msg = `Start-up JavaScript: ${kb.toFixed(0)} kB (budget ${LIMIT_KB} kB) in ${files.length} file(s)`;
if (kb > LIMIT_KB) {
  console.error(`${msg}. Load the new code with React.lazy, or raise the budget with a reason (HANDOFF 8.3).`);
  process.exit(1);
}
console.log(msg);
