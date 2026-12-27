// Margin on the Mac writes voice-profiles.json as a plain list of its own profiles (Voice.swift). Inkwright opens the same novels.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { createNovel } = require('../electron/core/novel.cjs');
const voice = require('../electron/core/voice.cjs');

const MARGIN = JSON.stringify([{ id: '7B0C6E1A-0000-4000-8000-000000000001', name: 'My voice', sources: ['Chapters/01.md'], words: 5200, created: '2026-11-02T10:00:00Z',
  pov: 'third', tense: 'past', spelling: 'american', metrics: [{ id: 'sentence', label: 'Sentence length', value: 12.5, unit: 'words', tolerance: 0.2, explain: '' }], signatureWords: ['lantern'], isTarget: true }]);

test('a novel with voice profiles from Margin opens, and Margin’s file is never changed', () => {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-margin-voice-')), 'From Margin');
  const file = path.join(n.dir, 'voice-profiles.json');
  fs.writeFileSync(file, MARGIN);
  assert.equal(voice.active(n), null);
  assert.deepEqual(voice.summary(n), { active: null, profiles: [] });
  const made = voice.create(n, 'Mine', [{ name: 'a', text: 'The lantern swung over the quiet harbour. '.repeat(300) }]);
  assert.equal(voice.active(n).id, made.id);
  assert.equal(fs.readFileSync(file, 'utf8'), MARGIN);
  voice.remove(n, made.id);
  assert.equal(voice.active(n), null);
  assert.equal(fs.readFileSync(file, 'utf8'), MARGIN);
});

test('without a file from Margin the profiles stay where they always were', () => {
  const n = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-own-voice-')), 'Own');
  voice.create(n, 'Mine', [{ name: 'a', text: 'The lantern swung over the quiet harbour. '.repeat(300) }]);
  assert.equal(n.load('voice-profiles.json').profiles.length, 1);
});
