import { test, expect } from 'vitest';
import { focusKey } from '../src/focus.js';

const k = (key, o = {}) => ({ key, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...o });

test('F11 and Ctrl+. switch focus mode; F11 also makes the window full screen', () => {
  expect(focusKey(k('F11'), false)).toEqual({ focus: true, fullscreen: true });
  expect(focusKey(k('F11'), true)).toEqual({ focus: false, fullscreen: false });
  expect(focusKey(k('.', { ctrlKey: true }), false)).toEqual({ focus: true, fullscreen: false });
  expect(focusKey(k('.', { ctrlKey: true }), true)).toEqual({ focus: false, fullscreen: false });
});

test('Esc leaves focus mode, and does nothing outside it (Esc also closes dialogs and menus)', () => {
  expect(focusKey(k('Escape'), true)).toEqual({ focus: false, fullscreen: false });
  expect(focusKey(k('Escape'), false)).toBeNull();
});

test('other keys are left alone', () => {
  expect(focusKey(k('.'), false)).toBeNull();
  expect(focusKey(k('.', { ctrlKey: true, shiftKey: true }), false)).toBeNull();
  expect(focusKey(k('F11', { ctrlKey: true }), false)).toBeNull();
});
