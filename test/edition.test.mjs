// The Claude edition (ADR 173), the Mac app: no page, setting or call that needs a program or a model on this computer.
import { test, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { command, hasPage, local, refsTitle } from '../src/edition.js';
import { focusKey } from '../src/focus.js';
import { undoKey } from '../src/undo.js';
import { stepOf } from '../src/visits.js';
import { helpPages } from '../src/help.js';
import { settingsOf } from '../src/settingsFind.js';
import { toursOf } from '../src/tour/tours.js';
const require = createRequire(import.meta.url);
const edition = require('../electron/edition.cjs');
const settings = require('../electron/core/settings.cjs');
const residency = require('../electron/ai/residency.cjs');
const llm = require('../electron/ai/llm.cjs');
const claude = require('../electron/ai/providers/claude.cjs');

const mac = () => { process.env.INKWRIGHT_EDITION = 'claude'; };
afterEach(() => { delete process.env.INKWRIGHT_EDITION; });
const key = (k, o = {}) => ({ key: k, type: 'keydown', ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...o });

test('without the switch nothing changes', () => {
  expect(edition.claudeOnly()).toBe(false);
  expect(() => edition.check('ollama.pull')).not.toThrow();
  expect(helpPages(false).map(p => p.id)).toContain('images');
  expect(hasPage('images', false)).toBe(true);
});

test('calls that need something on this computer are refused; planning, writing, book and publishing are not', () => {
  mac();
  for (const c of ['ollama.pull', 'kobold.install', 'setup.install', 'images.install', 'images.start', 'images.portrait', 'cover.paint', 'cover.title3d', 'night.start', 'draft.start',
    'draft.again', 'studio.open', 'voiceLab.train', 'voice.get', 'find.learn', 'find.meaning', 'talk.send', 'rehearsal.play', 'memory.refresh', 'refs.import', 'update.install'])
    expect(() => edition.check(c), c).toThrow(/Inkwright on Windows/);
  for (const c of ['plan.start', 'brainstorm.start', 'outline.generate', 'write.chapter', 'write.loop', 'write.revise', 'write.rewrite', 'agent.run', 'muse.send', 'notes.send', 'draft.list', 'draft.decide', 'draft.land',
    'voice.summary', 'voice.createFromChapters', 'voice.describe', 'book.epub', 'book.pdf', 'cover.export', 'images.gallery', 'publish.copy', 'release.state', 'bibles.list', 'bibles.import', 'bibles.read', 'bibles.search', 'bibles.remove', 'night.pending', 'update.state'])
    expect(() => edition.check(c), c).not.toThrow();
});

test('settings that point to local programs stay as they are, whatever the file says', () => {
  mac();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-edition-'));
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ backend: 'ollama', ollamaModel: 'x:7b', theme: 'sepia' }));
  settings.init(dir);
  expect(settings.get()).toMatchObject({ backend: 'claude', ollamaModel: '', theme: 'sepia' });
  expect(settings.set({ backend: 'ollama', writerBackend: 'koboldcpp', theme: 'dark' })).toMatchObject({ backend: 'claude', writerBackend: 'ollama', theme: 'dark' });
});

test('Ollama is never looked for, and a local call fails before it is made', async () => {
  mac();
  settings.init(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-edition-')));
  const { discover } = residency, find = claude.deps.find;
  let asked = 0;
  residency.discover = async () => { asked++; return { running: true, models: [], loaded: [] }; };
  claude.deps.find = () => null;
  try {
    expect((await llm.status()).ollama).toMatchObject({ running: false, models: [] });
    expect(asked).toBe(0);
    await expect(llm.complete({ guard: { purpose: 'plan' }, via: 'local', model: 'x', system: '', prompt: 'hi' })).rejects.toMatchObject({ code: 'NOT_IN_EDITION' });
  } finally { residency.discover = discover; claude.deps.find = find; }
});

test('pages, help, settings and tours without the parts that are left out', () => {
  expect(hasPage('images', true)).toBe(false);
  // the author's story bibles need no model: here the page of the reference books holds only them (ADR 172, 173)
  expect(hasPage('refs', true)).toBe(true);
  expect([refsTitle(true), refsTitle(false)]).toEqual(['Story bibles', 'Reference books']);
  for (const p of ['today', 'plan', 'outline', 'cast', 'world', 'write', 'style', 'notes', 'revise', 'book', 'publish']) expect(hasPage(p, true)).toBe(true);
  const help = helpPages(true).map(p => p.id);
  expect(help).toContain('mac'); expect(help).not.toContain('images');
  expect(fs.readFileSync('resources/help/mac.md', 'utf8')).toMatch(/Open folder…/);
  const parts = settingsOf(true, true);
  expect(parts.map(p => p.id)).toEqual(['ai', 'claude', 'editor', 'look', 'files', 'crash']);
  expect(parts[0].items.map(i => i.id)).toEqual(['account']);
  const steps = toursOf(true).flatMap(t => t.steps);
  expect(steps.filter(s => s.view && !hasPage(s.view, true))).toEqual([]);
  expect(steps.map(s => s.target)).toContain('ai-disclosure');
  for (const t of ['images-status', 'overnight', 'kobold', 'bakeoff', 'memory-open', 'setup-check', 'cover-title3d', 'context-inspector']) expect(steps.map(s => s.target)).not.toContain(t);
});

test('⌘ takes the place of Ctrl on a Mac', () => {
  expect(command(key('k', { metaKey: true }), true)).toBe(true);
  expect(command(key('k', { ctrlKey: true }), true)).toBe(false);
  expect(command(key('k', { ctrlKey: true }), false)).toBe(true);
  expect(focusKey(key('.', { metaKey: true }), false, true)).toEqual({ focus: true, fullscreen: false });
  expect(undoKey(key('z', { metaKey: true }), 'cast', true)).toBe('undo');
  expect(undoKey(key('z', { metaKey: true, shiftKey: true }), 'cast', true)).toBe('again');
  expect(stepOf(key('[', { metaKey: true }), true)).toBe(-1);
  expect(stepOf(key('ArrowLeft', { altKey: true }), true)).toBe(0);   // there it moves by a word
  expect(stepOf(key('ArrowLeft', { altKey: true }), false)).toBe(-1);
});

test('texts name this computer and its keys', () => {
  expect(local('Press Ctrl+Shift+B or Ctrl+K on this PC; Alt+← goes back.', true)).toBe('Press ⇧⌘B or ⌘K on this Mac; ⌘[ goes back.');
  expect(local('It moves to the Recycle Bin.', true)).toBe('It moves to the Trash.');
  expect(local('System (follows Windows)', true)).toBe('System (follows macOS)');
  expect(local('A shelf (Reference books › Story bibles): it stays on this PC.', true)).toBe('A shelf (Story bibles): it stays on this Mac.');
  expect(local('Ctrl+K on this PC', false)).toBe('Ctrl+K on this PC');
});

test('an app from the Dock finds the Node of Homebrew; elsewhere the path stays', () => {
  expect(claude.widePath('darwin', '/usr/bin:/bin')).toBe('/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin');
  expect(claude.widePath('darwin', '/opt/homebrew/bin:/usr/local/bin')).toBe('/opt/homebrew/bin:/usr/local/bin');
  expect(claude.widePath('win32', 'C:\\x')).toBe('C:\\x');
});

test('nothing in the story setup calls something this edition refuses', () => {
  mac();
  const dir = path.join(import.meta.dirname, '..', 'src', 'components');
  const pages = fs.readdirSync(dir).filter(f => /^(Setup(?!Check)|StorySetup|StoryCards|Idea|PlanCards|FeelBars|PowerPrice)/.test(f));
  expect(pages).toEqual(expect.arrayContaining(['StorySetup.jsx', 'StoryCards.jsx', 'IdeaSlot.jsx', 'SetupChange.jsx', 'FeelBars.jsx', 'PowerPrice.jsx']));
  const calls = pages.flatMap(f => [...fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/call\('([\w.]+)'/g)].map(m => m[1]));
  expect(calls).toContain('cards.ideas');
  for (const c of calls) expect(() => edition.check(c), c).not.toThrow();
});
