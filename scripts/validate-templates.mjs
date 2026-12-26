// Validates the builder template library (ADR 049) and the story setup library (ADR 057) and prints what it holds. Runs in `npm run check` through the
// Vitest test too; this script is for a quick look while editing templates: `node scripts/validate-templates.mjs`.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const templates = require('../electron/builders/templates.cjs');
const storySetup = require('../electron/core/storySetup.cjs');
const bibleModules = require('../electron/core/bibleModules.cjs');

try {
  const lib = templates.loadAll();
  const s = templates.summary(lib);
  console.log('Template library OK');
  for (const [k, v] of Object.entries(s)) console.log(`  ${k.padEnd(14)} ${v}`);
  const ss = storySetup.load();
  console.log('Story setup library OK (ADR 057)');
  for (const [k, v] of Object.entries(ss.byKind)) console.log(`  ${k.padEnd(14)} ${v.length}`);
  const bm = bibleModules.load();
  console.log(`  ${'steps'.padEnd(14)} ${ss.steps.length}
  ${'rules'.padEnd(14)} ${ss.rules.length}
  ${'hash'.padEnd(14)} ${ss.hash.slice(0, 12)}`);
  console.log('Story Bible modules OK (ADR 171)');
  for (const m of bm.modules) console.log(`  ${m.id.padEnd(22)} ${bibleModules.fieldsOf(m).length} lines, ${m.checks.length} checks`);
} catch (e) {
  console.error(/** @type {Error} */ (e).message);
  process.exit(1);
}
