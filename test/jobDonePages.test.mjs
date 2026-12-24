// What the pages do with a finished job, a typed text and a late answer: nothing stale, nothing lost.
import { test, vi, beforeEach } from 'vitest';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mount } from './fakes/mount.mjs';
vi.mock('react', async real => ({ .../** @type {any} */ (await real()), ...(await import('./fakes/mount.mjs')).hooks }));
const require = createRequire(import.meta.url);

/** @type {any[]} */ let notes;
/** @type {Record<string, (...a: any[]) => any>} */ let answers;
const notify = (/** @type {string} */ m) => { notes.push(m); };
const soon = () => new Promise(r => { setTimeout(r, 5); });
beforeEach(() => {
  notes = []; answers = {};
  globalThis.window = /** @type {any} */ (Object.assign(new EventTarget(), { inkwright: { on: () => () => {}, invoke: async (/** @type {string} */ name, /** @type {any[]} */ args) => ({ ok: true, value: (await answers[name]?.(...args)) ?? null }) } }));
});
const job = (/** @type {any} */ o) => ({ id: 'a', kind: 'cards', status: 'done', started: 1000, result: null, stage: '', ...o });

const { act, deck } = (() => { const a = require('../electron/core/storyCards.cjs').load()[0]; return { act: a, deck: a.decks[0] }; })();
const deckOf = async (/** @type {any} */ ctx) => mount((await import('../src/components/StoryCards.jsx')).StoryDeck, { ctx: { notify, novel: { root: 'A' }, ...ctx }, bp: { cards: [], libraryHash: 'x' }, act, deck, tags: [], onChange() {} });
const made = { deck: deck.id, cards: [{ id: 'ai.1', title: 'The drowned bell', text: '' }] };

test('story cards: an error of the AI is said once, not again at every question that is opened', async () => {
  await deckOf({ job: job({ status: 'error', error: 'The AI did not answer.' }) });
  assert.deepEqual(notes, []);
});

test('story cards: new cards come in when they are ready, are still there when the question is opened again, and stay in their novel', async () => {
  const d = await deckOf({ job: null });
  d.set({ ctx: { notify, novel: { root: 'A' }, job: job({ status: 'running' }) } });
  d.set({ ctx: { notify, novel: { root: 'A' }, job: job({ root: 'A', result: made }) } });
  assert.match(d.text(), /The drowned bell/);
  assert.match((await deckOf({ job: job({ root: 'A', result: made }) })).text(), /The drowned bell/);
  assert.doesNotMatch((await deckOf({ job: job({ root: 'A', result: made }), novel: { root: 'B' } })).text(), /The drowned bell/);
});

test('rules: “fits your rules” is not said about another novel', async () => {
  answers['reconcile.state'] = () => ({ pending: 0, open: null });
  const { default: Reconcile } = await import('../src/components/Reconcile.jsx');
  const open = async (/** @type {string} */ root) => { const p = mount(Reconcile, { ctx: { notify, novel: { root }, job: job({ kind: 'reconcile', root: 'A', result: { conflicts: [], scope: 'all' } }) }, onPlan() {} }); await soon(); return p.text(); };
  assert.match(await open('A'), /The whole bible fits your rules/);
  assert.doesNotMatch(await open('B'), /The whole bible fits your rules/);
});

test('search by meaning: a reading that was already going when the palette opened brings the results when it ends', async () => {
  const { default: PaletteMeaning } = await import('../src/components/PaletteMeaning.jsx');
  let again = 0;
  const p = mount(PaletteMeaning, { r: { state: 'reading' }, jobs: [job({ kind: 'meaning', status: 'running' }), null], again: () => { again++; } });
  p.set({ jobs: [job({ kind: 'meaning' }), null] });
  assert.equal(again, 1);
  p.set({ jobs: [job({ kind: 'meaning' }), null], r: { state: 'found', unread: 0 } });
  assert.equal(again, 1);
});

test('search by meaning: a reading that is over before its id is known still brings the results; a stopped one does not', async () => {
  const { default: PaletteMeaning } = await import('../src/components/PaletteMeaning.jsx');
  for (const [status, times] of /** @type {[string, number][]} */ ([['done', 1], ['cancelled', 0]])) {
    let again = 0, tell = (/** @type {any} */ _v) => {};
    const p = mount(PaletteMeaning, { r: { state: 'new', unread: 3 }, jobs: [null, null], again: () => { again++; }, onLearn: () => new Promise(r => { tell = r; }) });
    p.find(x => x.children === 'Read my novel').onClick();
    p.set({ jobs: [job({ kind: 'meaning', status }), null] });
    tell({ id: 'a' }); await soon();
    assert.equal(again, times, status);
    p.close();
  }
});

test('the plan: what the author types into a field stays when the AI answers meanwhile', async () => {
  const { FieldEditor } = await import('../src/views/Planner.jsx');
  /** @type {string[]} */ const saved = [];
  const f = mount(FieldEditor, { field: { title: 'Theme', hint: '' }, value: 'Old', onSave: (/** @type {string} */ v) => saved.push(v) });
  f.find(p => p.className === 'value').onClick();
  assert.equal(f.find((_p, t) => t === 'textarea').value, 'Old');
  f.find((_p, t) => t === 'textarea').onChange({ target: { value: 'My own words' } });
  f.set({ value: 'What the AI thinks' });
  assert.equal(f.find((_p, t) => t === 'textarea').value, 'My own words');
  f.find(p => p.children === 'Save').onClick();
  assert.deepEqual(saved, ['My own words']);
  // opened again, or after Cancel: the value of the plan
  f.find(p => p.className === 'value').onClick();
  assert.equal(f.find((_p, t) => t === 'textarea').value, 'What the AI thinks');
});

test('notes: a late answer about the chapter before does not show its notes under the open one', async () => {
  const { NotesPanel } = await import('../src/components/SidePanels.jsx');
  /** @type {Record<string, (v: any) => void>} */ const send = {};
  answers['novel.annotations'] = rel => new Promise(r => { send[rel] = r; });
  const note = (/** @type {string} */ t) => [{ id: t, note: t, created: new Date().toISOString() }];
  const p = mount(NotesPanel, { ctx: {}, rel: 'one', onPick() {}, getSelection: () => '' });
  p.set({ rel: 'two' });
  send.two?.(note('Second')); await soon(); send.one?.(note('First')); await soon();
  assert.match(p.text(), /Second/); assert.doesNotMatch(p.text(), /First/);
});

test('revise: “leave it” in one chapter does not bring its findings back after the author went on', async () => {
  const chapters = ['one', 'two'].map((path, i) => ({ path, name: path, number: i + 1, state: 'open' }));
  answers['revision.state'] = () => ({ pass: 'p', passes: [{ id: 'p', label: 'P', question: 'P?', tip: '', done: 0, total: 2 }], chapters });
  /** @type {((v: any) => void)[]} */ const late = [];
  const found = (/** @type {string} */ t) => ({ findings: [{ line: t, mark: t, check: 'c', message: t }], notes: [] });
  let asked = 0;
  answers['revision.look'] = (_p, path) => (path === 'one' && ++asked > 1 ? new Promise(r => { late.push(r); }) : found(`words of ${path}`));
  const { default: Revise } = await import('../src/views/Revise.jsx');
  const p = mount(Revise, { ctx: { notify, novel: { root: 'A', chapters }, setOpenFile() {}, setView() {} } });
  await soon();
  assert.match(p.text(), /words of one/);
  p.find(x => x.children === 'Leave it').onClick(); await soon();
  p.find(x => x['aria-label']?.startsWith('Chapter 2')).onClick(); await soon();
  late[0]?.(found('words of one')); await soon();
  assert.match(p.text(), /words of two/); assert.doesNotMatch(p.text(), /words of one/);
});
