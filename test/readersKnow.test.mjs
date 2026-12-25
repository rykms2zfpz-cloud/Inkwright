// P5 of the audit (docs/OVERNIGHT-PLAN.md): what counts as "readers know this place" in the map for readers (ADR 138).
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createNovel } = require('../electron/core/novel.cjs');
const world = require('../electron/world/store.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();
const { known } = require('../electron/world/known.cjs');

/** @param {string} text the first chapter @param {string[]} places @param {string[]} [cast] */
function reads(text, places, cast = []) {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-readers-')), 'R');
  n.write(n.nextChapterPath('One'), text);
  const { nodes } = world.start(n, { cosmology: 'single-world', preset: 'classic-high-fantasy', world: 'Zzyx' }, lib), body = nodes.find((/** @type {any} */ x) => x.scale === 'body');
  for (const name of places) world.add(n, { parent: body.id, scale: 'settlement', name }, lib);
  if (cast.length) n.store('setup.json', { lists: { characters: cast.map(name => ({ name })) } });
  const r = known(n, 1).places;
  return { sure: r.filter(p => !p.doubt).map(p => p.name), doubt: r.filter(p => p.doubt).map(p => `${p.name}: ${p.doubt}`) };
}

test('what readers never see does not count: front matter, comments, the target of a link, the address of a picture', () => {
  const text = '---\nsetting: secretly Port Nine\n---\n# One\n\nThey reached [[Hidden City|the harbour]] at dusk. <!-- later the Drowned Throne -->\n\n![Black Keep](Art/Black Keep.png) and [the inn](https://x.y/Grey Hall), then [[Aldgate]] and [[Salt Road|Vey]].\n';
  assert.deepEqual(reads(text, ['Port Nine', 'Hidden City', 'Drowned Throne', 'Black Keep', 'Grey Hall', 'Aldgate', 'Vey']), { sure: ['Aldgate', 'Vey'], doubt: [] });
});

test('a comment typed into the editor, and one that never ends, stay hidden too', () => {
  assert.deepEqual(reads('# One\n\nThey walked to Vey. &lt;!-- Port Nine is where the traitor hides --&gt; Then home.\n', ['Port Nine', 'Vey']), { sure: ['Vey'], doubt: [] });
  assert.deepEqual(reads('# One\n\nThey walked to Vey. &lt;!-- Port Nine is where the traitor hides\n', ['Port Nine', 'Vey']), { sure: ['Vey'], doubt: [] });
});

test('two places with one name: nobody can tell which, so both start without a tick', () => {
  assert.deepEqual(reads('# One\n\nShe passed The Gate.\n', ['The Gate', 'The Gate']), { sure: [], doubt: ['The Gate: twin', 'The Gate: twin'] });
});

test('a place inside a longer name is in doubt, and so is one that is a person in the cast', () => {
  assert.deepEqual(reads('# One\n\nMara Vale smiled. The Ash Lord waited in Old Vey.\n', ['Vale', 'Ash', 'Vey'], ['Mara Vale']), { sure: [], doubt: ['Ash: part', 'Vey: part'] });
  assert.deepEqual(reads('# One\n\nThe Ash Lord came from Ash.\n', ['Ash']), { sure: ['Ash'], doubt: [] });
});

test('ordinary sentences keep their places', () => {
  for (const s of ['In Vey it rained.', 'They left. From Vey they rode on.', '“Vey is lost,” she said.', 'the walls of Vey’s harbour', 'Vey. Mara slept.', 'Vey, Aldgate and home', '# To Vey', 'Nach Vey fuhr niemand.', 'Vey'])
    assert.deepEqual(reads(`# One\n\n${s}\n`, ['Vey']).sure, ['Vey'], s);
});
