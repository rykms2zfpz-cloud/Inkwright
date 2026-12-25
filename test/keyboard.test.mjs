import { test, expect, vi } from 'vitest';
import { asButton, nextRegion, REGIONS } from '../src/keyboard.js';

test('asButton: a div that acts like a button: in the Tab order, Enter and Space click it', () => {
  expect(asButton.role).toBe('button');
  expect(asButton.tabIndex).toBe(0);
  const el = { click: vi.fn() };
  const ev = key => ({ key, target: el, currentTarget: el, preventDefault: vi.fn() });
  asButton.onKeyDown(ev('Enter'));
  asButton.onKeyDown(ev(' '));
  asButton.onKeyDown(ev('a'));
  expect(el.click).toHaveBeenCalledTimes(2);
});

test('asButton: keys pressed on a button inside it are left to that button', () => {
  const el = { click: vi.fn() };
  asButton.onKeyDown({ key: 'Enter', target: {}, currentTarget: el, preventDefault() {} });
  expect(el.click).not.toHaveBeenCalled();
});

test('F6 moves between the main areas in order and wraps; Shift+F6 goes back; missing areas are skipped', () => {
  expect(REGIONS).toEqual(['nav', 'binder', 'page', 'inspector', 'beside', 'dock']);
  const open = ['nav', 'binder', 'page', 'inspector'];
  expect(nextRegion(open, 'nav', false)).toBe('binder');
  expect(nextRegion(open, 'inspector', false)).toBe('nav');
  expect(nextRegion(open, 'nav', true)).toBe('inspector');
  expect(nextRegion(['nav', 'page'], 'nav', false)).toBe('page');
  expect(nextRegion(open, null, false)).toBe('nav');
  expect(nextRegion([], null, false)).toBeNull();
});
