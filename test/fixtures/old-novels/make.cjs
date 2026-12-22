// Makes one fixture: a small invented novel written by a RELEASED version of Inkwright (its real code, not a copy of
// the format from memory). The result is one JSON file with every file of the novel, plus what the old version itself
// says is in it. Run it again only for a new version:
//   git archive v1.7.0 electron resources package.json -o old.tar   (unpack it into an empty folder)
//   NODE_PATH=node_modules node test/fixtures/old-novels/make.cjs <that folder> v1.7.0
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const [code, version] = process.argv.slice(2);
if (!code || !version) throw new Error('Usage: make.cjs <unpacked old version> <version>');
os.hostname = () => 'an-author-pc';   // the history log is named after the PC
const has = (/** @type {string} */ f) => fs.existsSync(path.join(code, 'electron', f));
const use = (/** @type {string} */ f) => require(path.join(path.resolve(code), 'electron', f));
const sha = (/** @type {string} */ t) => crypto.createHash('sha256').update(t).digest('hex');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-old-'));

const { createNovel } = use('core/novel.cjs');
const planner = use('core/planner.cjs');
const publish = use('core/publish.cjs');
const n = createNovel(tmp, 'The Salt Bell');

// chapters, with edits, an AI step, a rename and a deletion
const add = (/** @type {string} */ title, /** @type {string} */ body) => { const rel = n.nextChapterPath(title); n.write(rel, `# ${title}\n\n${body}\n`); return rel; };
const one = add('Low Water', 'Orla counted the bells. “Eleven,” she said — one short.');
n.write(one, `${n.read(one)}\nThe twelfth rang from under the sea.\n`, 'claude', 'Written by Claude');
const two = n.renameChapter(add('Untitled', 'Bram, 41, carried the lantern down the wet stairs.'), 'The Wet Stairs');
const three = add('Thrown Away', 'This chapter was a mistake.');
n.removeChapter(three);
add('A Bell for Bram', 'He took the rope. The sea let go.');
n.writeRaw('Reference Material/Harbour.md', '# Harbour\n\nTwelve bells hang over the quay.\n');

// planning, ledger, notes, roadmap, publishing
const s = planner.fresh('The Salt Bell', { spark: 'A harbour whose bells drown one by one.' });
planner.set(s, 'core.genre', 'Cozy fantasy');
s.lists = { characters: [{ name: 'Orla Finch', fields: { age: '38', role: 'Bell keeper' } }, { name: 'Bram Teal', fields: { age: '41', role: 'Diver' } }] };
s.started = true;
n.store('setup.json', s);
n.store('ledger.json', { current: { Orla: { Level: 3, Gold: 12 } }, perChapter: [{ chapter: 'Ch 1', changes: 'Orla Level +1', note: '' }], items: [{ who: 'Bram', item: 'Brass lantern', note: '', chapter: 'Ch 2' }] });
n.store('chapter-log.json', [{ number: 1, path: one, title: 'Low Water', words: 18, pov: 'main', ending: 'mystery', interlude: false, summary: 'Orla finds a bell missing.', newNames: ['Orla'], plantsPayoffs: [], openThreads: '', canonAdditions: [], interludeNext: false, date: new Date().toISOString() }]);
n.store('annotations.json', [{ id: 'NOTE-1', path: one, kind: 'note', anchor: { quote: 'one short', prefix: '', suffix: '', hint: 0 }, note: 'Which bell?', created: new Date().toISOString(), resolved: false, exported: false }]);
n.store('roadmap.json', { version: 1, nodes: [{ id: 'ev-bell', kind: 'event', title: 'A bell is missing', summary: 'Eleven instead of twelve', chapter: one }, { id: 'ch-orla', kind: 'character', title: 'Orla Finch' }],
  links: [{ id: 'l-1', from: 'ch-orla', to: 'ev-bell', kind: 'involves' }], mapped: {}, chapters: {}, cards: [{ id: 'card-1', title: 'The dive', synopsis: 'Bram goes down.' }], plan: {}, ignored: [] });
publish.setSchedule(n, { days: [1, 5], dailyGoal: 900 });
publish.markPosted(n, one);
publish.saveAuthorNotes(n, { before: 'Welcome!', after: 'See you Friday.' });
use('core/book.cjs').saveBookSettings(n, { author: 'A. Writer', trim: '6x9' });
use('core/style.cjs').toggle(n, 'adverbs', false);
n.saveSettings({ chapterMin: 1800, chapterMax: 2600 });

// what later versions added
if (has('ai/guard.cjs')) { const g = use('ai/guard.cjs'); g.setLevel(n, two, g.LEVELS[g.LEVELS.length - 1]); g.registerExplicit(n, 'These quite harmless words stand in for a passage that must never leave this computer at all.'); }
if (has('core/staging.cjs')) use('core/staging.cjs').stage(n, { title: 'The Dive', model: 'test-model', scenes: [{ summary: 'Bram dives', mature: 'none', cast: ['Bram'], beats: [{ goal: 'Down', text: 'The water closed over him.', words: 5 }] }] });
if (has('core/codex.cjs')) n.store('inkwright/codex.json', [{ id: 'orla', name: 'Orla Finch', kind: 'character', aliases: ['Orla'], activation: 'mention', priority: 5, tokenBudget: 300, text: 'Keeps the bells.', progressions: [{ from: 2, text: 'Knows one bell is gone.' }] }]);
if (has('core/continuity.cjs')) use('core/continuity.cjs').afterChapter(n, { number: 1, text: n.read(one), reported: [] });
if (version === 'v1.3.0') n.store('inkwright/outline.json', { version: 1, status: 'draft', created: new Date().toISOString(), chapters: [{ number: 4, title: 'The Dive', happens: ['Bram finds the bell'], purpose: 'Raises the stakes.' }] });
else if (has('core/outline.cjs')) use('core/outline.cjs').setStory(n, 'The bells drown, and Orla and Bram bring them back.', { total: 12 });
if (has('core/memory.cjs')) n.store('inkwright/memory.json', { version: 1, book: { text: 'Orla found a bell missing.', hash: 'x', by: 'test-model' }, arcs: {} });
if (has('builders/sheets.cjs')) use('builders/sheets.cjs').save(n, { id: 'orla', name: 'Orla Finch', aliases: ['Orla'], age: 38, sex: 'female', role: 'Bell keeper', ancestry: [{ race: 'high-elf', share: 1 }], look: { description: 'Short, freckled, always cold.' } }, use('builders/templates.cjs').loadAll());
if (has('core/blueprint.cjs')) { const lib = use('core/storySetup.cjs').load(); const b = use('core/blueprint.cjs'); b.save(n, { ...b.fresh(lib), step: 'step.genre' }, lib); }

// the profile an update finds
const settings = use('core/settings.cjs');
settings.init(path.join(tmp, 'profile'));
settings.set({ theme: 'dark', editorSize: 21, onboarded: true, ollamaModel: 'test-model', novelsFolder: 'NOVELS', autoUpdate: false });

/** @type {Record<string, string>} */
const files = {};
const walk = (/** @type {string} */ d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else files[path.relative(n.root, p).split(path.sep).join('/')] = fs.readFileSync(p).toString('base64'); } };
walk(n.root);
const out = { version, files, settings: JSON.parse(fs.readFileSync(path.join(tmp, 'profile', 'settings.json'), 'utf8')),
  expect: { chapters: n.chapterPaths(), history: n.versions().map((/** @type {any} */ v) => ({ id: v.id, path: v.path, kind: v.kind, summary: v.summary, sha: sha(n.versionText(v)) })) } };
fs.writeFileSync(path.join(__dirname, `${version}.json`), JSON.stringify(out, null, 1) + '\n');
fs.rmSync(tmp, { recursive: true, force: true });
console.log(version, Object.keys(files).length, 'files,', out.expect.history.length, 'history steps');
