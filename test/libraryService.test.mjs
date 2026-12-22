// Reference library in the app (ADR 063): folder scan, the import thread, and what the writer gets. Books are made up here.
import { test, afterEach } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const JSZip = require('jszip');
const sv = require('../electron/library/service.cjs');
const pb = require('../electron/ai/promptBuilder.cjs');

/** @type {string[]} */
const dirs = [];
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-refs-')); dirs.push(d); return d; };
const LINE = 'She fought the duel in the old arena, and the crowd above the sand forgot to breathe while the lamps burned low.';
async function epub(file, title, line = LINE) {
  const zip = new JSZip();
  zip.file('META-INF/container.xml', '<container><rootfiles><rootfile full-path="c.opf"/></rootfiles></container>');
  zip.file('a.xhtml', `<html><body><h1>One</h1>${Array.from({ length: 30 }, (_, i) => `<p>${line} Bell ${i} rang.</p>`).join('')}</body></html>`);
  zip.file('c.opf', `<package><metadata><dc:title>${title}</dc:title><dc:creator>${title} Writer</dc:creator></metadata><manifest><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="a"/></spine></package>`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, await zip.generateAsync({ type: 'nodebuffer' }));
}
const LOCAL = { writerBackend: 'ollama', ollamaHost: 'http://127.0.0.1:11434', ollamaModel: 'writer:12b' };

test('a folder becomes books with genre and lead; a second import adds nothing; damaged files are named', async () => {
  const root = temp(), user = temp();
  await epub(path.join(root, 'Female Lead', 'LitRPG', 'One.epub'), 'One');
  await epub(path.join(root, 'Female Lead', '_originals', 'Old.epub'), 'Old');
  await epub(path.join(root, 'Loose.epub'), 'Loose');
  fs.writeFileSync(path.join(root, 'Broken.epub'), 'nope');
  const files = sv.scan(root);
  assert.deepEqual(files.map(f => [path.basename(f.file), f.genre, f.lead]).sort(), [['Broken.epub', '', ''], ['Loose.epub', '', ''], ['One.epub', 'LitRPG', 'Female']]);
  /** @type {number[]} */
  const seen = [];
  const r = await sv.importFiles(user, files, { onProgress: d => seen.push(d) });
  assert.equal(r.added, 2);
  assert.deepEqual(r.failed.map(f => f.name), ['Broken.epub']);
  assert.deepEqual(seen, [1, 2, 3]);
  const again = await sv.importFiles(user, files);
  assert.deepEqual([again.added, again.known], [0, 2]);
  assert.equal(sv.using(user, s => s.list()).length, 2);
  const stop = new AbortController(); stop.abort();
  await assert.rejects(sv.importFiles(user, files, { signal: stop.signal }), { cancelled: true });
});

test('the writer gets passages only when it runs on this PC, and copying is noticed', async () => {
  const root = temp(), user = temp();
  assert.equal(sv.forDraft(user, LOCAL), null, 'no library yet');
  await epub(path.join(root, 'One.epub'), 'One');
  await epub(path.join(root, 'School.epub'), 'School', 'After the duel in the arena the children ran to school past the crowd and the lamps.');
  await sv.importFiles(user, sv.scan(root));
  for (const s of [{ ollamaHost: 'http://192.168.0.9:11434' }, { ollamaModel: 'big:cloud' }, { references: false }, { writerBackend: 'koboldcpp', koboldHost: 'https://example.com' }]) assert.equal(sv.forDraft(user, { ...LOCAL, ...s }), null, JSON.stringify(s));
  const refs = sv.forDraft(user, LOCAL);
  assert.equal(refs.copied(LINE), null, 'nothing used yet');
  const scene = { text: 'A duel in the arena before a crowd.', names: [], adult: false };
  assert.equal(refs.forScene(scene).length, 2);
  assert.equal(refs.forScene(scene).length, 0, 'a passage is used once per draft');
  assert.ok(refs.copied(`He nodded. ${LINE}`).longestRun >= 12);
  assert.equal(refs.copied('He nodded and went home through quiet streets without a word to anyone he met there.'), null);
  assert.deepEqual(sv.forDraft(user, LOCAL).forScene({ ...scene, adult: true }).map(p => p.title), ['One'], 'no children in the examples for an explicit scene');
  assert.equal(sv.budget(99999), 2500);
  assert.equal(sv.budget(undefined), 1500);
});

test('the prompt takes whole passages within the limit, and drops them first when space is short', () => {
  const ref = (/** @type {string} */ m) => `${m} ${'word '.repeat(700)}`.trim();
  const full = pb.build({ rules: 'R', card: 'CARD', references: [ref('REF-A'), ref('REF-B'), ref('REF-C'), ref('REF-D')], recent: 'Text.' });
  assert.ok(full.sections.references <= pb.LIMITS.references && full.prompt.includes('REF-B') && !full.prompt.includes('REF-D'));
  assert.match(full.prompt, /never use their names, events or sentences/);
  const tight = pb.build({ rules: 'R', card: 'CARD', references: [ref('REF-A')], recent: 'word '.repeat(4000), numCtx: 4096 });
  assert.ok(tight.dropped.includes('references') && !tight.prompt.includes('REF-A') && tight.sections.recent > 1000);
});

test('"Why this example?" reads the same excerpt again, and never another passage under the same number', () => {
  const user = temp();
  const sha = 'a'.repeat(64);
  const book = { sha256: sha, title: 'One', author: 'W', words: 900, chapters: 1 };
  const passage = (/** @type {string} */ line) => ({ chapter: 1, position: 'whole', words: 900, dialogue: 0, adult: false, prose: 0.9, text: ['It had rained all week.', ...Array.from({ length: 60 }, (_, i) => `${line} Bell ${i} rang.`)].join('\n\n') });
  assert.deepEqual(sv.seen(user, [{ id: 1, at: 0, length: 5, mark: 'x' }]), [{ id: 1, text: '', hidden: false }], 'no library');
  sv.using(user, s => s.addBook(book, [passage(LINE)]));
  const [got] = sv.forDraft(user, { ...LOCAL, referenceTokens: 700 }).forScene({ text: 'A duel in the arena before a crowd.', names: [], adult: false });
  const { text, ...ref } = got;
  assert.deepEqual(sv.seen(user, [ref]), [{ id: ref.id, text, hidden: false }]);
  sv.using(user, s => s.block(ref.id, true));
  assert.equal(sv.seen(user, [ref])[0].hidden, true);
  // the book is removed and another one gets the same passage number
  sv.using(user, s => { s.removeBook(sha); s.addBook({ ...book, sha256: 'b'.repeat(64) }, [passage('Quite another story, about soup.')]); });
  assert.ok(sv.using(user, s => s.text(ref.id)).includes('soup'), 'the number was given away again');
  assert.deepEqual(sv.seen(user, [ref]), [{ id: ref.id, text: '', hidden: false }]);
});
