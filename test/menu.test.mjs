// The main menu (ADR 150): folded groups, favourites, and one icon for every page.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GROUPS, PAGES, menuOf, pin, fold } from '../src/menu.js';

test('the menu shows every page once, in its group', () => {
  const m = menuOf({}, 'plan');
  assert.deepEqual(m.pinned, []);
  assert.deepEqual(m.groups.flatMap(g => g.pages.map(p => p.id)), PAGES.slice(1).map(p => p.id));   // Today stands above the groups
  assert.equal(new Set(PAGES.map(p => p.id)).size, PAGES.length);
});

test('a favourite stands at the top, in the order it was picked, and no longer in its group', () => {
  let s = pin({}, 'write', true);
  s = { ...s, ...pin(s, 'cast', true) };
  const m = menuOf(s, 'plan');
  assert.deepEqual(m.pinned.map(p => p.id), ['write', 'cast']);
  assert.ok(!m.groups.some(g => g.pages.some(p => p.id === 'write' || p.id === 'cast')));
  assert.deepEqual(pin(s, 'write', false), { menuPinned: ['cast'] });
});

test('a folded group still shows the open page; a group with nothing left in it goes away', () => {
  const s = fold({}, 'planning', true);
  assert.equal(menuOf(s, 'cast').groups[0].here.id, 'cast');
  assert.equal(menuOf(s, 'write').groups[0].here, undefined);
  assert.deepEqual(fold(s, 'planning', false), { menuFolded: [] });
  const all = { menuPinned: GROUPS[2].pages.map(p => p.id) };
  assert.deepEqual(menuOf(all, 'plan').groups.map(g => g.id), ['planning', 'writing']);
});

test('settings that make no sense do no harm', () => {
  const m = menuOf({ menuPinned: ['gone', 7, 'write'], menuFolded: 'planning' }, 'write');
  assert.deepEqual(m.pinned.map(p => p.id), ['write']);
  assert.ok(m.groups.every(g => !g.folded));
});

test('every page of the menu has an icon of its own', () => {
  const src = fs.readFileSync('src/components/Icon.jsx', 'utf8');
  for (const p of PAGES) assert.match(src, new RegExp(`^  ${p.id}: '`, 'm'), p.id);
});
