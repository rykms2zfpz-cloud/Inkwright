// ADR 043: the planning session must not overwrite what the author wrote into the Story Bible by hand, and the
// documents it writes must read cleanly (no stray blank lines that split a list).
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createNovel } = require('../electron/core/novel.cjs');
const planner = require('../electron/core/planner.cjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-plandocs-'));

function planned() {
  const n = createNovel(tmp(), 'Plan');
  const s = planner.fresh('Plan', { spark: '' });
  s.values['core.premise'] = 'A thief steals the name of a god.';
  s.values['core.logline'] = 'Thief, god, name.';
  s.values['core.payout'] = 'Clever heists.';
  s.values['core.edge'] = 'She remembers every lock.';
  n.store('setup.json', s);
  planner.writeDocs(n, s);
  return { n, s };
}

test('lists in the Story Bible stay one list (no blank lines between their items)', () => {
  const { n } = planned();
  const t = n.read('Story Bible.md');
  const sec = t.slice(t.indexOf('## 1. '), t.indexOf('## 2. '));
  assert.match(sec, /- \*\*Core reader payout\*\*: Clever heists\.\n- \*\*Protagonist's edge\*\*: She remembers every lock\./);
  assert.ok(!/^- .*\n\n- /m.test(sec), sec);
});

test("the author's own edits to the Story Bible survive the next planning update", () => {
  const { n, s } = planned();
  const mine = n.read('Story Bible.md').replace('## 6. Places', '## 6. Places\nThe harbour smells of tar. (my note)');
  n.write('Story Bible.md', mine, 'edit', 'Edited in Inkwright');
  s.values['core.premise'] = 'A thief steals the true name of a god.';
  planner.writeDocs(n, s);
  const now = n.read('Story Bible.md');
  assert.ok(now.includes('The harbour smells of tar. (my note)'), 'my note kept');
  assert.ok(now.includes('A thief steals the true name of a god.'), 'the planning change applied');
});

test('when the author and the plan changed the same line, the author wins and the plan change waits in History', () => {
  const { n, s } = planned();
  const mine = n.read('Story Bible.md').replace('A thief steals the name of a god.', 'A thief steals a goddess’s name. (mine)');
  n.write('Story Bible.md', mine, 'edit', 'Edited in Inkwright');
  s.values['core.premise'] = 'A thief steals the true name of a god.';
  planner.writeDocs(n, s);
  const now = n.read('Story Bible.md');
  assert.ok(now.includes('(mine)') && !now.includes('the true name'));
  assert.ok(n.versions().some(v => v.kind === 'planning' && n.versionText(v).includes('the true name')), 'the planned text is in History');
  s.values['core.logline'] = 'Thief, god, true name.';
  planner.writeDocs(n, s);
  const later = n.read('Story Bible.md');
  assert.ok(later.includes('(mine)'), 'a later update keeps my line too');
  assert.ok(later.includes('Thief, god, true name.'));
});

test('the Planner shows the real file, not a copy made from the plan', () => {
  const { n } = planned();
  n.write('Story Bible.md', n.read('Story Bible.md') + '\nMy own last line.\n', 'edit', 'x');
  assert.match(planner.preview(n, 'Story Bible'), /My own last line\./);
});
