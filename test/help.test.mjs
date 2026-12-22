// M3: help system (HANDOFF Part 16.3).
import { test, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { HELP_PAGES, VIEW_HELP, whatsNewNote, latestVersion } from '../src/help.js';

const DIR = path.join(import.meta.dirname, '..', 'resources', 'help');
const read = id => fs.readFileSync(path.join(DIR, `${id}.md`), 'utf8');

test('every view has a help page, and every listed page exists', () => {
  for (const id of Object.values(VIEW_HELP)) expect(HELP_PAGES.map(p => p.id)).toContain(id);
  for (const p of HELP_PAGES) expect(fs.existsSync(path.join(DIR, `${p.id}.md`)), p.id).toBe(true);
  for (const id of ['keyboard', 'ai-setup', 'privacy', 'whats-new']) expect(HELP_PAGES.map(p => p.id)).toContain(id);
});

test('links between help pages point to pages that exist', () => {
  for (const p of HELP_PAGES) {
    for (const [, target] of read(p.id).matchAll(/\]\(([^)#]+)\.md(?:#[^)]*)?\)/g)) {
      expect(fs.existsSync(path.join(DIR, `${target}.md`)), `${p.id} → ${target}`).toBe(true);
    }
  }
});

test('the keyboard page lists the shortcuts the app really has', () => {
  const k = read('keyboard');
  for (const key of ['Ctrl+K', 'F1', 'F6', 'F11', 'Ctrl+.', 'Ctrl+Shift+B', 'Ctrl+Alt+B']) expect(k).toContain(key);
});

test("What's new: newest version is read from the page", () => {
  expect(latestVersion('# What’s new\n\n## 0.3.0\n- a\n\n## 0.2.0\n- b')).toBe('0.3.0');
  expect(latestVersion('nothing')).toBe(null);
});

test("What's new note: once per new version, never on a fresh profile", () => {
  expect(whatsNewNote({ onboarded: false, seenVersion: null }, '0.3.0')).toBe(false);
  expect(whatsNewNote({ onboarded: true, seenVersion: '0.2.0' }, '0.3.0')).toBe(true);
  expect(whatsNewNote({ onboarded: true, seenVersion: '0.3.0' }, '0.3.0')).toBe(false);
  expect(whatsNewNote({ onboarded: true }, '0.3.0')).toBe(true);
});

// M4 step 6 (HANDOFF 16.4): the new features have help text and a What's new entry.
test("M4 features are in the help pages and in What's new", () => {
  expect(read('write')).toMatch(/Draft with the local writer/);
  expect(read('write')).toMatch(/Review/);
  expect(read('ai-setup')).toMatch(/Helper model/);
  expect(read('publish')).toMatch(/AI disclosure/);
  expect(read('privacy')).toMatch(/minor/i);
  const wn = read('whats-new');
  expect(wn).toContain('## 0.4.0');
  for (const f of ['local writer', 'AI disclosure', 'Helper model']) expect(wn).toContain(f);
});

// M5 (HANDOFF 16.4): brainstorm and the rules check are in the help and in What's new.
test("M5 features are in the Plan help page and in What's new", () => {
  const plan = read('plan');
  for (const f of ['Brainstorm 8 ideas', 'Blind', '1–8', 'Check against my rules', 'exception']) expect(plan).toContain(f);
  const wn = read('whats-new');
  expect(wn).toContain('## 0.5.0');
  for (const f of ['Brainstorm 8 ideas', 'Check against my rules']) expect(wn).toContain(f);
});

test("M6 features are in the AI setup and Style help, and What's new 0.6.0 matches package.json", () => {
  const ai = read('ai-setup');
  for (const f of ['Recommend models for my PC', 'Voice bake-off', 'KoboldCpp', 'non-commercial', 'license']) expect(ai).toContain(f);
  expect(read('style')).toContain('Prose check');
  const wn = read('whats-new');
  expect(wn).toContain('## 0.6.0');
});

test("M7 features are in the Write help, and What's new 0.7.0 matches package.json", () => {
  const w = read('write');
  for (const f of ['## Continuity', '## Codex', '## Context Inspector', 'Approve', 'alias', 'summary', 'on this PC']) expect(w).toContain(f);
  const wn = read('whats-new');
  expect(wn).toContain('## 0.7.0');
  for (const f of ['Continuity', 'Codex', 'Context Inspector', 'Keep the story straight']) expect(wn).toContain(f);
});

test("What's new 0.8.0 lists the M8 features", () => {
  const wn = read('whats-new');
  expect(wn).toContain('## 0.8.0');
  for (const f of ['Images', 'ComfyUI', 'Story moments', 'SHA-256', 'Make pictures of your story']) expect(wn).toContain(f);
});

test("What's new 0.10.0 lists overnight runs; the Write help explains them", () => {
  const wn = read('whats-new');
  expect(wn).toContain('## 0.10.0');
  for (const f of ['Draft overnight', 'crash or restart', 'too hot', '3 failures in a row']) expect(wn).toContain(f);
  const w = read('write');
  for (const f of ['## Write several chapters (overnight)', 'Start overnight run', 'GPU temperature limit', '83 °C', 'At most one beat', 'Stop the overnight run', 'Review']) expect(w).toContain(f);
});

test("M10 clips: What's new and the Images help explain clips, the queue and the files Wan 2.2 needs", () => {
  expect(read('whats-new')).toContain('**Clips** in Images');
  const p = read('images');
  for (const f of ['## Clips', 'Wan 2.2', 'what moves', 'Add to the queue', 'Make queued clips', 'Then make the queued clips', 'Art/Clips/', 'Apache 2.0', 'marked explicit', 'UMT5-XXL']) expect(p).toContain(f);
});

test("M10 publishing v2: What's new and the Publish help explain tiers, buffer health, the Stub Planner and the rules", () => {
  const wn = read('whats-new');
  for (const f of ['Patreon & buffer', 'Stub Planner', 'Platform rules', 'Import stats (CSV)', 'Plan your releases']) expect(wn).toContain(f);
  const p = read('publish');
  for (const f of ['## Patreon and your buffer', 'Add a tier', 'Running low', 'Promise broken', '## Kindle exclusivity (Stub Planner)', 'KDP Select', '90-day', 'turn off automatic renewal', '## Platform rules', 'check it on the site', 'never posts for you']) expect(p).toContain(f);
});

test("What's new 0.9.0 lists the M9 features; the Book help explains the cover studio", () => {
  const wn = read('whats-new');
  expect(wn).toContain('## 0.9.0');
  for (const f of ['Cover studio', '1600 × 2560', 'commercial use', 'Make a cover']) expect(wn).toContain(f);
  const b = read('book');
  for (const f of ['## Cover studio', 'Paint cover art', 'KDP', 'more than 79 pages', 'Upload/Covers', 'barcode', 'upscale']) expect(b).toContain(f);
});

test('M8: the Images help explains ComfyUI, styles, the adult-only rule and the gallery', () => {
  const p = read('images');
  for (const f of ['Start ComfyUI', 'Settings › Images', 'Painterly fantasy', 'non-commercial', '18', 'safe-for-work', 'real person', 'Art/Characters', 'Use as reference', '127.0.0.1']) expect(p).toContain(f);
});

test("M11 accessibility: What's new has 0.11.0; the keyboard page explains screen readers and contrast", () => {
  const wn = read('whats-new');
  expect(wn).toContain('## 0.11.0');   // the newest version is checked by the newest test
  for (const f of ['screen reader', 'contrast']) expect(wn).toContain(f);
  const k = read('keyboard');
  for (const f of ['## Screen readers and contrast', 'NVDA', 'Narrator', 'Chapter text', '4.5 : 1']) expect(k).toContain(f);
});

test("M11 crash reports: Settings and Privacy help and What's new explain that reports stay on this PC", () => {
  const s = read('settings');
  for (const f of ['## Crash reports', 'on this PC only', 'Look at it', 'Copy', 'Delete all reports', 'never sent']) expect(s).toContain(f);
  expect(read('privacy')).toContain('Crash reports');
  expect(read('whats-new')).toContain('**Crash reports**');
});

test("Series look (HANDOFF 6.2) is in the Book help, the covers tour and What's new 0.12.0, matching package.json", async () => {
  const b = read('book');
  for (const f of ['### Series look', 'Save this look as a preset', 'Use for this book', 'Match the series', 'Series overview']) expect(b).toContain(f);
  const wn = read('whats-new');
  expect(wn).toContain('## 0.12.0');
  expect(wn).toContain('Series look');
  const { TOURS } = await import('../src/tour/tours.js');
  expect(TOURS.find(t => t.id === 'covers').steps.map(s => s.target)).toContain('cover-series');
});

test("Image bake-off (ADR 027) is in the Images help, the pictures tour and What's new 0.12.0", async () => {
  const h = read('images');
  for (const f of ['## Image bake-off', 'Start the image bake-off', 'goes first', 'Seconds per picture']) expect(h).toContain(f);
  expect(read('whats-new')).toContain('Image bake-off');
  const { TOURS } = await import('../src/tour/tours.js');
  expect(TOURS.flatMap(t => t.steps).map(s => s.target)).toContain('images-bakeoff');
});

test("A+ content (ADR 028) is in the Book help, the covers tour and What's new 0.12.0", async () => {
  const b = read('book');
  for (const f of ['## A+ content', 'Export for A+', '2 MB', '300 DPI', 'Check your A+ text', 'A+ Content Manager']) expect(b).toContain(f);
  expect(read('whats-new')).toContain('A+ content');
  const { TOURS } = await import('../src/tour/tours.js');
  expect(TOURS.find(t => t.id === 'covers').steps.map(s => s.target)).toContain('aplus');
});

test("What's new: the newest version on the page is the app's version (package.json)", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'package.json'), 'utf8'));
  expect(latestVersion(read('whats-new'))).toBe(pkg.version);
});

test("Reference pictures in story moments (ADR 029) are in the Images help, the pictures tour and What's new", async () => {
  expect(read('images')).toContain('**Reference pictures.**');
  expect(read('whats-new')).toContain('Reference pictures in story moments');
  const { TOURS } = await import('../src/tour/tours.js');
  expect(TOURS.find(t => t.steps.some(s => s.target === 'images-moments')).steps.find(s => s.target === 'images-moments').body).toContain('reference picture');
});

test("The universe (ADR 078 to 082) is in its help page, the characters tour and What's new", async () => {
  const h = read('world');
  for (const f of ['## Map of a planet', '## Map of a region', '## Star systems and galaxies', '## Peoples', 'Another history', 'Azgaar']) expect(h).toContain(f);
  for (const f of ['Planets from a seed', 'Region maps', 'Peoples, states and towns']) expect(read('whats-new')).toContain(f);
  const { TOURS } = await import('../src/tour/tours.js');
  expect(TOURS.find(t => t.id === 'characters').steps.map(s => s.target)).toContain('world');
});
