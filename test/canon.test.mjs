// ADR 045: the director and the writers follow the Story Bible, including the author's own edits after the brief.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const canon = require('../electron/core/canon.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const BIBLE = '# Story Bible\n\n## 3. Characters\n\n### Mara Venn\n- **Age:** 29\n- Has a sister, Ilse.\n\n## 5. Magic\n\n- Light-binding costs the binder a memory.\n';

function planned() {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-canon-')), 'Canon');
  n.writeData('brief.md', '# Brief\n\nMara Venn, 29, has a sister, Ilse. Light-binding costs a memory.');
  n.writeData('planning-base/Story Bible.md', BIBLE);
  n.write('Story Bible.md', BIBLE);
  return n;
}

test('no edits since the brief: nothing extra', () => {
  assert.equal(canon.changes(planned()), '');
});

test('the author’s edits: changed and added lines with where they are, removed lines marked as no longer true', () => {
  const n = planned();
  n.write('Story Bible.md', BIBLE.replace('- **Age:** 29', '- **Age:** 31').replace('- Has a sister, Ilse.\n', '') + '- Binding fails in salt water.\n');
  const c = canon.changes(n);
  assert.match(c, /Story Bible › Characters › Mara Venn: Age: 31/);
  assert.match(c, /Story Bible › Magic: Binding fails in salt water\./);
  assert.match(c, /REMOVED, no longer true \(Story Bible › Characters › Mara Venn\): Has a sister, Ilse\./);
  assert.match(c, /REMOVED.*Age: 29/);
});

test('a novel without a brief reads the Story Bible itself, so there are no separate changes', () => {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-canon-')), 'Plain');
  n.write('Story Bible.md', BIBLE);
  assert.equal(canon.changes(n), '');
});

test('the Claude pipeline gets the author’s changes as a canon block', () => {
  const n = planned();
  n.write('Story Bible.md', BIBLE.replace('29', '31'));
  const blocks = require('../electron/core/pipeline.cjs').referenceBlocks(n, { arc: null }, '');
  const b = blocks.find(x => /author's own changes/i.test(x.label));
  assert.ok(b && b.priority === 0 && /Age: 31/.test(b.text));
});
