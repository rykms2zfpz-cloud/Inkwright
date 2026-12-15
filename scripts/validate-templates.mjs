// Validates the builder template library (ADR 049) and prints what it holds. Runs in `npm run check` through the
// Vitest test too; this script is for a quick look while editing templates: `node scripts/validate-templates.mjs`.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const templates = require('../electron/builders/templates.cjs');

try {
  const lib = templates.loadAll();
  const s = templates.summary(lib);
  console.log('Template library OK');
  for (const [k, v] of Object.entries(s)) console.log(`  ${k.padEnd(14)} ${v}`);
} catch (e) {
  console.error(/** @type {Error} */ (e).message);
  process.exit(1);
}
