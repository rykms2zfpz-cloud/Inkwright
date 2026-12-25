// M3: tutorial engine (HANDOFF Part 16.2): the sample novel, the replay provider and the tour step walker.
import { test, beforeEach, afterEach, expect } from 'vitest';
import { createRequire } from 'node:module';
import { TOURS, walk } from '../src/tour/tours.js';
const require = createRequire(import.meta.url);
const fs = require('fs');
const os = require('os');
const path = require('path');

const settings = require('../electron/core/settings.cjs');
const { Novel } = require('../electron/core/novel.cjs');
const guard = require('../electron/ai/guard.cjs');
const claude = require('../electron/ai/providers/claude.cjs');
const replay = require('../electron/ai/providers/replay.cjs');
const llm = require('../electron/ai/llm.cjs');
const sample = require('../electron/core/sample.cjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-tour-'));
const RES = path.join(import.meta.dirname, '..', 'resources', 'sample-novel');
let spawned;

beforeEach(() => {
  settings.init(tmp());
  settings.set({ backend: 'claude' });
  spawned = 0;
  claude.deps.spawn = () => { spawned++; throw new Error('a real AI call was made'); };
  claude.deps.find = () => 'claude.exe';
});
afterEach(() => { replay.use(null); guard.setSource(() => new guard.Firewall()); });

test('the sample novel is a working novel: three chapters, notes and recorded answers', () => {
  const dir = sample.reset(tmp(), RES);
  const n = new Novel(dir);
  expect(n.chapters()).toHaveLength(3);
  expect(n.references().length).toBeGreaterThan(0);
  expect(fs.existsSync(path.join(RES, 'recorded.json'))).toBe(true);
});

test('each tour start gives a fresh copy, so experiments in the tour are thrown away', () => {
  const home = tmp();
  const dir = sample.reset(home, RES);
  const first = new Novel(dir).chapters()[0].path;
  fs.writeFileSync(path.join(dir, first), '# Broken\n\nThe author scribbled here.');
  fs.writeFileSync(path.join(dir, 'Chapters', 'Extra.md'), '# Extra\n');
  const again = sample.reset(home, RES);
  expect(again).toBe(dir);
  expect(fs.readFileSync(path.join(dir, first), 'utf8')).not.toMatch(/scribbled/);
  expect(fs.existsSync(path.join(dir, 'Chapters', 'Extra.md'))).toBe(false);
});

test('the sample copy goes to the app data folder, never next to the author\'s novels', () => {
  const home = tmp();
  const dir = sample.reset(home, RES);
  expect(path.dirname(dir)).toBe(path.join(home, 'sample-novel'));
  expect(new Novel(dir).title()).toBe('The Keeper’s Light');
  expect(sample.isSample(home, dir)).toBe(true);
  expect(sample.isSample(home, path.join(home, 'Novels', 'Mine'))).toBe(false);
});

test('with the sample open, AI calls are answered from the recordings, never by Claude', async () => {
  replay.use(path.join(RES, 'recorded.json'));
  const tokens = [];
  const r = await llm.complete({ guard: { purpose: 'muse' }, system: 's', prompt: 'ideas?', onToken: t => tokens.push(t) });
  expect(typeof r.value).toBe('string');
  expect(r.value.length).toBeGreaterThan(20);
  expect(tokens.join('')).toBe(r.value);
  expect(spawned).toBe(0);
});

test('a purpose without a recording gives a plain message, not a real call', async () => {
  replay.use(path.join(RES, 'recorded.json'));
  const r = await llm.complete({ guard: { purpose: 'something.new' }, prompt: 'x' });
  expect(r.value).toMatch(/no recorded answer/i);
  await expect(llm.complete({ guard: { purpose: 'something.new' }, prompt: 'x', schema: { type: 'object' } })).rejects.toThrow(/no recorded answer/i);
  expect(spawned).toBe(0);
});

test('claudeGuard still runs first on the tour path', async () => {
  replay.use(path.join(RES, 'recorded.json'));
  guard.setSource(() => new guard.Firewall({ flagged: [{ path: 'Chapters/x.md', texts: ['one two three four five six seven eight nine'] }] }));
  await expect(llm.complete({ guard: { purpose: 'muse' }, prompt: 'one two three four five six seven eight nine' })).rejects.toMatchObject({ code: 'CLAUDE_BLOCKED' });
  await expect(llm.complete({ prompt: 'no purpose' })).rejects.toMatchObject({ code: 'CLAUDE_BLOCKED' });
});

test('tour chapter 1 exists, and every step has a target and text', () => {
  const ch1 = TOURS[0];
  expect(ch1.id).toBe('basics');
  expect(ch1.steps.length).toBeGreaterThanOrEqual(6);
  for (const s of ch1.steps) { expect(s.target).toBeTruthy(); expect(s.title).toBeTruthy(); expect(s.body).toBeTruthy(); }
});

test('the step walker fails on a missing target instead of skipping it', () => {
  const steps = [{ id: 'a', target: 'rail' }, { id: 'b', target: 'ghost' }];
  const found = new Set(['rail']);
  expect(walk(steps, t => found.has(t))).toEqual({ ok: false, missing: ['b'] });
  found.add('ghost');
  expect(walk(steps, t => found.has(t))).toEqual({ ok: true, missing: [] });
});

test('tour progress and the last seen version are kept in the app settings', () => {
  settings.set({ tour: { basics: 'done' }, seenVersion: '0.3.0' });
  expect(settings.get().tour).toEqual({ basics: 'done' });
  expect(settings.get().seenVersion).toBe('0.3.0');
});

// M4 step 6 (HANDOFF 16.4): each milestone adds its own tour chapter; every target must exist in the UI code.
test('every tour target is a data-tour attribute that exists in the UI', () => {
  const src = path.join(import.meta.dirname, '..', 'src');
  const code = [];
  const walkDir = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walkDir(p); else if (/\.jsx?$/.test(f.name)) code.push(fs.readFileSync(p, 'utf8')); } };
  walkDir(src);
  const all = code.join(' ');
  for (const ch of TOURS) {
    expect(ch.steps.length, ch.id).toBeGreaterThanOrEqual(3);
    for (const s of ch.steps) {
      expect(s.title && s.body, `${ch.id}/${s.id}`).toBeTruthy();
      // a plain attribute, or a computed one like data-tour={col ? undefined : 'inspector'}
      const found = all.includes(`data-tour="${s.target}"`) || new RegExp(`data-tour=\\{[^}]*'${s.target}'\\}`).test(all);
      expect(found, `${ch.id}/${s.id} → ${s.target}`).toBe(true);
    }
  }
});

test('M4 has its own tour chapter: local models, the draft, the review and the AI disclosure', () => {
  const ch = TOURS.find(c => c.id === 'local-writer');
  expect(ch?.title).toBe('Write with your local model');
  expect(ch.steps.map(s => s.target)).toEqual(expect.arrayContaining(['local-models', 'local-draft', 'draft-review', 'ai-disclosure']));
});

test('the sample novel comes with a draft waiting for review (no model needed in the tour)', () => {
  const staging = require('../electron/core/staging.cjs');
  const dir = sample.reset(tmp(), RES);
  const n = new Novel(dir);
  const drafts = staging.list(n);
  expect(drafts.map(d => d.title)).toEqual(['The Plate Under the Weed']);
  expect(drafts[0].pending).toBeGreaterThan(0);
  expect(fs.existsSync(path.join(dir, 'sample-draft.json'))).toBe(false);   // not copied into the novel itself
});

test('the sample novel comes with a plan in progress, and the brainstorm answers are recorded', () => {
  const dir = sample.reset(tmp(), RES);
  const s = new Novel(dir).load('setup.json', null);
  expect(s?.card?.question).toMatch(/green lamp/);
  expect(fs.existsSync(path.join(dir, 'sample-setup.json'))).toBe(false);
  const rec = JSON.parse(fs.readFileSync(path.join(RES, 'recorded.json'), 'utf8'));
  expect(rec['brainstorm.cards'].candidates.length).toBeGreaterThanOrEqual(9);   // Claude alone makes 8 in the tour
  for (const k of ['brainstorm.label', 'brainstorm.merge', 'brainstorm.decide', 'plan.turn']) expect(rec[k], k).toBeTruthy();
});

test('M7 has its own tour chapter: continuity, the story outline (ADR 038, 046, 121), story so far (ADR 039), codex and the Context Inspector', () => {
  const ch = TOURS.find(c => c.id === 'continuity');
  expect(ch?.title).toBe('Keep the story straight');
  expect(ch.steps.map(s => s.target)).toEqual(['continuity', 'ledger', 'story-outline', 'outline-talk', 'outline-scenes', 'memory-open', 'plots-open', 'who-open', 'timeline-open', 'timeline-open', 'revise-list', 'codex', 'context-inspector', 'story-graph', 'story-notes']);
});

test('M8 has its own tour chapter: ComfyUI, portraits, moments, the image bake-off, clips (M10), 3D models (ADR 124) and the gallery', () => {
  const ch = TOURS.find(c => c.id === 'images');
  expect(ch?.title).toBe('Make pictures of your story');
  expect(ch.steps.map(s => s.target)).toEqual(['images-status', 'images-bakeoff', 'images-cast', 'images-moments', 'images-clips', 'images-models3d', 'images-gallery']);
  expect(ch.steps.every(s => s.view === 'images')).toBe(true);
});

test('M13 and M14 have their own tour chapter: power system, universe (M16) and its flight in Studio (ADR 062), cast, the figure (ADR 110), pictures from Studio (ADR 111), the poster (ADR 120), import, skills, the export (M14b), and the check for skills used too early', () => {
  const ch = TOURS.find(c => c.id === 'characters');
  expect(ch?.title).toBe('Build your characters and their powers');
  expect(ch.steps.map(s => s.target)).toEqual(['powers', 'world', 'world', 'cast', 'cast', 'cast', 'cast', 'cast-new', 'cast', 'bible-export', 'continuity']);
});
