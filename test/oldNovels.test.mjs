// Step 1.6: novels written by six released versions (test/fixtures/old-novels, made by their real code) open with
// today's code. Nothing is lost, nothing old is overwritten just by opening, and a backup exists after the first change.
import { test, afterAll } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const realHost = os.hostname;
os.hostname = () => 'an-author-pc';   // the update happens on the PC that wrote the novel
const { Novel } = require('../electron/core/novel.cjs');
const guard = require('../electron/ai/guard.cjs');
const settings = require('../electron/core/settings.cjs');
const DIR = 'test/fixtures/old-novels';
const VERSIONS = fs.readdirSync(DIR).filter(f => f.endsWith('.json')).map(f => f.replace('.json', ''));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-update-'));
afterAll(() => { os.hostname = realHost; fs.rmSync(tmp, { recursive: true, force: true }); });

const sha = t => crypto.createHash('sha256').update(t).digest('hex');
function unpack(version) {
  const old = JSON.parse(fs.readFileSync(path.join(DIR, `${version}.json`), 'utf8'));
  const root = path.join(fs.mkdtempSync(path.join(tmp, 'n-')), 'The Salt Bell');
  for (const [rel, b64] of Object.entries(old.files)) { const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.from(b64, 'base64')); }
  return { old, root };
}
/** What opening a novel in the app reads. */
function open(root) { const n = new Novel(root); n.ensure(); n.versions(); return n; }

test('the fixtures cover the oldest and the newest format', () => {
  assert.deepEqual(VERSIONS, ['v0.2.0', 'v1.0.1', 'v1.3.0', 'v1.5.0', 'v1.7.0', 'v1.7.1']);
});

for (const version of VERSIONS) {
  test(`${version}: opening changes no file of the old version, and every chapter and history step is there`, () => {
    const { old, root } = unpack(version);
    const n = open(root);
    for (const [rel, b64] of Object.entries(old.files)) assert.equal(fs.readFileSync(path.join(root, rel)).toString('base64'), b64, `${rel} changed`);
    assert.deepEqual(n.chapterPaths(), old.expect.chapters);
    const seen = n.versions().map(v => ({ id: v.id, path: v.path, kind: v.kind, summary: v.summary, sha: sha(n.versionText(v)) }));
    const byId = l => [...l].sort((a, b) => (a.id < b.id ? -1 : 1));
    assert.deepEqual(byId(seen), byId(old.expect.history));
    assert.equal(new Novel(root).versions().length, seen.length, 'opening again adds nothing twice');
  });

  test(`${version}: planning, ledger, notes, roadmap, schedule and later data are read as they were`, () => {
    const { old, root } = unpack(version);
    const n = open(root);
    const [one, two] = old.expect.chapters;
    assert.equal(n.title(), 'The Salt Bell');
    assert.equal(n.load('setup.json', null).lists.characters.length, 2);
    assert.equal(require('../electron/core/planner.cjs').summary(n.load('setup.json', null)) != null, true);
    assert.equal(n.load('ledger.json', null).current.Orla.Gold, 12);
    assert.equal(n.load('annotations.json', [])[0].note, 'Which bell?');
    assert.equal(n.load('chapter-log.json', [])[0].path, one);
    const map = require('../electron/core/roadmap.cjs').normalize(n.load('roadmap.json', null));
    assert.deepEqual([map.nodes.length, map.links.length, map.cards.length], [2, 1, 1]);
    assert.deepEqual([n.schedule().days, n.schedule().dailyGoal, Object.keys(n.schedule().posted)], [[1, 5], 900, [one]]);
    assert.deepEqual([n.settings.chapterMin, n.settings.chapterMax], [1800, 2600]);
    assert.equal(require('../electron/core/publish.cjs').authorNotes(n).after, 'See you Friday.');
    assert.equal(require('../electron/core/book.cjs').bookSettings(n).author, 'A. Writer');
    assert.deepEqual(require('../electron/core/style.cjs').learned(n).off, ['adverbs']);

    const world = require('../electron/core/continuity.cjs').load(n);   // 0.2.0 has only the ledger: built from it
    assert.ok(Object.values(world.entities).some(e => e.name === 'Orla'));
    if (version === 'v0.2.0') return;
    // the safety marks survive: the marked chapter stays local, and so does its remembered text
    const marks = guard.load(n);
    assert.equal(marks.files[two], guard.LEVELS[guard.LEVELS.length - 1]);
    assert.ok(marks.explicit.length > 0);
    assert.equal(require('../electron/core/staging.cjs').list(n).length, 1);
    assert.equal(n.load('inkwright/codex.json', []).find(e => e.id === 'orla').progressions[0].from, 2);
    if (version === 'v1.0.1') return;
    const outline = require('../electron/core/outline.cjs').load(n);
    if (version === 'v1.3.0') { assert.equal(outline.chapters[0].title, 'The Dive'); return; }
    assert.match(outline.story.text, /bring them back/);
    assert.equal(require('../electron/builders/sheets.cjs').get(n, 'orla').age, 38);
    const { blueprint, problem } = require('../electron/core/blueprint.cjs').load(n);
    assert.deepEqual([blueprint?.step, problem], ['step.genre', null]);
  });

  test(`${version}: the first change keeps a copy of what was there before`, () => {
    const { old, root } = unpack(version);
    const n = open(root);
    const [one] = old.expect.chapters;
    const before = n.read(one);
    n.write(one, `${before}\nA new line.\n`);
    assert.ok(n.versions().some(v => v.path === one && n.versionText(v) === before), 'the old chapter text is in History');
    const setup = n.load('setup.json', null);
    n.store('setup.json', { ...setup, title: 'Changed' });
    const copies = fs.readdirSync(n.backupDir).filter(f => f.startsWith('setup.json')).map(f => JSON.parse(fs.readFileSync(path.join(n.backupDir, f), 'utf8')).title);
    assert.ok(copies.includes('The Salt Bell'), 'the old planning data has a backup');
    if (version === 'v0.2.0') assert.equal(fs.readFileSync(path.join(n.dir, 'history/index.v1-backup.json')).toString('base64'), old.files['.margin/history/index.json']);
  });

  test(`${version}: the app's settings come along`, () => {
    const { old } = unpack(version);
    const profile = fs.mkdtempSync(path.join(tmp, 'p-'));
    fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify(old.settings));
    settings.init(profile);
    const now = settings.get();
    for (const k of ['theme', 'editorSize', 'ollamaModel', 'autoUpdate', 'onboarded']) assert.equal(now[k], old.settings[k], k);
    assert.ok(now.claudeLimit, 'new settings have their default');
  });
}
