// The brief for a cover designer (ADR 091).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'fs';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { html, story } = require('../electron/core/artBrief.cjs');
const { paperback } = require('../electron/core/cover.cjs');
const { DEFAULTS } = require('../electron/core/coverExport.cjs');
const spec = { ...DEFAULTS, title: 'The <Keeper>', author: 'T. L.', idea: 'A lighthouse', briefNotes: 'No swords', series: 'Tides', number: '2' };

test('sizes, people and notes are in it; everything is escaped', () => {
  const h = html({ spec, dims: paperback({ trim: '6x9', pages: 300, paper: 'cream' }), estimated: true, genre: 'Fantasy', logline: 'A light goes out.', people: [{ name: 'Mara', age: '34', appearance: 'Grey braid' }] });
  for (const t of ['The &lt;Keeper&gt;', 'Tides, book 2', '13 in (330.2 mm) × 9.25 in', '3900 × 2775 pixels', '300 pages (estimated)', '0.75 in', 'Mara</b>, 34', 'Grey braid', 'No swords', 'KDP prints the barcode']) assert.ok(h.includes(t), t);
  assert.ok(!h.includes('<Keeper>'));
  assert.ok(!h.includes('made by AI'), 'no portrait, no note about one');
});

test('without a size or people it still works, and a bad colour can’t get into the page', () => {
  const h = html({ spec: { ...spec, accent: 'red;x:url(1)' }, dims: null, estimated: false, genre: '', logline: '', people: [] });
  assert.ok(h.includes('not decided yet'));
  assert.ok(!h.includes('background:red'));
  assert.ok(!h.includes('Who may be on it'));
});

test('from the plan only the genre and the logline', () => {
  // the sample novel's own plan, so the shape is the one the planner really saves
  const plan = JSON.parse(fs.readFileSync(new URL('../resources/sample-novel/sample-setup.json', import.meta.url), 'utf8'));
  plan.values['core.logline'] = ' A light goes out. ';
  const s = story({ load: () => plan });
  assert.ok(s.genre);
  assert.deepEqual(s, { genre: plan.values['core.genre'].trim(), logline: 'A light goes out.' });
});
