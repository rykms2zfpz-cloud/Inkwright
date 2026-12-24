// The search field of the Settings page: the words an author would type, and what stays hidden.
import { test, expect } from 'vitest';
import { findSettings, isShown, SETTINGS, settingsHint, settingsParts, settingThings } from '../src/settingsFind.js';

const found = (q, backend = 'claude') => { const f = findSettings(q, backend); return [...f.whole, ...f.items]; };

test('nothing typed: everything is shown', () => {
  expect(findSettings('')).toBe(null);
  expect(findSettings('   ')).toBe(null);
  expect(isShown(null, 'look', 'theme')).toBe(true);
});

test('the words an author would type', () => {
  expect(found('font')).toEqual(['editor.font', 'editor.size', 'look.size']);
  expect(found('dark')).toEqual(['look.theme']);
  expect(found('Dark mode')).toEqual(['look.theme']);
  expect(found('backup')).toEqual(['files.folder']);
  expect(found('back up my novels')).toEqual(['files.folder']);
  expect(found('privacy')).toEqual(expect.arrayContaining(['crash', 'ai.choice', 'ai.mature']));
  expect(found('graphics card')).toEqual(expect.arrayContaining(['programs', 'ai.recommend', 'ai.kobold']));
  expect(found('voice')).toEqual(['ai.bakeoff']);
  expect(found('how do I turn off updates')).toEqual(expect.arrayContaining(['updates']));
  expect(found('fonts')).toEqual(found('font'));
  expect(found('zebra')).toEqual([]);
  expect(found('dark zebra')).toEqual([]);   // every word has to fit
  expect(found('...')).toEqual([]);
});

test('a section found by its name shows all of it; one found by a setting shows only that', () => {
  const all = findSettings('editor');
  expect(isShown(all, 'editor', 'quotes')).toBe(true);
  expect(isShown(all, 'look')).toBe(false);
  const one = findSettings('editor size');
  expect(isShown(one, 'editor')).toBe(true);
  expect(isShown(one, 'editor', 'size')).toBe(true);
  expect(isShown(one, 'editor', 'quotes')).toBe(false);
  expect(isShown(findSettings('dark'), 'look', 'layout', 'theme')).toBe(true);   // a note that belongs to two settings
});

test('settings of the AI that is not chosen are not found, but the page says where they are', () => {
  expect(found('temperature', 'ollama')).toEqual(['ollama.writing']);
  expect(found('temperature', 'claude')).toEqual([]);
  expect(settingsHint('temperature', 'claude')).toBe('This belongs to Ollama. Choose Ollama under AI to see it.');
  expect(settingsHint('opus', 'ollama')).toBe('This belongs to Claude. Choose Claude under AI to see it.');
  expect(settingsHint('voice', 'claude')).toMatch(/Write page/);
  expect(settingsHint('zebra', 'claude')).toBe('');
  expect(settingsHint('dark', 'claude')).toBe('');
});

test('every setting can be found by its own label, and ids are not used twice', () => {
  for (const b of ['claude', 'ollama']) for (const p of settingsParts(b)) {
    expect(isShown(findSettings(p.title, b), p.id), p.title).toBe(true);
    for (const i of p.items) expect(isShown(findSettings(i.label, b), p.id, i.id), i.label).toBe(true);
  }
  const ids = SETTINGS.flatMap(p => [p.id, ...p.items.map(i => `${p.id}.${i.id}`)]);
  expect(new Set(ids).size).toBe(ids.length);
});

test('Ctrl+K offers settings: few, by name first, and above the rest only when "settings" is typed', () => {
  const labels = q => settingThings(q).items.map(x => x.label);
  expect(labels('font')).toEqual(['Editor: Font', 'Editor: Size', 'Look: UI size']);
  expect(labels('theme')).toEqual(['Look: Theme']);
  expect(settingThings('theme').first).toBe(false);
  expect(settingThings('theme settings').first).toBe(true);
  expect(settingThings('theme').items[0].ask).toEqual({ page: 'settings', section: 'look', item: 'theme' });
  for (const q of ['', 'ki', 'Kael', 'settings', 'the']) expect(labels(q), q).toEqual([]);
  expect(labels('graphics card').length).toBeLessThanOrEqual(4);
});
